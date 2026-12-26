// 题库列表排序、可见性过滤、创建人回填与分类树聚合辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.RepoCategoryView;
import cn.surveyking.server.domain.dto.RepoQuery;
import cn.surveyking.server.domain.dto.RepoView;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.RepoCategory;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.mapper.RepoCategoryMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.ClassResourceService;
import cn.surveyking.server.service.UserDeptScopeService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.CollectionUtils;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.LinkedList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

final class RepoQueryHelper {

	private static final String CLASS_REPO_ASSIGN_SQL = "EXISTS (SELECT 1 FROM t_class_resource cr"
			+ " WHERE cr.resource_id = t_repo.id AND cr.resource_type = 'repo' AND cr.is_deleted = 0"
			+ " AND cr.class_id IN (" + UserDeptScopeService.DEPT_SCOPE_SQL + "))";

	private RepoQueryHelper() {
	}

	static void applyRepoOrder(LambdaQueryWrapper<Repo> wrapper, RepoQuery query) {
		boolean desc = Boolean.TRUE.equals(query.getSortDesc());
		String sortBy = query.getSortBy() == null ? "" : query.getSortBy();
		switch (sortBy) {
			case "name":
				wrapper.last("ORDER BY CONVERT(name USING gbk) " + (desc ? "DESC" : "ASC"));
				break;
			case "category":
				wrapper.last("ORDER BY CONVERT(COALESCE(category, '') USING gbk) " + (desc ? "DESC" : "ASC"));
				break;
			case "mode":
				wrapper.last("ORDER BY mode " + (desc ? "DESC" : "ASC"));
				break;
			case "tag":
				wrapper.last("ORDER BY COALESCE(tag, '') " + (desc ? "DESC" : "ASC"));
				break;
			case "total":
				wrapper.last("ORDER BY (SELECT COUNT(*) FROM t_template tt WHERE tt.repo_id = t_repo.id AND tt.is_deleted = 0) "
						+ (desc ? "DESC" : "ASC"));
				break;
			case "updateAt":
				wrapper.orderBy(true, !desc, Repo::getUpdateAt);
				break;
			default:
				wrapper.orderBy(true, !desc, Repo::getCreateAt);
				break;
		}
	}

	static void fillCreatorNames(List<RepoView> views, UserMapper userMapper) {
		if (CollectionUtils.isEmpty(views)) {
			return;
		}
		List<String> userIds = views.stream().map(RepoView::getCreateBy)
				.filter(StringUtils::hasText).distinct().collect(Collectors.toList());
		if (userIds.isEmpty()) {
			return;
		}
		Map<String, String> names = userMapper.selectBatchIds(userIds).stream()
				.collect(Collectors.toMap(User::getId, user -> user.getName() == null ? "" : user.getName(),
						(left, right) -> left));
		views.forEach(view -> view.setCreateByName(names.get(view.getCreateBy())));
	}

	static void applyRepoVisibility(LambdaQueryWrapper<Repo> wrapper, String currentUserId, boolean memberOnly,
			UserMapper userMapper, ClassResourceService classResourceService) {
		if (SecurityContextUtils.isAdmin()) {
			return;
		}
		User current = userMapper.selectById(currentUserId);
		if (current != null && "student".equals(current.getUserType())) {
			Set<String> extRepoIds = classResourceService.listStudentExtensionRepoIds(currentUserId);
			if (extRepoIds != null && !extRepoIds.isEmpty()) {
				wrapper.and(w -> w.apply(CLASS_REPO_ASSIGN_SQL, currentUserId).or().in(Repo::getId, extRepoIds));
			}
			else {
				wrapper.apply(CLASS_REPO_ASSIGN_SQL, currentUserId);
			}
			return;
		}
		wrapper.and(x -> x.eq(Repo::getCreateBy, currentUserId).or().eq(Repo::getShared, true).or().apply(
				"EXISTS (SELECT 1 FROM t_repo_partner rp WHERE rp.repo_id = t_repo.id AND (rp.user_id = {0} OR (rp.dept_id IS NOT NULL AND rp.dept_id IN ("
						+ UserDeptScopeService.DEPT_SCOPE_SQL + "))))",
				currentUserId).or().apply(CLASS_REPO_ASSIGN_SQL, currentUserId));
	}

