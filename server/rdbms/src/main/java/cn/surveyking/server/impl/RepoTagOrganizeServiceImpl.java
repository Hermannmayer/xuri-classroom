package cn.surveyking.server.impl;

import cn.surveyking.server.ai.core.AiJobService;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.RepoTagOrganizeView;
import cn.surveyking.server.domain.model.RepoTag;
import cn.surveyking.server.domain.model.Template;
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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/** AI 标签整理：模型只出方案，写库前必须由人确认；常用标签只允许合并、不允许删除 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RepoTagOrganizeServiceImpl implements RepoTagOrganizeService {

	private static final String PROMPT = "repo-tag-organize";

	/** 使用次数达到这个数的标签不允许被删除，只能合并 */
	private static final int PROTECT_USE_COUNT = 3;

	/** 一次最多送多少个标签给模型，避免提示词过长 */
	private static final int MAX_TAGS = 400;

	private final RepoTagMapper repoTagMapper;

	private final TemplateMapper templateMapper;

	private final RepoTagService repoTagService;

	private final AiAssistSupport support;

	private final AiJobService aiJobService;

	@Override
	public String propose(String repoId) {
		String userId = SecurityContextUtils.getUserId();
		var authentication = org.springframework.security.core.context.SecurityContextHolder.getContext()
				.getAuthentication();
		return aiJobService.submit(AiUsageService.SCENE_REPO_AUDIT, userId, context -> {
			org.springframework.security.core.context.SecurityContextHolder.getContext()
					.setAuthentication(authentication);
			try {
				context.progress(10);
				RepoTagOrganizeView view = buildPlan(repoId, userId, context);
				context.progress(95);
				context.result(view);
			}
			finally {
				org.springframework.security.core.context.SecurityContextHolder.clearContext();
			}
		});
	}

	private RepoTagOrganizeView buildPlan(String repoId, String userId, AiJobService.JobContext context) {
		List<RepoTag> tags = listTags(repoId);
		Map<String, Integer> counts = new LinkedHashMap<>();
		StringBuilder lines = new StringBuilder();
		for (RepoTag tag : tags) {
			int count = tag.getUseCount() == null ? 0 : tag.getUseCount();
			counts.put(tag.getName(), count);
			lines.append(tag.getName()).append(" | ").append(count).append('\n');
			if (counts.size() >= MAX_TAGS) {
				break;
			}
		}
		if (counts.isEmpty()) {
			RepoTagOrganizeView empty = new RepoTagOrganizeView();
			empty.setSummary("标签池还是空的，先跑一次 AI 体检把标签攒起来再整理。");
			empty.setAffectedQuestions(0);
			return empty;
		}
		// 模型这一趟要跑一分钟以上，先给到 30% 让用户看到确实在动
		context.progress(30);
		Map<String, String> vars = new LinkedHashMap<>();
		vars.put("tags", lines.toString());
		vars.put("protectCount", String.valueOf(PROTECT_USE_COUNT));
		var request = cn.surveyking.server.ai.core.AiRequest.builder()
				.systemPrompt(support.prompts().render(PROMPT, vars))
				.userPrompt("请按上面的要求整理这套标签，只输出 JSON。").temperature(Double.valueOf(0.2D))
				.background(true).build();
		var completion = support.call(AiUsageService.SCENE_REPO_AUDIT, userId, request, true);
		context.progress(80);
		RepoTagOrganizeView view = parse(completion == null ? null : completion.getText());
		fillCounts(view, counts);
		return view;
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public int apply(RepoTagOrganizeView plan) {
		if (plan == null) {
			return 0;
		}
		int moved = 0;
		// 1) 合并：把 from 的标签名在题目上换成 to
		if (!CollectionUtils.isEmpty(plan.getMerges())) {
			for (RepoTagOrganizeView.Merge merge : plan.getMerges()) {
				if (!StringUtils.hasText(merge.getFrom()) || !StringUtils.hasText(merge.getTo())
						|| merge.getFrom().equals(merge.getTo())) {
					continue;
				}
				moved += templateMapper.renameTag(merge.getFrom(), merge.getTo());
				removeFromDict(merge.getFrom(), merge.getTo());
			}
		}
		// 2) 重新分配题目标签：支持单目标重命名和多目标拆分，保留次要目标标签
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
					moved += templateMapper.renameTag(retag.getTag(), first);
				}
				else {
					moved += retagTemplatesWithMultiple(retag.getTag(), targets);
				}
				removeFromDict(retag.getTag(), first);
			}
		}
		// 3) 删除：受保护的（使用次数高）即使出现在方案里也不删
		if (!CollectionUtils.isEmpty(plan.getDrops())) {
			for (RepoTagOrganizeView.Drop drop : plan.getDrops()) {
				if (!StringUtils.hasText(drop.getName())) {
					continue;
				}
				RepoTag tag = findByName(drop.getName());
				if (tag == null) {
					continue;
				}
				int count = tag.getUseCount() == null ? 0 : tag.getUseCount();
				if (count >= PROTECT_USE_COUNT) {
					continue;
				}
				templateMapper.removeTag(drop.getName());
				repoTagMapper.deleteById(tag.getId());
			}
		}
		repoTagMapper.refreshUseCount(null);
		return moved;
	}

	private int retagTemplatesWithMultiple(String oldTag, List<String> targets) {
		List<Template> templates = templateMapper.selectList(Wrappers.<Template>lambdaQuery()
				.apply("json_contains(cast(tag as json), json_quote({0}))", oldTag));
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

	private void removeFromDict(String fromName, String toName) {
		RepoTag from = findByName(fromName);
		if (from == null) {
			return;
		}
		RepoTag to = findByName(toName);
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

	private RepoTag findByName(String name) {
		return repoTagMapper.selectOne(Wrappers.<RepoTag>lambdaQuery()
				.eq(RepoTag::getName, name)
				.isNull(RepoTag::getMergedTo)
				.orderByDesc(RepoTag::getUseCount)
				.last("limit 1"));
	}

	private List<RepoTag> listTags(String repoId) {
		var wrapper = Wrappers.<RepoTag>lambdaQuery().isNull(RepoTag::getMergedTo);
		if (StringUtils.hasText(repoId)) {
			// 全站整理时把该题库的也带上，但不限制只看这个题库
			wrapper.eq(RepoTag::getRepoId, repoId);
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
