package cn.surveyking.server.impl;

import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.RepoTagView;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.RepoTag;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.RepoTagMapper;
import cn.surveyking.server.mapper.TemplateMapper;
import cn.surveyking.server.service.RepoTagService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/** 题库标签字典实现：支持「全局通用标签（repoId=null）+ 题库独立标签（repoId!=null）」双层隔离与复用 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RepoTagServiceImpl implements RepoTagService {

	private static final int MAX_NAME_LENGTH = 32;

	private static final int MAX_GROUP_LENGTH = 32;

	private static final int SAFE_DELETE_MAX_USE_COUNT = 3;

	private final RepoTagMapper repoTagMapper;

	private final TemplateMapper templateMapper;

	private final RepoMapper repoMapper;

	@Override
	public String normalize(String name) {
		if (!StringUtils.hasText(name)) {
			return null;
		}
		StringBuilder out = new StringBuilder(name.length());
		for (char ch : name.trim().toCharArray()) {
			if (Character.isWhitespace(ch) || ch == '\u3000' || ch == '\u00A0') {
				if (out.length() > 0 && out.charAt(out.length() - 1) != ' ') {
					out.append(' ');
				}
				continue;
			}
			out.append(ch);
		}
		String cleaned = out.toString().trim();
		if (cleaned.isEmpty()) {
			return null;
		}
		if (cleaned.length() > MAX_NAME_LENGTH) {
			cleaned = cleaned.substring(0, MAX_NAME_LENGTH);
		}
		return cleaned.replace(" ", "").toLowerCase();
	}

	@Override
	public List<String> candidateNames(String repoId, int limit, String keyword) {
		var wrapper = Wrappers.<RepoTag>lambdaQuery()
				.isNull(RepoTag::getMergedTo)
				.eq(RepoTag::getStatus, RepoTag.STATUS_APPROVED);
		if (StringUtils.hasText(repoId)) {
			// 严格隔离：只取当前题库标签 + 全局通用标签，不混入其他工种题库
			wrapper.and(w -> w.eq(RepoTag::getRepoId, repoId).or().isNull(RepoTag::getRepoId));
		}
		else {
			wrapper.isNull(RepoTag::getRepoId);
		}
		String normalizedKeyword = normalize(keyword);
		if (normalizedKeyword != null) {
			wrapper.like(RepoTag::getNormalized, normalizedKeyword);
		}
		wrapper.orderByDesc(RepoTag::getUseCount).last("limit " + Math.max(1, limit));
		List<RepoTag> rows = repoTagMapper.selectList(wrapper);
		List<String> own = new ArrayList<>();
		List<String> global = new ArrayList<>();
		for (RepoTag row : rows) {
			if (StringUtils.hasText(repoId) && repoId.equals(row.getRepoId())) {
				own.add(row.getName());
			}
			else {
				global.add(row.getName());
			}
		}
		Set<String> merged = new LinkedHashSet<>(own);
		merged.addAll(global);
		return new ArrayList<>(merged);
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public String registerFromAi(String repoId, String name, boolean allowNew, String userId) {
		String normalized = normalize(name);
		if (normalized == null) {
			return null;
		}
		RepoTag existing = StringUtils.hasText(repoId) ? findNormalized(repoId, normalized) : null;
		if (existing == null) {
			existing = findNormalizedGlobal(normalized);
		}
		if (existing != null) {
			repoTagMapper.update(null, Wrappers.<RepoTag>lambdaUpdate()
					.eq(RepoTag::getId, existing.getId())
					.setSql("use_count = use_count + 1"));
			return existing.getName();
		}
		if (!allowNew) {
			return null;
		}
		RepoTag tag = new RepoTag().setRepoId(StringUtils.hasText(repoId) ? repoId : null)
				.setName(name.trim()).setNormalized(normalized)
				.setStatus(RepoTag.STATUS_PENDING).setSource(RepoTag.SOURCE_AI).setUseCount(1)
				.setCreateBy(userId == null ? SecurityContextUtils.getUserId() : userId);
		try {
			repoTagMapper.insert(tag);
		}
		catch (DuplicateKeyException e) {
			RepoTag again = StringUtils.hasText(repoId) ? findNormalized(repoId, normalized)
					: findNormalizedGlobal(normalized);
			return again == null ? name.trim() : again.getName();
		}
		return name.trim();
	}

	@Override
	public List<RepoTagView> listView(String status, String keyword, String scope, String repoId, String groupName,
			Integer maxUseCount) {
		var wrapper = Wrappers.<RepoTag>lambdaQuery().isNull(RepoTag::getMergedTo);
		if (StringUtils.hasText(status) && !"all".equalsIgnoreCase(status)) {
			wrapper.eq(RepoTag::getStatus, status);
		}
		if ("global".equalsIgnoreCase(scope)) {
			wrapper.isNull(RepoTag::getRepoId);
		}
		else if ("repo".equalsIgnoreCase(scope)) {
			if (StringUtils.hasText(repoId)) {
				wrapper.eq(RepoTag::getRepoId, repoId);
			}
			else {
				wrapper.isNotNull(RepoTag::getRepoId);
			}
		}
		else if (StringUtils.hasText(repoId)) {
			wrapper.and(w -> w.eq(RepoTag::getRepoId, repoId).or().isNull(RepoTag::getRepoId));
		}

		if ("__ungrouped__".equals(groupName)) {
			wrapper.and(w -> w.isNull(RepoTag::getGroupName).or().eq(RepoTag::getGroupName, ""));
		}
		else if (StringUtils.hasText(groupName)) {
			wrapper.eq(RepoTag::getGroupName, groupName.trim());
		}

		if (maxUseCount != null && maxUseCount >= 0) {
			wrapper.le(RepoTag::getUseCount, maxUseCount);
		}

		String normalizedKeyword = normalize(keyword);
		if (normalizedKeyword != null) {
			wrapper.like(RepoTag::getNormalized, normalizedKeyword);
		}
		wrapper.orderByDesc(RepoTag::getUseCount).orderByAsc(RepoTag::getName);
		List<RepoTag> rows = repoTagMapper.selectList(wrapper);

		Set<String> repoIds = new LinkedHashSet<>();
		for (RepoTag row : rows) {
			if (StringUtils.hasText(row.getRepoId())) {
				repoIds.add(row.getRepoId());
			}
		}
		Map<String, String> repoNames = new HashMap<>();
		if (!repoIds.isEmpty()) {
			List<Repo> repos = repoMapper.selectList(Wrappers.<Repo>lambdaQuery()
					.select(Repo::getId, Repo::getName).in(Repo::getId, repoIds));
			for (Repo repo : repos) {
				repoNames.put(repo.getId(), repo.getName());
			}
		}

		List<RepoTagView> views = new ArrayList<>(rows.size());
		for (RepoTag row : rows) {
			RepoTagView view = new RepoTagView();
			view.setId(row.getId());
			view.setRepoId(row.getRepoId());
			view.setRepoName(StringUtils.hasText(row.getRepoId())
					? repoNames.getOrDefault(row.getRepoId(), "已删除题库") : "全局通用");
			view.setName(row.getName());
			view.setGroupName(row.getGroupName());
			view.setStatus(row.getStatus());
			view.setSource(row.getSource());
			view.setUseCount(row.getUseCount());
			views.add(view);
		}
		return views;
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public void renameTag(String id, String newName) {
		if (!StringUtils.hasText(id) || normalize(newName) == null) {
			return;
		}
		RepoTag tag = repoTagMapper.selectById(id);
		if (tag == null || newName.trim().equals(tag.getName())) {
			return;
		}
		String oldName = tag.getName();
		String trimmed = newName.trim();
		String normalized = normalize(trimmed);
		var conflictQuery = Wrappers.<RepoTag>lambdaQuery()
				.eq(RepoTag::getNormalized, normalized)
				.ne(RepoTag::getId, id)
				.isNull(RepoTag::getMergedTo);
		if (StringUtils.hasText(tag.getRepoId())) {
			conflictQuery.eq(RepoTag::getRepoId, tag.getRepoId());
		}
		else {
			conflictQuery.isNull(RepoTag::getRepoId);
		}
		RepoTag conflict = repoTagMapper.selectOne(conflictQuery.last("limit 1"));
		if (conflict != null) {
			throw new IllegalArgumentException(
					(StringUtils.hasText(tag.getRepoId()) ? "同题库" : "全局通用池") + "下已存在同名标签：" + trimmed);
		}
		try {
			repoTagMapper.update(null, Wrappers.<RepoTag>lambdaUpdate()
					.eq(RepoTag::getId, id)
					.set(RepoTag::getName, trimmed)
					.set(RepoTag::getNormalized, normalized));
		}
		catch (DuplicateKeyException e) {
			throw new IllegalArgumentException("同一作用域下已存在同名标签：" + trimmed, e);
		}
		templateMapper.renameTag(tag.getRepoId(), oldName, trimmed);
	}

	@Override
	public void approve(List<String> ids) {
		if (CollectionUtils.isEmpty(ids)) {
			return;
		}
		repoTagMapper.update(null, Wrappers.<RepoTag>lambdaUpdate()
				.in(RepoTag::getId, ids)
				.eq(RepoTag::getStatus, RepoTag.STATUS_PENDING)
				.set(RepoTag::getStatus, RepoTag.STATUS_APPROVED));
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public int merge(String fromId, String toId) {
		if (!StringUtils.hasText(fromId) || !StringUtils.hasText(toId) || fromId.equals(toId)) {
			return 0;
		}
		RepoTag from = repoTagMapper.selectById(fromId);
		RepoTag to = repoTagMapper.selectById(toId);
		if (from == null || to == null) {
			return 0;
		}
		// 允许：同题库合并、题库标签并入全局通用标签、全局标签并入全局标签；禁止跨不同题库误合并
		if (StringUtils.hasText(from.getRepoId()) && StringUtils.hasText(to.getRepoId())
				&& !Objects.equals(from.getRepoId(), to.getRepoId())) {
			throw new IllegalArgumentException("不能跨不同题库合并标签；如需跨题库复用，请先将目标标签提升为全局通用");
		}
		if (!StringUtils.hasText(from.getRepoId()) && StringUtils.hasText(to.getRepoId())) {
			throw new IllegalArgumentException("不能将全局通用标签合并进单个题库标签");
		}
		Set<String> visited = new LinkedHashSet<>();
		visited.add(fromId);
		RepoTag cursor = to;
		while (cursor != null && StringUtils.hasText(cursor.getMergedTo())) {
			String nextId = cursor.getMergedTo();
			if (fromId.equals(nextId) || !visited.add(nextId)) {
				throw new IllegalArgumentException("不能形成循环合并");
			}
			cursor = repoTagMapper.selectById(nextId);
		}
		int moved = templateMapper.renameTag(from.getRepoId(), from.getName(), to.getName());
		repoTagMapper.update(null, Wrappers.<RepoTag>lambdaUpdate()
				.eq(RepoTag::getId, fromId)
				.set(RepoTag::getMergedTo, toId));
		int fromCount = from.getUseCount() == null ? 0 : from.getUseCount().intValue();
		repoTagMapper.update(null, Wrappers.<RepoTag>lambdaUpdate()
				.eq(RepoTag::getId, toId)
				.setSql("use_count = use_count + " + Math.max(0, fromCount)));
		return moved;
	}

	@Override
	public void setGroup(List<String> ids, String groupName) {
		if (CollectionUtils.isEmpty(ids)) {
			return;
		}
		String cleaned = StringUtils.hasText(groupName) ? groupName.trim() : null;
		if (cleaned != null && cleaned.length() > MAX_GROUP_LENGTH) {
			cleaned = cleaned.substring(0, MAX_GROUP_LENGTH);
		}
		repoTagMapper.update(null, Wrappers.<RepoTag>lambdaUpdate()
				.in(RepoTag::getId, ids)
				.set(RepoTag::getGroupName, cleaned));
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public int promoteToGlobal(List<String> ids) {
		if (CollectionUtils.isEmpty(ids)) {
			return 0;
		}
		int promoted = 0;
		for (String id : ids) {
			RepoTag tag = repoTagMapper.selectById(id);
			if (tag == null || !StringUtils.hasText(tag.getRepoId()) || StringUtils.hasText(tag.getMergedTo())) {
				continue;
			}
			RepoTag globalExisting = findNormalizedGlobalAnyStatus(tag.getNormalized());
			if (globalExisting != null) {
				if (!tag.getName().equals(globalExisting.getName())) {
					templateMapper.renameTag(tag.getRepoId(), tag.getName(), globalExisting.getName());
				}
				repoTagMapper.update(null, Wrappers.<RepoTag>lambdaUpdate()
						.eq(RepoTag::getId, tag.getId())
						.set(RepoTag::getMergedTo, globalExisting.getId()));
				if (!RepoTag.STATUS_APPROVED.equals(globalExisting.getStatus())) {
					repoTagMapper.update(null, Wrappers.<RepoTag>lambdaUpdate()
							.eq(RepoTag::getId, globalExisting.getId())
							.set(RepoTag::getStatus, RepoTag.STATUS_APPROVED));
				}
			}
			else {
				repoTagMapper.update(null, Wrappers.<RepoTag>lambdaUpdate()
						.eq(RepoTag::getId, tag.getId())
						.set(RepoTag::getRepoId, null)
						.set(RepoTag::getStatus, RepoTag.STATUS_APPROVED));
			}
			promoted++;
		}
		if (promoted > 0) {
			repoTagMapper.refreshUseCount(null);
		}
		return promoted;
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public int batchDeleteLowFreq(List<String> ids, int maxUseCount) {
		if (CollectionUtils.isEmpty(ids)) {
			return 0;
		}
		int limit = Math.max(0, Math.min(maxUseCount, SAFE_DELETE_MAX_USE_COUNT));
		List<RepoTag> tags = repoTagMapper.selectBatchIds(ids);
		int deleted = 0;
		for (RepoTag tag : tags) {
			if (tag == null || StringUtils.hasText(tag.getMergedTo())) {
				continue;
			}
			int count = tag.getUseCount() == null ? 0 : tag.getUseCount();
			if (count > limit) {
				continue;
			}
			if (count > 0) {
				templateMapper.removeTag(tag.getRepoId(), tag.getName());
			}
			repoTagMapper.deleteById(tag.getId());
			deleted++;
		}
		return deleted;
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public int cleanupUnused(String scope, String repoId) {
		String targetRepo = "repo".equalsIgnoreCase(scope) && StringUtils.hasText(repoId) ? repoId : null;
		repoTagMapper.refreshUseCount(targetRepo);
		var wrapper = Wrappers.<RepoTag>lambdaQuery()
				.isNull(RepoTag::getMergedTo)
				.le(RepoTag::getUseCount, 0);
		if ("global".equalsIgnoreCase(scope)) {
			wrapper.isNull(RepoTag::getRepoId);
		}
		else if ("repo".equalsIgnoreCase(scope)) {
			if (StringUtils.hasText(repoId)) {
				wrapper.eq(RepoTag::getRepoId, repoId);
			}
			else {
				wrapper.isNotNull(RepoTag::getRepoId);
			}
		}
		else if (StringUtils.hasText(repoId)) {
			wrapper.eq(RepoTag::getRepoId, repoId);
		}
		return repoTagMapper.delete(wrapper);
	}

	@Override
	public void refreshUseCount(String repoId) {
		repoTagMapper.refreshUseCount(repoId);
	}

	private RepoTag findNormalized(String repoId, String normalized) {
		return repoTagMapper.selectOne(Wrappers.<RepoTag>lambdaQuery()
				.eq(RepoTag::getRepoId, repoId)
				.eq(RepoTag::getNormalized, normalized)
				.isNull(RepoTag::getMergedTo)
				.last("limit 1"));
	}

	/** 严格匹配全局通用已确认标签（repo_id IS NULL） */
	private RepoTag findNormalizedGlobal(String normalized) {
		return repoTagMapper.selectOne(Wrappers.<RepoTag>lambdaQuery()
				.isNull(RepoTag::getRepoId)
				.eq(RepoTag::getNormalized, normalized)
				.isNull(RepoTag::getMergedTo)
				.eq(RepoTag::getStatus, RepoTag.STATUS_APPROVED)
				.last("limit 1"));
	}

	private RepoTag findNormalizedGlobalAnyStatus(String normalized) {
		return repoTagMapper.selectOne(Wrappers.<RepoTag>lambdaQuery()
				.isNull(RepoTag::getRepoId)
				.eq(RepoTag::getNormalized, normalized)
				.isNull(RepoTag::getMergedTo)
				.last("limit 1"));
	}

}