	static List<RepoCategoryView> listRepoCategories(String currentUserId, List<Repo> repos,
			RepoCategoryMapper repoCategoryMapper, Function<String, String> normalizeCategoryPath,
			String categoryPathSeparator, String uncategorizedName) {
		Map<String, Integer> repoCounts = new LinkedHashMap<>();
		for (Repo repo : repos) {
			if (repo == null) {
				continue;
			}
			repoCounts.merge(normalizeCategoryPath.apply(repo.getCategory()), 1, Integer::sum);
		}
		Map<String, RepoCategory> registryByPath = new LinkedHashMap<>();
		for (RepoCategory category : repoCategoryMapper.selectList(Wrappers.<RepoCategory>lambdaQuery())) {
			if (category == null || !StringUtils.hasText(category.getPath())) {
				continue;
			}
			registryByPath.put(normalizeCategoryPath.apply(category.getPath()), category);
		}
		Set<String> paths = new LinkedHashSet<>(registryByPath.keySet());
		for (String path : repoCounts.keySet()) {
			if (StringUtils.hasText(path)) {
				paths.add(path);
			}
		}
		Map<String, RepoCategoryView> nodes = new LinkedHashMap<>();
		for (String path : paths) {
			String[] segments = path.split(categoryPathSeparator);
			StringBuilder current = new StringBuilder();
			for (int i = 0; i < segments.length; i++) {
				if (i > 0) {
					current.append(categoryPathSeparator);
				}
				current.append(segments[i]);
				String nodePath = current.toString();
				if (nodes.containsKey(nodePath)) {
					continue;
				}
				RepoCategoryView view = new RepoCategoryView();
				view.setName(segments[i]);
				view.setPath(nodePath);
				int index = nodePath.lastIndexOf(categoryPathSeparator);
				view.setParentPath(index < 0 ? null : nodePath.substring(0, index));
				view.setCount(0);
				nodes.put(nodePath, view);
			}
		}
		registryByPath.forEach((path, category) -> {
			RepoCategoryView view = nodes.get(path);
			if (view == null) {
				return;
			}
			view.setId(category.getId());
			view.setName(category.getName());
			view.setParentId(category.getParentId());
		});
		repoCounts.forEach((path, count) -> {
			if (!StringUtils.hasText(path)) {
				return;
			}
			String cursor = path;
			while (StringUtils.hasText(cursor)) {
				RepoCategoryView view = nodes.get(cursor);
				if (view != null) {
					view.setCount((view.getCount() == null ? 0 : view.getCount()) + count);
				}
				int index = cursor.lastIndexOf(categoryPathSeparator);
				cursor = index < 0 ? null : cursor.substring(0, index);
			}
		});
		Integer uncategorized = repoCounts.get("");
		if (uncategorized != null && uncategorized > 0) {
			RepoCategoryView view = new RepoCategoryView();
			view.setName(uncategorizedName);
			view.setPath("");
			view.setCount(uncategorized);
			nodes.put("", view);
		}
		Map<String, List<RepoCategoryView>> children = new LinkedHashMap<>();
		List<RepoCategoryView> roots = new ArrayList<>();
		for (RepoCategoryView view : nodes.values()) {
			String parentPath = view.getParentPath();
			if (StringUtils.hasText(parentPath) && nodes.containsKey(parentPath)) {
				children.computeIfAbsent(parentPath, key -> new ArrayList<>()).add(view);
			}
			else {
				roots.add(view);
			}
		}
		Comparator<RepoCategoryView> byName = Comparator.comparing(RepoCategoryView::getName,
				Comparator.nullsLast(String::compareTo));
		roots.sort(byName);
		children.values().forEach(list -> list.sort(byName));
		List<RepoCategoryView> result = new ArrayList<>();
		LinkedList<RepoCategoryView> queue = new LinkedList<>(roots);
		while (!queue.isEmpty()) {
			RepoCategoryView view = queue.removeFirst();
			result.add(view);
			List<RepoCategoryView> sub = children.get(view.getPath());
			if (sub != null) {
				queue.addAll(0, sub);
			}
		}
		return result;
	}

	@FunctionalInterface
	interface ScopedCategoryMutator {
		void mutate(String oldPath, String newPath, String name);
	}

