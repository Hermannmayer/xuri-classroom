package cn.surveyking.server.impl;

import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.model.RepoTag;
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
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** 题库标签字典实现：所有写入都先规范化，避免同义标签被当成两个 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RepoTagServiceImpl implements RepoTagService {

	private static final int MAX_NAME_LENGTH = 32;

	private final RepoTagMapper repoTagMapper;

	private final TemplateMapper templateMapper;

	@Override
	public String normalize(String name) {
		if (!StringUtils.hasText(name)) {
			return null;
		}
		StringBuilder out = new StringBuilder(name.length());
		for (char ch : name.trim().toCharArray()) {
			// 全角空格与各种空白统一成半角，连续空白压成一个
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
		// 比对用：去掉所有空白并转小写，这样「无菌操作」与「无菌 操作」等价
		return cleaned.replace(" ", "").toLowerCase();
	}

	@Override
	public List<String> candidateNames(String repoId, int limit, String keyword) {
		var wrapper = Wrappers.<RepoTag>lambdaQuery()
				.isNull(RepoTag::getMergedTo)
				.eq(RepoTag::getStatus, RepoTag.STATUS_APPROVED);
		String normalizedKeyword = normalize(keyword);
		if (normalizedKeyword != null) {
			wrapper.like(RepoTag::getNormalized, normalizedKeyword);
		}
		wrapper.orderByDesc(RepoTag::getUseCount).last("limit " + Math.max(1, limit));
		List<RepoTag> rows = repoTagMapper.selectList(wrapper);
		// 该题库自己的标签排前面，其余作为全站候选跟在后面
		List<String> own = new ArrayList<>();
		List<String> global = new ArrayList<>();
		for (RepoTag row : rows) {
			if (repoId != null && repoId.equals(row.getRepoId())) {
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
		RepoTag existing = findNormalized(repoId, normalized);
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
		RepoTag tag = new RepoTag().setRepoId(repoId).setName(name.trim()).setNormalized(normalized)
				.setStatus(RepoTag.STATUS_PENDING).setSource(RepoTag.SOURCE_AI).setUseCount(1)
				.setCreateBy(userId == null ? SecurityContextUtils.getUserId() : userId);
		try {
			repoTagMapper.insert(tag);
		}
		catch (org.springframework.dao.DuplicateKeyException e) {
			// 并发下同一个人建了同名标签，按已存在处理
			RepoTag again = findNormalized(repoId, normalized);
			return again == null ? name.trim() : again.getName();
		}
		return name.trim();
	}

	@Override
	public List<cn.surveyking.server.domain.dto.RepoTagView> listView(String status, String keyword) {
		var wrapper = Wrappers.<RepoTag>lambdaQuery().isNull(RepoTag::getMergedTo);
		if (StringUtils.hasText(status)) {
			wrapper.eq(RepoTag::getStatus, status);
		}
		String normalizedKeyword = normalize(keyword);
		if (normalizedKeyword != null) {
			wrapper.like(RepoTag::getNormalized, normalizedKeyword);
		}
		wrapper.orderByDesc(RepoTag::getUseCount).orderByAsc(RepoTag::getName);
		List<RepoTag> rows = repoTagMapper.selectList(wrapper);
		List<cn.surveyking.server.domain.dto.RepoTagView> views = new ArrayList<>();
		for (RepoTag row : rows) {
			cn.surveyking.server.domain.dto.RepoTagView view = new cn.surveyking.server.domain.dto.RepoTagView();
			view.setId(row.getId());
			view.setRepoId(row.getRepoId());
			view.setName(row.getName());
			view.setStatus(row.getStatus());
			view.setSource(row.getSource());
			view.setUseCount(row.getUseCount());
			if (row.getMergedTo() != null) {
				RepoTag target = repoTagMapper.selectById(row.getMergedTo());
				view.setMergedToName(target == null ? null : target.getName());
			}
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
		RepoTag conflict = repoTagMapper.selectOne(Wrappers.<RepoTag>lambdaQuery()
				.eq(RepoTag::getRepoId, tag.getRepoId())
				.eq(RepoTag::getNormalized, normalized)
				.ne(RepoTag::getId, id)
				.isNull(RepoTag::getMergedTo)
				.last("limit 1"));
		if (conflict != null) {
			throw new IllegalArgumentException("同题库下已存在同名标签: " + trimmed);
		}
		try {
			repoTagMapper.update(null, Wrappers.<RepoTag>lambdaUpdate()
					.eq(RepoTag::getId, id)
					.set(RepoTag::getName, trimmed)
					.set(RepoTag::getNormalized, normalized));
		}
		catch (DuplicateKeyException e) {
			throw new IllegalArgumentException("同题库下已存在同名标签: " + trimmed, e);
		}
		templateMapper.renameTag(oldName, trimmed);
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
		int moved = templateMapper.renameTag(from.getName(), to.getName());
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

	private RepoTag findNormalizedGlobal(String normalized) {
		return repoTagMapper.selectOne(Wrappers.<RepoTag>lambdaQuery()
				.eq(RepoTag::getNormalized, normalized)
				.isNull(RepoTag::getMergedTo)
				.eq(RepoTag::getStatus, RepoTag.STATUS_APPROVED)
				.orderByDesc(RepoTag::getUseCount)
				.last("limit 1"));
	}
}
