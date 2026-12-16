package cn.surveyking.server.impl;

import cn.surveyking.server.ai.core.AiJobService;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.RepoTagOrganizeView;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.RepoTag;
import cn.surveyking.server.domain.model.Template;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.RepoTagMapper;
import cn.surveyking.server.mapper.TemplateMapper;
import cn.surveyking.server.service.AiUsageService;
import cn.surveyking.server.service.RepoTagOrganizeService;
import cn.surveyking.server.service.RepoTagService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * AI 标签整理（双层隔离 + 长尾收敛版）：
 * 1) 规则预清洗：重算计数，0 题僵尸标签直接建议删除，不浪费模型额度；
 * 2) 高频锚点（Top 80）+ 长尾待收敛（优先 pending 与 ≤3 题碎片，最多 320 个）分层喂给模型，突破原先截断前 400 看不到长尾的死角；
 * 3) 落库严格限定在当前题库（repoId != null）或全局通用池（repoId == null），并将建议分组写入 t_repo_tag.group_name。
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RepoTagOrganizeServiceImpl implements RepoTagOrganizeService {

	private static final String PROMPT = "repo-tag-organize";

	/** 使用次数达到这个数的标签不允许被删除，只能合并 */
	private static final int PROTECT_USE_COUNT = 3;

	/** 作为标准目标词表喂给模型的高频锚点上限 */
	private static final int MAX_ANCHOR_TAGS = 80;

	/** 单次整理重点处理的低频/待确认长尾标签上限 */
	private static final int MAX_TAIL_TAGS = 320;

	private final RepoTagMapper repoTagMapper;

	private final TemplateMapper templateMapper;

	private final RepoMapper repoMapper;

	private final RepoTagService repoTagService;

	private final AiAssistSupport support;

	private final AiJobService aiJobService;

	@Override
	public String propose(String repoId) {
		String scopedRepoId = StringUtils.hasText(repoId) ? repoId.trim() : null;
		String userId = SecurityContextUtils.getUserId();
		var authentication = org.springframework.security.core.context.SecurityContextHolder.getContext()
				.getAuthentication();
		return aiJobService.submit(AiUsageService.SCENE_REPO_AUDIT, scopedRepoId, userId, null, context -> {
			org.springframework.security.core.context.SecurityContextHolder.getContext()
					.setAuthentication(authentication);
			try {
				context.progress(10);
				RepoTagOrganizeView view = buildPlan(scopedRepoId, userId, context);
				context.progress(95);
				context.result(view);
			}
			finally {
				org.springframework.security.core.context.SecurityContextHolder.clearContext();
			}
		});
	}

	private RepoTagOrganizeView buildPlan(String repoId, String userId, AiJobService.JobContext context) {
		// 规则预清洗：先重算计数，保证 0 题与低频统计准确
		repoTagMapper.refreshUseCount(repoId);
		List<RepoTag> allTags = listTags(repoId);
		if (allTags.isEmpty()) {
			RepoTagOrganizeView empty = new RepoTagOrganizeView();
			empty.setRepoId(repoId);
			empty.setSummary(StringUtils.hasText(repoId) ? "当前题库标签池为空，请先跑一次 AI 体检或手动添加标签。"
					: "全局通用标签池为空。");
			empty.setAffectedQuestions(0);
			return empty;
		}

		List<RepoTag> zeroUse = new ArrayList<>();
		List<RepoTag> active = new ArrayList<>();
		Map<String, Integer> counts = new LinkedHashMap<>();
		for (RepoTag tag : allTags) {
			int count = tag.getUseCount() == null ? 0 : tag.getUseCount();
			counts.put(tag.getName(), count);
			if (count <= 0) {
				zeroUse.add(tag);
			}
			else {
				active.add(tag);
			}
		}

		if (active.isEmpty()) {
			RepoTagOrganizeView zeroOnly = new RepoTagOrganizeView();
			zeroOnly.setRepoId(repoId);
			for (RepoTag z : zeroUse) {
				RepoTagOrganizeView.Drop d = new RepoTagOrganizeView.Drop();
				d.setName(z.getName());
				d.setUseCount(0);
				d.setReason("无题目使用（0 题）");
				zeroOnly.getDrops().add(d);
			}
			zeroOnly.setSummary("发现 " + zeroUse.size() + " 个 0 题使用的僵尸标签，可直接清理。");
			zeroOnly.setAffectedQuestions(0);
			return zeroOnly;
		}

		// 高频锚点：优先已确认且使用次数 >= 4 的高频标签（最多 80 个）
		List<RepoTag> anchors = new ArrayList<>();
		List<RepoTag> remaining = new ArrayList<>();
		for (RepoTag tag : active) {
			int count = tag.getUseCount() == null ? 0 : tag.getUseCount();
			if (anchors.size() < MAX_ANCHOR_TAGS && (count >= 4 || RepoTag.STATUS_APPROVED.equals(tag.getStatus()))) {
				anchors.add(tag);
			}
			else {
				remaining.add(tag);
			}
		}
		// 待整理长尾池：优先把 pending 与 1~3 题的低频碎片排在最前面，突破 400 上限盲区
		remaining.sort(Comparator
				.comparingInt((RepoTag t) -> RepoTag.STATUS_PENDING.equals(t.getStatus()) ? 0 : 1)
				.thenComparingInt(t -> t.getUseCount() == null ? 0 : t.getUseCount())
				.thenComparing(RepoTag::getName));
		List<RepoTag> tail = remaining.size() > MAX_TAIL_TAGS ? remaining.subList(0, MAX_TAIL_TAGS) : remaining;

		StringBuilder anchorLines = new StringBuilder();
		for (RepoTag tag : anchors) {
			anchorLines.append(tag.getName()).append(" | ").append(tag.getUseCount() == null ? 0 : tag.getUseCount());
			if (StringUtils.hasText(tag.getGroupName())) {
				anchorLines.append(" | 分组:").append(tag.getGroupName());
			}
			anchorLines.append('\n');
		}
		StringBuilder tailLines = new StringBuilder();
		for (RepoTag tag : tail) {
			tailLines.append(tag.getName()).append(" | ").append(tag.getUseCount() == null ? 0 : tag.getUseCount())
					.append(RepoTag.STATUS_PENDING.equals(tag.getStatus()) ? " | 待确认" : "").append('\n');
		}

		String scopeLabel = "全局通用标签池";
		if (StringUtils.hasText(repoId)) {
			Repo repo = repoMapper.selectById(repoId);
			scopeLabel = repo != null && StringUtils.hasText(repo.getName()) ? "题库「" + repo.getName() + "」" : "当前题库";
		}

		context.progress(30);
		Map<String, String> vars = new LinkedHashMap<>();
		vars.put("scope", scopeLabel);
		vars.put("anchors", anchorLines.toString());
		vars.put("tags", tailLines.length() > 0 ? tailLines.toString() : "（暂无额外长尾标签，请重点整理上方核心标签的同义合并与分组）");
		vars.put("protectCount", String.valueOf(PROTECT_USE_COUNT));

		var request = cn.surveyking.server.ai.core.AiRequest.builder()
				.systemPrompt(support.prompts().render(PROMPT, vars))
				.userPrompt("请按上面的要求整理这套标签，重点把低频碎片归并到核心锚点标签，并为保留标签分好大类，只输出 JSON。")
				.temperature(Double.valueOf(0.2D)).background(true).build();
		var completion = support.call(AiUsageService.SCENE_REPO_AUDIT, userId, request, true);
		context.progress(80);
		RepoTagOrganizeView view = parse(completion == null ? null : completion.getText());
		view.setRepoId(repoId);

		// 把规则检测出的 0 题僵尸标签合并进 drops（去重）
		Set<String> existingDrops = new LinkedHashSet<>();
		for (RepoTagOrganizeView.Drop d : view.getDrops()) {
			if (StringUtils.hasText(d.getName())) {
				existingDrops.add(d.getName());
			}
		}
		for (RepoTag z : zeroUse) {
			if (existingDrops.add(z.getName())) {
				RepoTagOrganizeView.Drop d = new RepoTagOrganizeView.Drop();
				d.setName(z.getName());
				d.setUseCount(0);
				d.setReason("无题目使用（0 题）");
				view.getDrops().add(d);
			}
		}

		fillCounts(view, counts);
		if (remaining.size() > MAX_TAIL_TAGS) {
			String suffix = "（本次已优先覆盖前 " + MAX_TAIL_TAGS + " 个低频碎片，同步后可再次整理剩余 "
					+ (remaining.size() - MAX_TAIL_TAGS) + " 个标签）";
			view.setSummary((StringUtils.hasText(view.getSummary()) ? view.getSummary() : "已完成本批标签整理") + suffix);
		}
		return view;
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public int apply(RepoTagOrganizeView plan) {
		if (plan == null) {
			return 0;
		}
		String scopedRepoId = StringUtils.hasText(plan.getRepoId()) ? plan.getRepoId().trim() : null;
		int moved = 0;

		// 1) 合并：严格在 scopedRepoId 作用域内把 from 换成 to
		if (!CollectionUtils.isEmpty(plan.getMerges())) {
			for (RepoTagOrganizeView.Merge merge : plan.getMerges()) {
				if (!StringUtils.hasText(merge.getFrom()) || !StringUtils.hasText(merge.getTo())
						|| merge.getFrom().equals(merge.getTo())) {
					continue;
				}
				moved += templateMapper.renameTag(scopedRepoId, merge.getFrom(), merge.getTo());
				removeFromDict(scopedRepoId, merge.getFrom(), merge.getTo());
			}
		}

		// 2) 重新分配题目标签
		if (!CollectionUtils.isEmpty(plan.getRetag())) {
			for (RepoTagOrganizeView.Retag retag : plan.getRetag()) {
				if (!StringUtils.hasText(retag.getTag()) || CollectionUtils.isEmpty(retag.getReplaceWith())) {
					continue;
				}
				List<String> targets = new ArrayList<>();
				for (String t : retag.getReplaceWith()) {
					if (StringUtils.hasText(t) && !targets.contains(t.trim())) {
						targets.add(t.trim());
					}
				}
				if (targets.isEmpty()) {
					continue;
				}
				String first = targets.get(0);
				if (targets.size() == 1) {
					moved += templateMapper.renameTag(scopedRepoId, retag.getTag(), first);
				}
				else {
					moved += retagTemplatesWithMultiple(scopedRepoId, retag.getTag(), targets);
				}
				removeFromDict(scopedRepoId, retag.getTag(), first);
			}
		}

		// 3) 删除：受保护的（使用次数 >= 3）不删
		if (!CollectionUtils.isEmpty(plan.getDrops())) {
			for (RepoTagOrganizeView.Drop drop : plan.getDrops()) {
				if (!StringUtils.hasText(drop.getName())) {
					continue;
				}
				RepoTag tag = findByName(scopedRepoId, drop.getName());
				if (tag == null) {
					continue;
				}
				int count = tag.getUseCount() == null ? 0 : tag.getUseCount();
				if (count >= PROTECT_USE_COUNT) {
					continue;
				}
				if (count > 0) {
					templateMapper.removeTag(scopedRepoId, drop.getName());
				}
				repoTagMapper.deleteById(tag.getId());
			}
		}

		// 4) 持久化分组：将 AI 建议的 groups 真正写入 t_repo_tag.group_name
		if (!CollectionUtils.isEmpty(plan.getGroups())) {
			for (RepoTagOrganizeView.Group group : plan.getGroups()) {
				if (!StringUtils.hasText(group.getGroup()) || CollectionUtils.isEmpty(group.getTags())) {
					continue;
				}
				String gName = group.getGroup().trim();
				if (gName.length() > 32) {
					gName = gName.substring(0, 32);
				}
				var upd = Wrappers.<RepoTag>lambdaUpdate()
						.isNull(RepoTag::getMergedTo)
						.in(RepoTag::getName, group.getTags())
						.set(RepoTag::getGroupName, gName);
				if (scopedRepoId != null) {
					upd.eq(RepoTag::getRepoId, scopedRepoId);
				}
				else {
					upd.isNull(RepoTag::getRepoId);
				}
				repoTagMapper.update(null, upd);
			}
		}

		repoTagMapper.refreshUseCount(scopedRepoId);
		return moved;
	}

	private int retagTemplatesWithMultiple(String repoId, String oldTag, List<String> targets) {
		var query = Wrappers.<Template>lambdaQuery()
				.apply("json_contains(cast(tag as json), json_quote({0}))", oldTag);
		if (StringUtils.hasText(repoId)) {
			query.eq(Template::getRepoId, repoId);
		}
		List<Template> templates = templateMapper.selectList(query);
		int updated = 0;
		for (Template tpl : templates) {
			Set<String> nextTags = new LinkedHashSet<>();
			if (tpl.getTag() != null) {
				for (String existing : tpl.getTag()) {
					if (oldTag.equals(existing)) {
						nextTags.addAll(targets);
					}
					else if (StringUtils.hasText(existing)) {
						nextTags.add(existing);
					}
				}
			}
			Template patch = new Template();
			patch.setId(tpl.getId());
			patch.setTag(nextTags.toArray(new String[0]));
			templateMapper.updateById(patch);
			updated++;
		}
		return updated;
	}

	private void removeFromDict(String repoId, String fromName, String toName) {
		RepoTag from = findByName(repoId, fromName);
		if (from == null) {
			return;
		}
		RepoTag to = findByName(repoId, toName);
		if (to == null && StringUtils.hasText(toName)) {
			String trimmed = toName.trim();
			String normalized = repoTagService.normalize(trimmed);
			if (normalized != null) {
				RepoTag created = new RepoTag();
				created.setRepoId(from.getRepoId());
				created.setName(trimmed);
				created.setNormalized(normalized);
				created.setStatus(RepoTag.STATUS_APPROVED);
				created.setSource(RepoTag.SOURCE_AI);
				created.setUseCount(0);
				created.setCreateAt(new Date());
				created.setCreateBy(SecurityContextUtils.getUserId());
				repoTagMapper.insert(created);
				to = created;
			}
		}
		if (to != null && !from.getId().equals(to.getId())) {
			repoTagMapper.update(null, Wrappers.<RepoTag>lambdaUpdate().eq(RepoTag::getId, from.getId())
					.set(RepoTag::getMergedTo, to.getId()));
		}
	}

	private RepoTag findByName(String repoId, String name) {
		var query = Wrappers.<RepoTag>lambdaQuery()
				.eq(RepoTag::getName, name)
				.isNull(RepoTag::getMergedTo);
		if (StringUtils.hasText(repoId)) {
			query.eq(RepoTag::getRepoId, repoId);
		}
		else {
			query.isNull(RepoTag::getRepoId);
		}
		return repoTagMapper.selectOne(query.orderByDesc(RepoTag::getUseCount).last("limit 1"));
	}

	private List<RepoTag> listTags(String repoId) {
		var wrapper = Wrappers.<RepoTag>lambdaQuery().isNull(RepoTag::getMergedTo);
		if (StringUtils.hasText(repoId)) {
			wrapper.eq(RepoTag::getRepoId, repoId);
		}
		else {
			wrapper.isNull(RepoTag::getRepoId);
		}
		wrapper.orderByDesc(RepoTag::getUseCount).orderByAsc(RepoTag::getName);
		return repoTagMapper.selectList(wrapper);
	}

	/** 解析模型输出；解不出就给空方案，不抛异常打断用户 */
	private RepoTagOrganizeView parse(String json) {
		RepoTagOrganizeView view = new RepoTagOrganizeView();
		if (!StringUtils.hasText(json)) {
			view.setSummary("模型没有返回结果");
			return view;
		}
		try {
			tools.jackson.databind.JsonNode root = support.readJson(json, "AI 标签整理");
			if (root == null) {
				view.setSummary("模型返回的结果看不懂，请重试");
				return view;
			}
			view.setSummary(root.path("summary").asText(null));
			for (tools.jackson.databind.JsonNode node : root.path("merges")) {
				RepoTagOrganizeView.Merge merge = new RepoTagOrganizeView.Merge();
				merge.setFrom(node.path("from").asText(null));
				merge.setTo(node.path("to").asText(null));
				merge.setReason(node.path("reason").asText(null));
				if (StringUtils.hasText(merge.getFrom()) && StringUtils.hasText(merge.getTo())) {
					view.getMerges().add(merge);
				}
			}
			for (tools.jackson.databind.JsonNode node : root.path("drops")) {
				RepoTagOrganizeView.Drop drop = new RepoTagOrganizeView.Drop();
				drop.setName(node.path("name").asText(null));
				drop.setReason(node.path("reason").asText(null));
				if (StringUtils.hasText(drop.getName())) {
					view.getDrops().add(drop);
				}
			}
			for (tools.jackson.databind.JsonNode node : root.path("groups")) {
				RepoTagOrganizeView.Group group = new RepoTagOrganizeView.Group();
				group.setGroup(node.path("group").asText(null));
				for (tools.jackson.databind.JsonNode tag : node.path("tags")) {
					group.getTags().add(tag.asText());
				}
				if (StringUtils.hasText(group.getGroup())) {
					view.getGroups().add(group);
				}
			}
			for (tools.jackson.databind.JsonNode node : root.path("retag")) {
				RepoTagOrganizeView.Retag retag = new RepoTagOrganizeView.Retag();
				retag.setTag(node.path("tag").asText(null));
				for (tools.jackson.databind.JsonNode item : node.path("replaceWith")) {
					retag.getReplaceWith().add(item.asText());
				}
				retag.setReason(node.path("reason").asText(null));
				if (StringUtils.hasText(retag.getTag()) && !retag.getReplaceWith().isEmpty()) {
					view.getRetag().add(retag);
				}
			}
		}
		catch (Exception e) {
			log.warn("AI 标签整理：解析结果失败 {}", e.getMessage());
			view.setSummary("模型返回的结果看不懂，请重试");
		}
		return view;
	}

	private void fillCounts(RepoTagOrganizeView view, Map<String, Integer> counts) {
		int affected = 0;
		for (RepoTagOrganizeView.Merge merge : view.getMerges()) {
			merge.setUseCount(counts.get(merge.getFrom()));
			affected += counts.getOrDefault(merge.getFrom(), 0);
		}
		for (RepoTagOrganizeView.Drop drop : view.getDrops()) {
			drop.setUseCount(counts.get(drop.getName()));
			affected += counts.getOrDefault(drop.getName(), 0);
		}
		for (RepoTagOrganizeView.Retag retag : view.getRetag()) {
			retag.setUseCount(counts.get(retag.getTag()));
			affected += counts.getOrDefault(retag.getTag(), 0);
		}
		view.setAffectedQuestions(affected);
	}

}