	static void createRepoCategory(cn.surveyking.server.domain.dto.RepoCategoryRequest request,
			RepoCategoryMapper repoCategoryMapper, Function<String, String> normalizeCategoryPath,
			String categoryPathSeparator) {
		if (request == null || !StringUtils.hasText(request.getName())) {
			throw new jakarta.validation.ValidationException("分类名不能为空");
		}
		String name = request.getName().trim();
		if (name.contains(categoryPathSeparator)) {
			throw new jakarta.validation.ValidationException("分类名不能包含 /");
		}
		RepoCategory parent = null;
		if (StringUtils.hasText(request.getParentId())) {
			parent = repoCategoryMapper.selectById(request.getParentId());
			if (parent == null) {
				throw new jakarta.validation.ValidationException("上级分类不存在，请刷新后重试");
			}
		}
		String parentPath = parent != null ? normalizeCategoryPath.apply(parent.getPath())
				: normalizeCategoryPath.apply(request.getParentPath());
		String path = StringUtils.hasText(parentPath) ? parentPath + categoryPathSeparator + name : name;
		if (path.length() > 255) {
			throw new jakarta.validation.ValidationException("分类层级过深");
		}
		Long exists = repoCategoryMapper
				.selectCount(Wrappers.<RepoCategory>lambdaQuery().eq(RepoCategory::getPath, path));
		if (exists != null && exists > 0) {
			throw new jakarta.validation.ValidationException("分类已存在");
		}
		RepoCategory category = new RepoCategory();
		category.setName(name);
		category.setParentId(parent == null ? null : parent.getId());
		category.setPath(path);
		try {
			repoCategoryMapper.insert(category);
		}
		catch (org.springframework.dao.DuplicateKeyException e) {
			throw new jakarta.validation.ValidationException("分类已存在");
		}
	}

	static void renameRepoCategory(cn.surveyking.server.domain.dto.RepoCategoryRequest request,
			RepoCategoryMapper repoCategoryMapper, cn.surveyking.server.mapper.RepoMapper repoMapper,
			Function<String, String> normalizeCategoryPath, String categoryPathSeparator, int maxNameLen,
			int maxPathLen, int maxRepoCategoryLen, ScopedCategoryMutator scopedMutator) {
		String oldPath = normalizeCategoryPath.apply(request == null ? null : request.getPath());
		if (!StringUtils.hasText(oldPath)) {
			throw new jakarta.validation.ValidationException("分类不能为空");
		}
		if (request.getName() == null || !StringUtils.hasText(request.getName().trim())) {
			throw new jakarta.validation.ValidationException("分类名不能为空");
		}
		String name = request.getName().trim();
		if (name.contains(categoryPathSeparator)) {
			throw new jakarta.validation.ValidationException("分类名不能包含 /");
		}
		if (name.length() > maxNameLen) {
			throw new jakarta.validation.ValidationException("分类名最多 " + maxNameLen + " 个字符");
		}
		int index = oldPath.lastIndexOf(categoryPathSeparator);
		String newPath = index < 0 ? name : oldPath.substring(0, index + 1) + name;
		if (newPath.length() > maxPathLen) {
			throw new jakarta.validation.ValidationException("分类层级过深");
		}
		if (repoCategoryMapper.countSubtree(oldPath) == 0 && repoMapper.countReposInCategory(oldPath) == 0) {
			throw new jakarta.validation.ValidationException("分类不存在，请刷新后重试");
		}
		if (newPath.equals(oldPath)) {
			return;
		}
		if (repoCategoryMapper.countSubtree(newPath) > 0 || repoMapper.countReposInCategory(newPath) > 0) {
			throw new jakarta.validation.ValidationException("分类已存在");
		}
		if (SecurityContextUtils.isAdmin()) {
			Integer longest = repoMapper.selectMaxRepoCategoryLength(oldPath);
			if (longest != null && longest - oldPath.length() + newPath.length() > maxRepoCategoryLen) {
				throw new jakarta.validation.ValidationException(
						"改名后分类下题库的路径会超过 " + maxRepoCategoryLen + " 个字符，请换个短一点的名字");
			}
			try {
				repoCategoryMapper.updateSubtreePath(oldPath, newPath);
				repoMapper.updateCategoryPrefix(oldPath, newPath);
			}
			catch (org.springframework.dao.DuplicateKeyException e) {
				throw new jakarta.validation.ValidationException("分类已存在");
			}
			repoCategoryMapper.update(null, Wrappers.<RepoCategory>lambdaUpdate()
					.eq(RepoCategory::getPath, newPath).set(RepoCategory::getName, name));
			return;
		}
		scopedMutator.mutate(oldPath, newPath, name);
	}

}
