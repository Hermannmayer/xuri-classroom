package cn.surveyking.server.impl;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.constant.TagCategoryEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.importer.ExcelRowImages;
import cn.surveyking.server.core.importer.ImportKind;
import cn.surveyking.server.core.importer.ImportPreview;
import cn.surveyking.server.core.importer.QuestionImageUploader;
import cn.surveyking.server.core.importer.TextQuestionParser;
import cn.surveyking.server.core.importer.WordQuestionParser;
import cn.surveyking.server.core.uitls.AnswerScoreEvaluator;
import cn.surveyking.server.core.uitls.RepoTemplateExcelParseHelper;
import cn.surveyking.server.core.uitls.RichTextSanitizer;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.core.uitls.ContextHelper;
import cn.surveyking.server.core.uitls.ExcelExporter;
import cn.surveyking.server.core.uitls.ExcelImportSecurity;
import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.domain.mapper.RepoViewMapper;
import cn.surveyking.server.domain.mapper.UserBookViewMapper;
import cn.surveyking.server.domain.model.*;
import cn.surveyking.server.mapper.RepoCategoryMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.RepoPartnerMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.AnswerService;
import cn.surveyking.server.service.BaseService;
import cn.surveyking.server.service.ClassResourceService;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.service.ProjectService;
import cn.surveyking.server.service.RepoService;
import cn.surveyking.server.service.UserDeptScopeService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.CollectionUtils;
import com.baomidou.mybatisplus.core.toolkit.IdWorker;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import lombok.SneakyThrows;
import lombok.extern.slf4j.Slf4j;
import cn.surveyking.server.core.extension.event.BizAssetLifecycleEvent;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.databind.ObjectMapper;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.ValidationException;
import java.util.*;
import java.util.stream.Collectors;
import java.util.Arrays;

import static cn.surveyking.server.impl.UserBookServiceImpl.BOOK_TYPE_WRONG;
import static com.baomidou.mybatisplus.core.toolkit.StringUtils.isNotBlank;





@Slf4j
@Transactional(rollbackFor = Exception.class)
@Service
@RequiredArgsConstructor
public class RepoServiceImpl extends BaseService<RepoMapper, Repo> implements RepoService {

	private final TemplateServiceImpl templateService;

	private final RepoViewMapper repoViewMapper;

	private final TagServiceImpl tagService;

	private final UserBookServiceImpl userBookService;

	private final UserBookViewMapper userBookViewMapper;

	private final AnswerServiceImpl answerService;

	private final RepoPartnerMapper repoPartnerMapper;


	private final RepoCategoryMapper repoCategoryMapper;

	private final UserDeptScopeService userDeptScopeService;


	private final ClassResourceService classResourceService;

	private final UserMapper userMapper;

	private final ProjectService projectService;

	private final ProjectMapper projectMapper;

	private final FileService fileService;

	private final ApplicationEventPublisher eventPublisher;


	private static final String UNCATEGORIZED_NAME = "未分类";


	private static final String CATEGORY_PATH_SEPARATOR = "/";

	private static final int MAX_CATEGORY_NAME_LENGTH = 64;

	private static final int MAX_CATEGORY_PATH_LENGTH = 255;

	private static final int MAX_REPO_CATEGORY_LENGTH = 64;

	private static final int MAX_IMPORT_QUESTIONS = 500;

	private static final ObjectMapper JSON_MAPPER = new ObjectMapper();







	private static final String CLASS_REPO_ASSIGN_SQL = "EXISTS (SELECT 1 FROM t_class_resource cr"
			+ " WHERE cr.resource_id = t_repo.id AND cr.resource_type = 'repo' AND cr.is_deleted = 0"
			+ " AND cr.class_id IN (" + UserDeptScopeService.DEPT_SCOPE_SQL + "))";

	/** 题库列表排序：只接受白名单字段，避免前端传任意列造成 SQL 注入式排序 */
	private void applyRepoOrder(com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<Repo> wrapper,
			RepoQuery query) {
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

	@Override
	public PaginationResponse<RepoView> listRepo(RepoQuery query) {
		String currentUserId = SecurityContextUtils.getUserId();
		com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<Repo> wrapper = Wrappers.<Repo>lambdaQuery()
				.like(isNotBlank(query.getName()), Repo::getName, query.getName())
				.eq(StringUtils.hasText(query.getCategory()), Repo::getCategory, query.getCategory());


		applyRepoVisibility(wrapper, currentUserId, Boolean.TRUE.equals(query.getMemberOnly()));
		wrapper.eq(query.getIsPractice() != null, Repo::getIsPractice, query.getIsPractice())
				.eq(query.getMode() != null, Repo::getMode, query.getMode());
		applyRepoOrder(wrapper, query);
		Page<Repo> page = pageByQuery(query, wrapper);
		PaginationResponse<RepoView> result = new PaginationResponse<>(page.getTotal(),
				repoViewMapper.toView(page.getRecords()));
		fillCreatorNames(result.getList());
		result.getList().forEach(repoView -> {
			repoView.setTotal(
					templateService.count(Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, repoView.getId())));

			repoView.setTemplateTags(this.getBaseMapper().selectRepoTemplateTags(repoView.getId()));

			repoView.setRepoQuestionTypes(this.getBaseMapper().selectRepoQuestionTypes(repoView.getId()));
		});
		return result;
	}

	/** 批量回填题库创建人名称：列表一次查全，避免逐行查库；查不到的名字保持为空 */
	private void fillCreatorNames(List<RepoView> views) {
		if (CollectionUtils.isEmpty(views)) {
			return;
		}
		List<String> userIds = views.stream().map(RepoView::getCreateBy)
				.filter(org.springframework.util.StringUtils::hasText).distinct().collect(Collectors.toList());
		if (userIds.isEmpty()) {
			return;
		}
		Map<String, String> names = userMapper.selectBatchIds(userIds).stream()
				.collect(Collectors.toMap(User::getId, user -> user.getName() == null ? "" : user.getName(),
						(left, right) -> left));
		views.forEach(view -> view.setCreateByName(names.get(view.getCreateBy())));
	}

	/** 题库可见性（listRepo 与 listRepoCategories 共用） */
	private void applyRepoVisibility(
			com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<Repo> wrapper, String currentUserId,
			boolean memberOnly) {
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
		wrapper.and(x -> {
			if (memberOnly) {

				x.eq(Repo::getCreateBy, currentUserId).or().eq(Repo::getShared, true).or().apply(
						"EXISTS (SELECT 1 FROM t_repo_partner rp WHERE rp.repo_id = t_repo.id AND (rp.user_id = {0} OR (rp.dept_id IS NOT NULL AND rp.dept_id IN ("
								+ UserDeptScopeService.DEPT_SCOPE_SQL + "))))",
						currentUserId)

						.or().apply(CLASS_REPO_ASSIGN_SQL, currentUserId);
			}
			else {
				x.eq(Repo::getCreateBy, currentUserId).or(y -> y.eq(Repo::getShared, true)).or().apply(
						"EXISTS (SELECT 1 FROM t_repo_partner rp WHERE rp.repo_id = t_repo.id AND (rp.user_id = {0} OR (rp.dept_id IS NOT NULL AND rp.dept_id IN ("
								+ UserDeptScopeService.DEPT_SCOPE_SQL + "))))",
						currentUserId)

						.or().apply(CLASS_REPO_ASSIGN_SQL, currentUserId);
			}
		});
	}

	/** 题库分类/文件夹列表：目录登记表 + t_repo 现有 category 的 distinct 值，扁平返回 */
	@Override
	public List<RepoCategoryView> listRepoCategories() {
		String currentUserId = SecurityContextUtils.getUserId();

		com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<Repo> repoWrapper = Wrappers
				.<Repo>lambdaQuery().select(Repo::getId, Repo::getCategory);
		applyRepoVisibility(repoWrapper, currentUserId, false);
		Map<String, Integer> repoCounts = new LinkedHashMap<>();
		for (Repo repo : list(repoWrapper)) {
			if (repo == null) {
				continue;
			}
			repoCounts.merge(normalizeCategoryPath(repo.getCategory()), 1, Integer::sum);
		}


		Map<String, RepoCategory> registryByPath = new LinkedHashMap<>();
		for (RepoCategory category : repoCategoryMapper.selectList(Wrappers.<RepoCategory>lambdaQuery())) {
			if (category == null || !StringUtils.hasText(category.getPath())) {
				continue;
			}
			registryByPath.put(normalizeCategoryPath(category.getPath()), category);
		}


		Set<String> paths = new LinkedHashSet<>(registryByPath.keySet());
		for (String path : repoCounts.keySet()) {
			if (StringUtils.hasText(path)) {
				paths.add(path);
			}
		}
		Map<String, RepoCategoryView> nodes = new LinkedHashMap<>();
		for (String path : paths) {
			String[] segments = path.split(CATEGORY_PATH_SEPARATOR);
			StringBuilder current = new StringBuilder();
			for (int i = 0; i < segments.length; i++) {
				if (i > 0) {
					current.append(CATEGORY_PATH_SEPARATOR);
				}
				current.append(segments[i]);
				String nodePath = current.toString();
				if (nodes.containsKey(nodePath)) {
					continue;
				}
				RepoCategoryView view = new RepoCategoryView();
				view.setName(segments[i]);
				view.setPath(nodePath);
				int index = nodePath.lastIndexOf(CATEGORY_PATH_SEPARATOR);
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
				int index = cursor.lastIndexOf(CATEGORY_PATH_SEPARATOR);
				cursor = index < 0 ? null : cursor.substring(0, index);
			}
		});


		Integer uncategorized = repoCounts.get("");
		if (uncategorized != null && uncategorized > 0) {
			RepoCategoryView view = new RepoCategoryView();
			view.setName(UNCATEGORIZED_NAME);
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

	@Override
	public void createRepoCategory(RepoCategoryRequest request) {
		if (request == null || !StringUtils.hasText(request.getName())) {
			throw new ValidationException("分类名不能为空");
		}
		String name = request.getName().trim();
		if (name.contains(CATEGORY_PATH_SEPARATOR)) {
			throw new ValidationException("分类名不能包含 /");
		}

		RepoCategory parent = null;
		if (StringUtils.hasText(request.getParentId())) {
			parent = repoCategoryMapper.selectById(request.getParentId());
			if (parent == null) {
				throw new ValidationException("上级分类不存在，请刷新后重试");
			}
		}
		String parentPath = parent != null ? normalizeCategoryPath(parent.getPath())
				: normalizeCategoryPath(request.getParentPath());
		String path = StringUtils.hasText(parentPath) ? parentPath + CATEGORY_PATH_SEPARATOR + name : name;
		if (path.length() > 255) {
			throw new ValidationException("分类层级过深");
		}
		Long exists = repoCategoryMapper
				.selectCount(Wrappers.<RepoCategory>lambdaQuery().eq(RepoCategory::getPath, path));
		if (exists != null && exists > 0) {
			throw new ValidationException("分类已存在");
		}
		RepoCategory category = new RepoCategory();
		category.setName(name);
		category.setParentId(parent == null ? null : parent.getId());
		category.setPath(path);
		try {
			repoCategoryMapper.insert(category);
		}
		catch (DuplicateKeyException e) {

			throw new ValidationException("分类已存在");
		}
	}

	/** 分类改名：登记表与题库归属的 path 前缀在同一个事务里一起换，子分类跟着换前缀 */
	@Override
	public void renameRepoCategory(RepoCategoryRequest request) {
		String oldPath = normalizeCategoryPath(request == null ? null : request.getPath());
		if (!StringUtils.hasText(oldPath)) {
			throw new ValidationException("分类不能为空");
		}
		if (request.getName() == null || !StringUtils.hasText(request.getName().trim())) {
			throw new ValidationException("分类名不能为空");
		}
		String name = request.getName().trim();
		if (name.contains(CATEGORY_PATH_SEPARATOR)) {
			throw new ValidationException("分类名不能包含 /");
		}
		if (name.length() > MAX_CATEGORY_NAME_LENGTH) {
			throw new ValidationException("分类名最多 " + MAX_CATEGORY_NAME_LENGTH + " 个字符");
		}
		int index = oldPath.lastIndexOf(CATEGORY_PATH_SEPARATOR);
		String newPath = index < 0 ? name : oldPath.substring(0, index + 1) + name;
		if (newPath.length() > MAX_CATEGORY_PATH_LENGTH) {
			throw new ValidationException("分类层级过深");
		}
		RepoMapper repoMapper = getBaseMapper();
		if (repoCategoryMapper.countSubtree(oldPath) == 0 && repoMapper.countReposInCategory(oldPath) == 0) {
			throw new ValidationException("分类不存在，请刷新后重试");
		}
		if (newPath.equals(oldPath)) {
			return;
		}
		if (repoCategoryMapper.countSubtree(newPath) > 0 || repoMapper.countReposInCategory(newPath) > 0) {
			throw new ValidationException("分类已存在");
		}
		if (SecurityContextUtils.isAdmin()) {
			Integer longest = repoMapper.selectMaxRepoCategoryLength(oldPath);
			if (longest != null && longest - oldPath.length() + newPath.length() > MAX_REPO_CATEGORY_LENGTH) {
				throw new ValidationException(
						"改名后分类下题库的路径会超过 " + MAX_REPO_CATEGORY_LENGTH + " 个字符，请换个短一点的名字");
			}
			try {
				repoCategoryMapper.updateSubtreePath(oldPath, newPath);
				repoMapper.updateCategoryPrefix(oldPath, newPath);
			}
			catch (DuplicateKeyException e) {
				throw new ValidationException("分类已存在");
			}
			repoCategoryMapper.update(null, Wrappers.<RepoCategory>lambdaUpdate()
					.eq(RepoCategory::getPath, newPath).set(RepoCategory::getName, name));
			return;
		}
		mutateCategorySubtreeScoped(oldPath, newPath, name, null, false);
	}

	/** 移动分类：整棵子树换前缀、题库归属同事务跟换，并拒绝移到自身或自己的子分类下 */
	@Override
	public void moveRepoCategory(String path, String newParentPath) {
		String oldPath = normalizeCategoryPath(path);
		if (!StringUtils.hasText(oldPath)) {
			throw new ValidationException("分类不能为空");
		}
		String parentPath = normalizeCategoryPath(newParentPath);
		int index = oldPath.lastIndexOf(CATEGORY_PATH_SEPARATOR);
		String currentParent = index < 0 ? "" : oldPath.substring(0, index);
		RepoMapper repoMapper = getBaseMapper();
		if (repoCategoryMapper.countSubtree(oldPath) == 0 && repoMapper.countReposInCategory(oldPath) == 0) {
			throw new ValidationException("分类不存在，请刷新后重试");
		}
		if (currentParent.equals(parentPath)) {
			return;
		}
		if (StringUtils.hasText(parentPath)) {
			if (parentPath.equals(oldPath) || parentPath.startsWith(oldPath + CATEGORY_PATH_SEPARATOR)) {
				throw new ValidationException("不能移动到自身或自己的子分类下");
			}
			if (repoCategoryMapper.countSubtree(parentPath) == 0
					&& repoMapper.countReposInCategory(parentPath) == 0) {
				throw new ValidationException("目标分类不存在，请刷新后重试");
			}
		}
		String name = oldPath.substring(index + 1);
		String newPath = StringUtils.hasText(parentPath) ? parentPath + CATEGORY_PATH_SEPARATOR + name : name;
		if (newPath.length() > MAX_CATEGORY_PATH_LENGTH) {
			throw new ValidationException("分类层级过深");
		}
		if (repoCategoryMapper.countSubtree(newPath) > 0 || repoMapper.countReposInCategory(newPath) > 0) {
			throw new ValidationException("目标位置已有同名分类");
		}
		if (SecurityContextUtils.isAdmin()) {
			Integer longest = repoMapper.selectMaxRepoCategoryLength(oldPath);
			if (longest != null && longest - oldPath.length() + newPath.length() > MAX_REPO_CATEGORY_LENGTH) {
				throw new ValidationException("移动后分类下题库的路径会超过 " + MAX_REPO_CATEGORY_LENGTH
						+ " 个字符，请换个浅一点的目标分类");
			}
			try {
				repoCategoryMapper.updateSubtreePath(oldPath, newPath);
				repoMapper.updateCategoryPrefix(oldPath, newPath);
			}
			catch (DuplicateKeyException e) {
				throw new ValidationException("目标位置已有同名分类");
			}
			RepoCategory parent = StringUtils.hasText(parentPath)
					? repoCategoryMapper.selectOne(
							Wrappers.<RepoCategory>lambdaQuery().eq(RepoCategory::getPath, parentPath).last("limit 1"))
					: null;
			repoCategoryMapper.updateParentId(newPath, parent == null ? null : parent.getId());
			return;
		}
		mutateCategorySubtreeScoped(oldPath, newPath, name, parentPath, true);
	}

	/** 非管理员重命名/移动分类：仅修改当前用户有权管理的题库，绝不篡改他人私有题库分类 */
	private void mutateCategorySubtreeScoped(String oldPath, String newPath, String name, String parentPath,
			boolean isMove) {
		String userId = SecurityContextUtils.getUserId();
		User current = userMapper.selectById(userId);
		if (current != null && "student".equals(current.getUserType())) {
			throw new AccessDeniedException("学员没有题库管理权限");
		}
		Set<String> deptScope = userDeptScopeService.resolveDeptScope(userId);
		List<Repo> allReposInSubtree = list(Wrappers.<Repo>lambdaQuery()
				.select(Repo::getId, Repo::getCategory, Repo::getCreateBy)
				.and(w -> w.eq(Repo::getCategory, oldPath)
						.or().likeRight(Repo::getCategory, oldPath + CATEGORY_PATH_SEPARATOR)));
		List<Repo> manageableRepos = new ArrayList<>();
		boolean hasOtherRepos = false;
		for (Repo repo : allReposInSubtree) {
			if (canManageRepoEntity(repo, userId, deptScope)) {
				manageableRepos.add(repo);
			}
			else {
				hasOtherRepos = true;
			}
		}
		List<RepoCategory> categories = repoCategoryMapper.selectList(Wrappers.<RepoCategory>lambdaQuery()
				.and(w -> w.eq(RepoCategory::getPath, oldPath)
						.or().likeRight(RepoCategory::getPath, oldPath + CATEGORY_PATH_SEPARATOR)));
		boolean allOwnCategories = !categories.isEmpty()
				&& categories.stream().allMatch(c -> Objects.equals(c.getCreateBy(), userId));
		if (manageableRepos.isEmpty() && !allOwnCategories) {
			throw new AccessDeniedException("无权限修改该分类");
		}
		for (Repo repo : manageableRepos) {
			String currentCat = normalizeCategoryPath(repo.getCategory());
			String updatedCat = currentCat.equals(oldPath) ? newPath : newPath + currentCat.substring(oldPath.length());
			if (updatedCat.length() > MAX_REPO_CATEGORY_LENGTH) {
				throw new ValidationException((isMove ? "移动" : "改名") + "后分类下题库的路径会超过 "
						+ MAX_REPO_CATEGORY_LENGTH + " 个字符，请换个短一点的名字");
			}
		}
		for (Repo repo : manageableRepos) {
			String currentCat = normalizeCategoryPath(repo.getCategory());
			String updatedCat = currentCat.equals(oldPath) ? newPath : newPath + currentCat.substring(oldPath.length());
			update(Wrappers.<Repo>lambdaUpdate().eq(Repo::getId, repo.getId()).set(Repo::getCategory, updatedCat));
		}
		if (!hasOtherRepos && allOwnCategories) {
			try {
				repoCategoryMapper.updateSubtreePath(oldPath, newPath);
			}
			catch (DuplicateKeyException e) {
				throw new ValidationException(isMove ? "目标位置已有同名分类" : "分类已存在");
			}
			if (isMove) {
				RepoCategory parent = StringUtils.hasText(parentPath)
						? repoCategoryMapper.selectOne(Wrappers.<RepoCategory>lambdaQuery()
								.eq(RepoCategory::getPath, parentPath).last("limit 1"))
						: null;
				repoCategoryMapper.updateParentId(newPath, parent == null ? null : parent.getId());
			}
			else {
				repoCategoryMapper.update(null, Wrappers.<RepoCategory>lambdaUpdate()
						.eq(RepoCategory::getPath, newPath).set(RepoCategory::getName, name));
			}
		}
	}

	private boolean canManageRepoEntity(Repo repo, String userId, Set<String> deptScope) {
		if (repo == null) {
			return false;
		}
		if (SecurityContextUtils.isAdmin() || Objects.equals(repo.getCreateBy(), userId)) {
			return true;
		}
		return repoPartnerMapper
				.selectList(Wrappers.<RepoPartner>lambdaQuery().eq(RepoPartner::getRepoId, repo.getId()).and(w -> {
					w.eq(RepoPartner::getUserId, userId);
					if (deptScope != null && !deptScope.isEmpty()) {
						w.or().isNotNull(RepoPartner::getDeptId).in(RepoPartner::getDeptId, deptScope);
					}
				}))
				.stream().anyMatch(partner -> (partner.getAccessLevel() == null ? 2 : partner.getAccessLevel()) >= 2);
	}

	/** 删除分类：子树里还有题库就整单拒绝，允许时连整棵子分类的登记行一起删 */
	@Override
	public void deleteRepoCategory(RepoCategoryRequest request) {
		String path = normalizeCategoryPath(request == null ? null : request.getPath());
		if (!StringUtils.hasText(path)) {
			throw new ValidationException("分类不能为空");
		}
		if (!SecurityContextUtils.isAdmin()) {
			String userId = SecurityContextUtils.getUserId();
			User current = userMapper.selectById(userId);
			if (current != null && "student".equals(current.getUserType())) {
				throw new AccessDeniedException("学员没有题库管理权限");
			}
			List<RepoCategory> categories = repoCategoryMapper.selectList(Wrappers.<RepoCategory>lambdaQuery()
					.and(w -> w.eq(RepoCategory::getPath, path)
							.or().likeRight(RepoCategory::getPath, path + CATEGORY_PATH_SEPARATOR)));
			if (!categories.isEmpty()
					&& categories.stream().anyMatch(c -> !Objects.equals(c.getCreateBy(), userId))) {
				throw new AccessDeniedException("无权限删除他人创建的分类");
			}
		}
		RepoMapper repoMapper = getBaseMapper();
		long repos = repoMapper.countReposInCategory(path);
		if (repos > 0) {
			throw new ValidationException("分类下还有 " + repos + " 个题库，先移走再删");
		}
		if (repoCategoryMapper.deleteEmptySubtreePath(path) == 0) {
			long late = repoMapper.countReposInCategory(path);
			if (late > 0) {
				throw new ValidationException("分类下还有 " + late + " 个题库，先移走再删");
			}
			throw new ValidationException("分类不存在，请刷新后重试");
		}
	}

	/** 分类路径规范化：trim、反斜杠当 /、去掉首尾与重复的 /（t_repo.category 是自由文本） */
	private String normalizeCategoryPath(String category) {
		if (category == null) {
			return "";
		}
		String path = category.trim().replace('\\', '/').replaceAll("/{2,}", CATEGORY_PATH_SEPARATOR);
		while (path.startsWith(CATEGORY_PATH_SEPARATOR)) {
			path = path.substring(1);
		}
		while (path.endsWith(CATEGORY_PATH_SEPARATOR)) {
			path = path.substring(0, path.length() - 1);
		}
		return path;
	}

	/** 题库统计：题量、题型/难度分布、练习概况 */
	public RepoReportView repoReport(String repoId) {


		assertReadableRepo(repoId);
		Repo repo = getById(repoId);
		if (repo == null) {
			throw new ValidationException("题库不存在或已被删除");
		}
		RepoReportView view = new RepoReportView();
		view.setRepoId(repoId);
		view.setRepoName(repo.getName());

		List<Template> templates = templateService.list(Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, repoId));
		view.setTotal(templates.size());
		for (Template template : templates) {
			String type = template.getQuestionType() == null ? "未知" : template.getQuestionType().name();
			view.getByType().merge(type, 1, Integer::sum);
			String difficulty = StringUtils.hasText(template.getDifficulty()) ? template.getDifficulty() : "未标注";
			view.getByDifficulty().merge(difficulty, 1, Integer::sum);
		}

		List<Answer> answers = answerService.list(Wrappers.<Answer>lambdaQuery().eq(Answer::getRepoId, repoId)
				.isNotNull(Answer::getExamExerciseType));
		RepoReportView.Practice practice = view.getPractice();
		practice.setCount(answers.size());
		practice.setStudents((int) answers.stream().map(Answer::getCreateBy).filter(StringUtils::hasText).distinct().count());
		DoubleSummaryStatistics scoreStats = answers.stream().map(Answer::getExamScore).filter(Objects::nonNull)
				.mapToDouble(Double::doubleValue).summaryStatistics();
		practice.setAvgScore(scoreStats.getCount() == 0 ? null : scoreStats.getAverage());
		return view;
	}

	@Override
	public RepoView getRpo(String id) {
		assertReadableRepo(id);
		return repoViewMapper.toView(getById(id));
	}

	@Override
	public void addRepo(RepoRequest request) {
		request.setId(IdWorker.getIdStr());
		save(repoViewMapper.fromRequest(request));
		tagService.batchAddTag(request.getId(), TagCategoryEnum.repo, request.getTag());
	}

	@Override
	public void updateRepo(RepoRequest request) {
		assertManageRepo(request.getId());
		updateById(repoViewMapper.fromRequest(request));
		if (request.getName() != null && !request.getName().isBlank()) {
			eventPublisher.publishEvent(BizAssetLifecycleEvent.renameBizFolder("repo", request.getId(), request.getName()));
		}


		if (request.getName() != null) {
			getBaseMapper().update(null, Wrappers.<Repo>lambdaUpdate().eq(Repo::getId, request.getId())
					.set(Repo::getOpenStartAt, request.getOpenStartAt()).set(Repo::getOpenEndAt, request.getOpenEndAt()));
		}
		if (request.getTag() != null) {
			tagService.batchAddTag(request.getId(), TagCategoryEnum.repo, request.getTag());
		}
	}

	@Override
	public void deleteRepo(RepoRequest request) {
		assertManageRepo(request.getId());
		String id = request.getId();
		eventPublisher.publishEvent(BizAssetLifecycleEvent.deleteByOwner("repo", id));
		removeById(id);
		// 彻底删除题库：它的业务归档目录进目录回收站，30 天内可还原
		eventPublisher.publishEvent(BizAssetLifecycleEvent.trashBizFolder("repo", id));

		classResourceService.removeByResource(ClassResourceService.RESOURCE_TYPE_REPO, id);

		templateService.remove(Wrappers.<Template>lambdaUpdate().eq(Template::getRepoId, id));

		tagService.remove(Wrappers.<Tag>lambdaUpdate().eq(Tag::getEntityId, id));
	}

	@Override
	public void batchAddRepoTemplate(RepoTemplateRequest request) {
		assertManageRepo(request.getRepoId());
		List<Tag> tagList = new ArrayList<>();
		List<TemplateRequest> templatesAdd = new ArrayList<>();
		List<TemplateRequest> templatesUpdate = new ArrayList<>();
		List<Template> templateListOfCurrentRepo = templateService
				.list(Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, request.getRepoId()));

		request.getTemplates().forEach(template -> {
			if (template.getTemplate() != null && template.getTemplate().getType() != null) {
				template.setQuestionType(template.getTemplate().getType());
			}
			if (StringUtils.hasText(template.getName())) {
				template.setName(SchemaHelper.trimHtmlTag(template.getName()));
			}
			else if (template.getTemplate() != null && StringUtils.hasText(template.getTemplate().getTitle())) {
				template.setName(SchemaHelper.trimHtmlTag(template.getTemplate().getTitle()));
			}

			templateListOfCurrentRepo.stream()
					.filter(t -> StringUtils.hasText(t.getSerialNo()) && t.getSerialNo().equals(template.getSerialNo())
							&& t.getQuestionType() == template.getQuestionType())
					.findFirst().ifPresent(t -> {
						template.setId(t.getId());
					});

			if (template.getId() == null) {
				template.setId(IdWorker.getIdStr());
				templatesAdd.add(template);
			}
			else {
				templatesUpdate.add(template);
			}

			if (template.getTemplate().getTags() != null) {
				template.setTag(template.getTemplate().getTags().toArray(new String[0]));
			}

			List<String> tags = template.getTemplate().getTags();
			if (tags != null && tags.size() > 0) {
				tags.forEach(tagStr -> {
					Tag tag = new Tag();
					tag.setName(tagStr);
					tag.setEntityId(template.getId());
					tag.setCategory(TagCategoryEnum.template.name());
					tagList.add(tag);
				});
			}
		});

		assertTemplatesBelongToRepo(request.getRepoId(),
				templatesUpdate.stream().map(TemplateRequest::getId).collect(Collectors.toList()));

		if (!templatesAdd.isEmpty()) {

			templatesAdd.forEach(x -> x.setRepoId(request.getRepoId()));
			templateService.batchAddTemplate(templatesAdd);
		}
		if (!templatesUpdate.isEmpty()) {
			templatesUpdate.forEach(x -> {
				x.setRepoId(request.getRepoId());
				RichTextSanitizer.sanitizeSchema(x.getTemplate());
			});
			templateService.batchUpdateTemplate(templatesUpdate);

			tagService.remove(Wrappers.<Tag>lambdaUpdate().in(Tag::getEntityId,
					templatesUpdate.stream().map(x -> x.getId()).collect(Collectors.toList())));
		}


		if (!tagList.isEmpty()) {
			tagService.saveBatch(tagList);
		}
	}

	@Override
	public void batchUnBindTemplate(RepoTemplateRequest request) {
		assertManageRepo(request.getRepoId());
		List<String> templateIds = normalizeTemplateIds(request.getIds());
		if (!templateIds.isEmpty()) {
			assertTemplatesBelongToRepo(request.getRepoId(), templateIds);
			templateService.remove(Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, request.getRepoId())
					.in(Template::getId, templateIds));
			gcRepoRefs(request.getRepoId());
		}
	}

	private void gcRepoRefs(String repoId) {
		if (!StringUtils.hasText(repoId)) {
			return;
		}
		Runnable action = () -> {
			try {
				List<Template> remaining = templateService
						.list(Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, repoId));
				StringBuilder html = new StringBuilder();
				for (Template template : remaining) {
					if (template.getTemplate() != null) {
						try {
							html.append(JSON_MAPPER.writeValueAsString(template.getTemplate()));
						}
						catch (Exception ignored) {
						}
					}
				}
				fileService.replaceOwnerRefs("repo", repoId, html.toString());
				remaining.forEach(template -> fileService.syncFileQuestionRefs("repo", repoId, template.getTemplate()));
			}
			catch (Exception e) {
				log.warn("清理题库附件引用失败 repoId={}: {}", repoId, e.getMessage());
			}
		};
		if (TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					action.run();
				}
			});
		}
		else {
			action.run();
		}
	}

	/** 从题库里面挑选题目 */
	@Override
	public List<SurveySchema> pickQuestionFromRepo(List<ProjectSetting.RandomSurveyCondition> repos) {
		List<Template> templates = new ArrayList<>();
		repos.forEach(repo -> {
			assertReadableRepo(repo.getRepoId());
			List<String> taggedTemplateIds = templateService.listTaggedTemplateIds(repo.getRepoId(), repo.getTags());
			if (!CollectionUtils.isEmpty(repo.getTags()) && taggedTemplateIds.isEmpty()) {
				return;
			}
			List<Template> repoTemplates = templateService
					.list(Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, repo.getRepoId())
							.in(!CollectionUtils.isEmpty(repo.getTypes()), Template::getQuestionType, repo.getTypes())
							.in(!CollectionUtils.isEmpty(repo.getTags()), Template::getId, taggedTemplateIds));
			if (repo.getQuestionsNum() != null) {

				Collections.shuffle(repoTemplates);
				if (repoTemplates.size() > repo.getQuestionsNum()) {
					repoTemplates = repoTemplates.subList(0, repo.getQuestionsNum());
				}
			}


			repoTemplates.forEach(template -> {
				if (templates.stream().filter(x -> x.getId().equals(template.getId())).findFirst().isPresent()) {
					return;
				}
				if (repo.getExamScore() != null) {
					if (template.getTemplate().getAttribute() == null) {
						template.getTemplate().setAttribute(new SurveySchema.Attribute());
					}
					template.getTemplate().getAttribute().setExamScore(repo.getExamScore());
				}
				templates.add(template);
			});
		});

		return templates.stream().map(x -> {
			SurveySchema schema = x.getTemplate();
			schema.setId(x.getId());
			return schema;
		}).sorted(Comparator.comparing(SurveySchema::getType)).collect(Collectors.toList());
	}

	@Override
	@SneakyThrows
	public void importFromTemplate(RepoTemplateRequest request) {
		assertManageRepo(request.getRepoId());
		ImportKind kind = ImportKind.from(request.getKind());
		if (ImportKind.text == kind || (request.getFile() == null && StringUtils.hasText(request.getText()))) {
			request.setTemplates(parseTextToTemplate(request.getText(), request.getRepoId()));
		}
		else if (ImportKind.word == kind) {
			if (request.getFile() == null) {
				throw new ErrorCodeException(ErrorCode.FileParseError, "请上传 Word 文件");
			}
			request.setTemplates(parseWordToTemplate(request.getFile(), request.getRepoId()));
		}
		else {
			if (request.getFile() == null) {
				throw new ErrorCodeException(ErrorCode.FileParseError, "请上传 Excel 文件");
			}
			request.setTemplates(parseExcelToTemplate(request.getFile()));
		}
		batchAddRepoTemplate(request);
	}

	@Override
	public void importQuestions(RepoQuestionImportRequest request) {
		if (request == null || !StringUtils.hasText(request.getRepoId())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "请先选择题库");
		}
		assertManageRepo(request.getRepoId());
		List<SurveySchema> questions = request.getQuestions();
		if (questions == null || questions.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "没有要导入的题目");
		}
		if (questions.size() > MAX_IMPORT_QUESTIONS) {
			throw new ErrorCodeException(ErrorCode.ValidationError,
					"一次最多导入 " + MAX_IMPORT_QUESTIONS + " 道题，请分批导入");
		}
		Set<String> existing = existingQuestionKeys(request.getRepoId());
		List<TemplateRequest> templates = new ArrayList<>();
		int serial = maxSerialNo(request.getRepoId());
		int skipped = 0;
		for (SurveySchema schema : questions) {
			if (schema == null) {
				continue;
			}
			RichTextSanitizer.sanitizeSchema(schema);
			String name = SchemaHelper.trimHtmlTag(schema.getTitle());
			String key = questionKey(name);
			if (!key.isEmpty() && !existing.add(key)) {
				skipped += 1;
				continue;
			}
			templates.add(TemplateRequest.builder().serialNo(String.valueOf(++serial))
					.mode(ProjectModeEnum.exam).name(name)
					.chapter(schema.getChapter()).difficulty(schema.getDifficulty()).template(schema).build());
		}
		if (skipped > 0) {
			log.info("[repo-import] repoId={} 跳过 {} 道题干重复的题，实际导入 {} 道", request.getRepoId(), skipped,
					templates.size());
		}
		if (templates.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "没有要导入的题目");
		}
		RepoTemplateRequest repoTemplate = new RepoTemplateRequest();
		repoTemplate.setRepoId(request.getRepoId());
		repoTemplate.setTemplates(templates);
		batchAddRepoTemplate(repoTemplate);
	}

	/** 题库里已有题目的题干指纹，用于导入时跳过重复题 */
	private Set<String> existingQuestionKeys(String repoId) {
		Set<String> keys = new LinkedHashSet<>();
		if (!StringUtils.hasText(repoId)) {
			return keys;
		}
		List<Template> existing = templateService
				.list(Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, repoId).select(Template::getName));
		for (Template template : existing) {
			String key = questionKey(template == null ? null : template.getName());
			if (!key.isEmpty()) {
				keys.add(key);
			}
		}
		return keys;
	}

	/** 题干归一：去 HTML、去空白与标点、转小写，避免全角半角与空格差异造成误判 */
	private static String questionKey(String name) {
		String plain = SchemaHelper.trimHtmlTag(name);
		if (!StringUtils.hasText(plain)) {
			return "";
		}
		StringBuilder builder = new StringBuilder(plain.length());
		for (char ch : plain.toCharArray()) {
			if (Character.isLetterOrDigit(ch)) {
				builder.append(Character.toLowerCase(ch));
			}
		}
		return builder.toString();
	}

	/**
	 * Word 导入：上传文档内图片并把 [[IMG:N]] 占位符替换为图片 HTML，序号接在库内最大序号之后
	 * @param file Word 文件
	 * @param repoId 目标题库ID
	 * @return 待入库的题目模板
	 */
	private List<TemplateRequest> parseWordToTemplate(MultipartFile file, String repoId) {
		ImportPreview preview = new WordQuestionParser(file).parse();
		Map<String, String> urls = new HashMap<>();
		if (preview.getAttachments() != null) {
			preview.getAttachments().forEach((token, data) -> {
				String url = QuestionImageUploader.uploadPreviewUrl(fileService, data);
				if (url != null) {
					urls.put(token, url);
				}
			});
		}
		List<TemplateRequest> templates = new ArrayList<>();
		int serial = maxSerialNo(repoId);
		for (SurveySchema schema : preview.getFlat()) {
			resolveImageTokens(schema, urls);
			templates.add(TemplateRequest.builder().serialNo(String.valueOf(++serial))
					.mode(ProjectModeEnum.exam).name(SchemaHelper.trimHtmlTag(schema.getTitle()))
					.chapter(schema.getChapter()).difficulty(schema.getDifficulty()).template(schema).build());
		}
		if (templates.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "未识别到题目，请检查 Word 模板格式");
		}
		return templates;
	}

	private void resolveImageTokens(SurveySchema node, Map<String, String> urls) {
		if (node == null) {
			return;
		}
		String title = node.getTitle();
		if (title != null && title.contains("[[IMG:")) {
			for (Map.Entry<String, String> entry : urls.entrySet()) {
				title = title.replace(entry.getKey(), QuestionImageUploader.imgHtml(entry.getValue()));
			}
			boolean hasImage = title.contains("<img");
			title = title.replaceAll("\\s*\\[\\[IMG:\\d+\\]\\]", "").trim();
			node.setTitle(title);
			if (hasImage) {
				if (node.getAttribute() == null) {
					node.setAttribute(new SurveySchema.Attribute());
				}
				node.getAttribute().setRichTitle(true);
			}
		}
		if (node.getChildren() != null) {
			node.getChildren().forEach(child -> resolveImageTokens(child, urls));
		}
		if (node.getDataSource() != null && node.getChildren() != null) {
			for (SurveySchema.DataSource dataSource : node.getDataSource()) {
				node.getChildren().stream()
						.filter(child -> dataSource != null && dataSource.getValue() != null
								&& dataSource.getValue().equals(child.getId()))
						.findFirst().ifPresent(child -> dataSource.setLabel(child.getTitle()));
			}
		}
	}

	/**
	 * 题库内现有题目的最大数字序号，导入新题从其后追加，避免按序号匹配覆写旧题
	 * @param repoId 题库ID
	 * @return 最大序号，没有题目时为 0
	 */
	private int maxSerialNo(String repoId) {
		if (!StringUtils.hasText(repoId)) {
			return 0;
		}
		return templateService
				.list(Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, repoId).select(Template::getSerialNo))
				.stream().map(Template::getSerialNo).filter(s -> s != null && s.matches("\\d{1,9}"))
				.mapToInt(Integer::parseInt).max().orElse(0);
	}

	/** 文本导入：把解析结果转成题库模板条目（序号接在库内最大序号之后，不覆写旧题） */
	private List<TemplateRequest> parseTextToTemplate(String text, String repoId) {
		if (!StringUtils.hasText(text)) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "请提供要导入的题目文本");
		}
		ImportPreview preview = new TextQuestionParser(text).parse();
		List<TemplateRequest> templates = new ArrayList<>();
		int serial = maxSerialNo(repoId);
		for (SurveySchema schema : preview.getFlat()) {
			templates.add(TemplateRequest.builder().serialNo(String.valueOf(++serial))
					.mode(ProjectModeEnum.exam).name(SchemaHelper.trimHtmlTag(schema.getTitle()))
					.chapter(schema.getChapter()).difficulty(schema.getDifficulty()).template(schema).build());
		}
		if (templates.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "未识别到题目，请检查文本格式");
		}
		return templates;
	}

	@SneakyThrows
	private List<TemplateRequest> parseExcelToTemplate(MultipartFile file) {
		ExcelImportSecurity.validateFile(file);
		ExcelRowImages rowImages = readExcelImages(file);
		RepoTemplateExcelParseHelper helper = new RepoTemplateExcelParseHelper(file, rowImages);
		List<TemplateRequest> templates = helper.parse();
		attachExcelRowImages(rowImages, templates);
		for (RepoTemplateExcelParseHelper.ParseWarning warning : helper.getWarnings()) {
			log.warn("题库导入提示：{}", warning.getMessage());
		}
		return templates;
	}

	private ExcelRowImages readExcelImages(MultipartFile file) {
		try {
			ExcelRowImages rowImages = ExcelRowImages.read(file.getBytes());
			for (ExcelRowImages.Warning warning : rowImages.getWarnings()) {
				log.warn("题库导入提示：{}", warning.getMessage());
			}
			return rowImages;
		}
		catch (Exception e) {
			log.warn("题库导入：读取 Excel 内嵌图片失败，已按无图片导入：{}", e.getMessage());
			return ExcelRowImages.empty();
		}
	}

	/** 题库导入也吃 Excel 内嵌图片：按选项列挂到选项，其余按行挂到题干 */
	private void attachExcelRowImages(ExcelRowImages rowImages, List<TemplateRequest> templates) {
		int attached = QuestionImageUploader.attachRowImages(fileService, templates, rowImages);
		if (attached > 0) {
			log.info("题库导入：已把 {} 张 Excel 内嵌图片挂到选项/题干", attached);
		}
	}

	@Override
	public PaginationResponse<UserBookView> listUserBook(UserBookQuery query) {
		Page<UserBook> page = userBookService.pageByQuery(query,
				Wrappers.<UserBook>lambdaQuery().like(query.getName() != null, UserBook::getName, query.getName())
						.eq(query.getType() != null, UserBook::getType, query.getType())
						.ge(query.getStartDate() != null, UserBook::getCreateAt, query.getStartDate())
						.le(query.getEndDate() != null, UserBook::getCreateAt, query.getEndDate())

						.ge(query.getWrongTimesMin() != null, UserBook::getWrongTimes, query.getWrongTimesMin())

						.eq(query.getStatus() != null, UserBook::getStatus, query.getStatus())

						.eq(isNotBlank(query.getProjectId()), UserBook::getProjectId, query.getProjectId())
						.eq(isNotBlank(query.getRepoId()), UserBook::getRepoId, query.getRepoId())
						.eq(UserBook::getCreateBy, SecurityContextUtils.getUserId()));
		List<UserBook> records = page.getRecords();
		List<UserBookView> views = userBookViewMapper.toView(records);
		fillAvailability(views, records);
		return new PaginationResponse<>(page.getTotal(), views);
	}

	/** 递归在试卷结构中查找指定 id 的题目节点（保留富文本与解析） */
	private SurveySchema findQuestionInSurvey(SurveySchema root, String questionId) {
		if (root == null || !StringUtils.hasText(questionId)) {
			return null;
		}
		if (questionId.equals(root.getId()) && root.getType() != null
				&& SurveySchema.QuestionType.dataType().contains(root.getType())) {
			return root;
		}
		if (root.getChildren() != null) {
			for (SurveySchema child : root.getChildren()) {
				SurveySchema found = findQuestionInSurvey(child, questionId);
				if (found != null) {
					return found;
				}
			}
		}
		return null;
	}

	/** 直接查库取来源试卷结构，避免在事务内调用 @Transactional 代理抛异常污染外层事务 */
	private SurveySchema findProjectSurveyQuietly(String projectId) {
		if (!StringUtils.hasText(projectId)) {
			return null;
		}
		if (ExerciseProjectTemplate.EXERCISE_PROJECT_ID.equals(projectId)) {
			ProjectView exercise = ExerciseProjectTemplate.getExerciseTemplate();
			return exercise != null ? exercise.getSurvey() : null;
		}
		Project project = projectMapper.selectById(projectId);
		return project != null ? project.getSurvey() : null;
	}

	private SurveySchema resolveBookQuestionSchema(UserBook userBook) {
		if (StringUtils.hasText(userBook.getTemplateId())) {
			Template template = templateService.findReadableTemplate(userBook.getTemplateId());
			if (template != null && template.getTemplate() != null) {
				SurveySchema schema = template.getTemplate().deepCopy();
				schema.setId(template.getId());
				return schema;
			}
		}
		if (userBook.getQuestionSnapshot() != null) {
			SurveySchema snap = userBook.getQuestionSnapshot().deepCopy();
			if (!StringUtils.hasText(snap.getId()) && StringUtils.hasText(userBook.getTemplateId())) {
				snap.setId(userBook.getTemplateId());
			}
			return snap;
		}
		if (StringUtils.hasText(userBook.getProjectId()) && StringUtils.hasText(userBook.getTemplateId())) {
			SurveySchema projectSurvey = findProjectSurveyQuietly(userBook.getProjectId());
			if (projectSurvey != null) {
				SurveySchema fromProject = findQuestionInSurvey(projectSurvey, userBook.getTemplateId());
				if (fromProject != null) {
					return fromProject.deepCopy();
				}
			}
		}
		return null;
	}

	/** 给每条记录标出「这道题还能不能打开」：依次检查题库、题目快照与来源试卷 */
	private void fillAvailability(List<UserBookView> views, List<UserBook> records) {
		if (CollectionUtils.isEmpty(views)) {
			return;
		}
		Map<String, UserBook> recordById = new HashMap<>();
		if (records != null) {
			for (UserBook record : records) {
				if (record.getId() != null) {
					recordById.put(record.getId(), record);
				}
			}
		}
		Map<String, String> reasonCache = new HashMap<>();
		Map<String, SurveySchema> projectSurveyCache = new HashMap<>();
		for (UserBookView view : views) {
			String templateId = view.getTemplateId();
			String cacheKey = templateId == null ? "" : templateId;
			String reason = reasonCache.computeIfAbsent(cacheKey,
					key -> templateService.unreadableReason(key.isEmpty() ? null : key));
			if (reason == null) {
				view.setAvailable(true);
				view.setUnavailableReason(null);
				continue;
			}
			UserBook record = recordById.get(view.getId());
			if (record != null && record.getQuestionSnapshot() != null) {
				view.setAvailable(true);
				view.setUnavailableReason(null);
				continue;
			}
			if (StringUtils.hasText(view.getProjectId()) && StringUtils.hasText(templateId)) {
				SurveySchema survey = projectSurveyCache.computeIfAbsent(view.getProjectId(),
						this::findProjectSurveyQuietly);
				if (findQuestionInSurvey(survey, templateId) != null) {
					view.setAvailable(true);
					view.setUnavailableReason(null);
					continue;
				}
			}
			view.setAvailable(false);
			view.setUnavailableReason(reason);
		}
	}

	@Override
	public SurveySchema getUserBookQuestion(String id, Boolean withAnswer) {
		UserBook userBook = userBookService.getOne(Wrappers.<UserBook>lambdaQuery().eq(UserBook::getId, id)
				.eq(UserBook::getCreateBy, SecurityContextUtils.getUserId()));
		if (userBook == null) {
			throw new AccessDeniedException("笔记不存在或无权查看");
		}
		SurveySchema schema = resolveBookQuestionSchema(userBook);
		if (schema == null) {
			throw new ValidationException("这道题现在打不开：原题已从题库与来源试卷中移除，可在错题本列表中清理该条记录。");
		}
		if (!Boolean.TRUE.equals(withAnswer)) {
			SchemaHelper.ignoreAttributes(schema, "examCorrectAnswer", "examScore", "examMatchRule", "examAnalysis");
		}
		return schema;
	}

	@Override
	public void createUserBook(UserBookRequest request) {
		UserBook userBook = userBookViewMapper.fromRequest(request);
		if (UserBookServiceImpl.BOOK_TYPE_FAVORITE.equals(request.getType())) {
			assertFavoriteAllowed(request.getProjectId());
			fillFavoriteMeta(userBook, request);
		}
		userBookService.save(userBook);
	}

	@Override
	public List<String> listFavoriteTemplateIds() {
		return userBookService
				.list(Wrappers.<UserBook>lambdaQuery().eq(UserBook::getCreateBy, SecurityContextUtils.getUserId())
						.eq(UserBook::getType, UserBookServiceImpl.BOOK_TYPE_FAVORITE).select(UserBook::getTemplateId))
				.stream().map(UserBook::getTemplateId).filter(StringUtils::hasText).distinct()
				.collect(Collectors.toList());
	}

	@Override
	public boolean toggleFavorite(UserBookRequest request) {
		if (!StringUtils.hasText(request.getTemplateId())) {
			throw new ValidationException("缺少题目 id");
		}
		assertFavoriteAllowed(request.getProjectId());
		String userId = SecurityContextUtils.getUserId();
		LambdaQueryWrapper<UserBook> query = Wrappers.<UserBook>lambdaQuery()
				.eq(UserBook::getTemplateId, request.getTemplateId())
				.eq(UserBook::getType, UserBookServiceImpl.BOOK_TYPE_FAVORITE).eq(UserBook::getCreateBy, userId);
		if (StringUtils.hasText(request.getProjectId())) {
			query.eq(UserBook::getProjectId, request.getProjectId());
		}
		else {
			query.isNull(UserBook::getProjectId);
		}
		UserBook existing = userBookService.getOne(query.last("LIMIT 1"));
		if (existing != null) {
			userBookService.removeById(existing.getId());
			return false;
		}
		UserBook favorite = new UserBook();
		favorite.setTemplateId(request.getTemplateId());
		favorite.setType(UserBookServiceImpl.BOOK_TYPE_FAVORITE);
		favorite.setProjectId(StringUtils.hasText(request.getProjectId()) ? request.getProjectId() : null);
		fillFavoriteMeta(favorite, request);
		userBookService.save(favorite);
		return true;
	}

	private void assertFavoriteAllowed(String projectId) {
		if (!StringUtils.hasText(projectId)) {
			return;
		}
		ProjectView project = projectService.getProject(projectId);
		if (project != null && project.getSetting() != null && project.getSetting().getExamSetting() != null
				&& Boolean.FALSE.equals(project.getSetting().getExamSetting().getFavoriteEnabled())) {
			throw new ValidationException("本场考试已禁止收藏题目");
		}
	}

	private void fillFavoriteMeta(UserBook userBook, UserBookRequest request) {
		String name = request.getName();
		String repoId = request.getRepoId();
		if (StringUtils.hasText(request.getTemplateId())) {
			Template template = templateService.findReadableTemplate(request.getTemplateId());
			if (template != null) {
				name = StringUtils.hasText(template.getName()) ? template.getName() : name;
				repoId = template.getRepoId();
				if (template.getTemplate() != null) {
					SurveySchema snap = template.getTemplate().deepCopy();
					snap.setId(template.getId());
					userBook.setQuestionSnapshot(snap);
				}
			}
			else if (StringUtils.hasText(request.getProjectId())) {
				// 校验用户是否有权读取该项目：管理员/项目管理者，或本人已有该项目的作答记录
				String pid = request.getProjectId();
				String uid = SecurityContextUtils.getUserId();
				boolean allowedProject = SecurityContextUtils.isAdmin()
						|| SecurityContextUtils.hasAuthority("project:update")
						|| (StringUtils.hasText(uid) && answerService.count(Wrappers.<cn.surveyking.server.domain.model.Answer>lambdaQuery()
								.eq(cn.surveyking.server.domain.model.Answer::getProjectId, pid)
								.eq(cn.surveyking.server.domain.model.Answer::getCreateBy, uid)) > 0);
				if (!allowedProject) {
					throw new AccessDeniedException("无权收藏该项目的题目");
				}
				ProjectView proj = projectService.getProject(pid);
				if (proj != null && proj.getSurvey() != null) {
					SurveySchema fromProject = findQuestionInSurvey(proj.getSurvey(), request.getTemplateId());
					if (fromProject != null) {
						SurveySchema snap = fromProject.deepCopy();
						if (!SecurityContextUtils.isAdmin()
								&& !SecurityContextUtils.hasAuthority("project:update")) {
							SchemaHelper.ignoreAttributes(snap, "examCorrectAnswer", "examAnalysis");
						}
						userBook.setQuestionSnapshot(snap);
					}
				}
			}
		}
		userBook.setName(StringUtils.hasText(name) ? name : "题目 " + request.getTemplateId());
		userBook.setRepoId(repoId);
	}

	@Override
	public UserBookView updateUserBook(UserBookRequest request) {
		UserBookView result = new UserBookView();
		UserBook userBook = userBookViewMapper.fromRequest(request);
		boolean noteProvided = request.getNote() != null;
		String normalizedNote = noteProvided ? request.getNote().trim() : null;
		userBook.setNote(normalizedNote);
		UserBook existingUserBook = null;
		if (userBook.getId() != null) {
			assertOwnedUserBook(userBook.getId());
			existingUserBook = userBookService.getById(userBook.getId());
		}
		else if (StringUtils.hasText(request.getTemplateId())) {
			List<UserBook> userBooks = userBookService
					.list(Wrappers.<UserBook>lambdaQuery().eq(UserBook::getTemplateId, request.getTemplateId())
							.eq(UserBook::getCreateBy, SecurityContextUtils.getUserId())
							.orderByDesc(UserBook::getUpdateAt).orderByDesc(UserBook::getCreateAt));
			existingUserBook = selectUserBookForUpdate(userBooks, request);
			if (existingUserBook != null) {
				userBook.setId(existingUserBook.getId());
			}
		}
		if (noteProvided && !StringUtils.hasText(normalizedNote) && request.getAnswer() == null
				&& request.getPracticeCorrect() == null) {
			clearUserBookNote(existingUserBook);
			return result;
		}
		if (request.getPracticeCorrect() != null && existingUserBook != null) {
			if (Boolean.TRUE.equals(request.getPracticeCorrect())) {
				int nextCorrect = Optional.ofNullable(existingUserBook.getCorrectTimes()).orElse(0) + 1;
				userBook.setCorrectTimes(nextCorrect);
				result.setCorrectTimes(nextCorrect);
				if (nextCorrect >= 2 && request.getStatus() == null) {
					userBook.setStatus(1);
					result.setStatus(1);
				}
			}
			else {
				int nextWrong = Optional.ofNullable(existingUserBook.getWrongTimes()).orElse(0) + 1;
				userBook.setWrongTimes(nextWrong);
				userBook.setCorrectTimes(0);
				result.setWrongTimes(nextWrong);
				result.setCorrectTimes(0);
				if (Objects.equals(existingUserBook.getStatus(), 1) && request.getStatus() == null) {
					userBook.setStatus(0);
					result.setStatus(0);
				}
			}
		}
		else if (request.getAnswer() != null) {
			Template template = templateService.getReadableTemplate(request.getTemplateId());
			userBook.setRepoId(template.getRepoId());
			userBook.setName(template.getName());
			userBook.setType(BOOK_TYPE_WRONG);

			SurveySchema schema = template.getTemplate();
			if (schema == null) {
				throw new ValidationException("题目内容缺失");
			}
			SurveySchema.Attribute attribute = schema.getAttribute();
			if (attribute == null) {
				attribute = SurveySchema.Attribute.builder().build();
				schema.setAttribute(attribute);
			}
			attribute.setExamScore(5.0);
			schema.setId(template.getId());
			AnswerScoreEvaluator answerScoreEvaluator = new AnswerScoreEvaluator(schema,
					request.getAnswer());
			Double qScore = answerScoreEvaluator.eval();
			UserInfo userInfo = SecurityContextUtils.getUser();
			int baseCorrect = existingUserBook == null ? 0
					: Optional.ofNullable(existingUserBook.getCorrectTimes()).orElse(0);
			int baseWrong = existingUserBook == null ? 0
					: Optional.ofNullable(existingUserBook.getWrongTimes()).orElse(0);
			int threshold = userInfo == null ? 0 : Optional.ofNullable(userInfo.getCorrectTimes()).orElse(0);

			if (qScore != null && qScore > 0) {
				int nextCorrect = baseCorrect + 1;
				userBook.setCorrectTimes(nextCorrect);
				result.setCorrectTimes(nextCorrect);
				if (threshold > 0 && nextCorrect >= threshold) {
					userBook.setWrongTimes(0);
					result.setWrongTimes(0);
				}
			}
			else {
				int nextWrong = baseWrong + 1;
				userBook.setWrongTimes(nextWrong);
				userBook.setCorrectTimes(0);
				result.setWrongTimes(nextWrong);
				result.setCorrectTimes(0);
			}

			result.setQscore(qScore);

			if (request.getAnswerId() != null) {
				Answer answer = answerService.getOne(Wrappers.<Answer>lambdaQuery()
						.select(Answer::getId, Answer::getRepoId, Answer::getTempAnswer, Answer::getExamInfo)
						.eq(Answer::getId, request.getAnswerId())
						.eq(Answer::getCreateBy, SecurityContextUtils.getUserId()));
				if (answer == null || !Objects.equals(answer.getRepoId(), template.getRepoId())) {
					throw new AccessDeniedException("无权修改该答卷的练习记录");
				}
				LinkedHashMap tempAnswer = Optional.ofNullable(answer.getTempAnswer()).orElse(new LinkedHashMap());
				tempAnswer.putAll(request.getAnswer());
				answer.setTempAnswer(tempAnswer);
				AnswerExamInfo examInfo = Optional.ofNullable(answer.getExamInfo()).orElse(new AnswerExamInfo());
				LinkedHashMap<String, Double> questionScore = Optional.ofNullable(examInfo.getQuestionScore())
						.orElse(new LinkedHashMap<>());
				examInfo.setQuestionScore(questionScore);
				questionScore.put(request.getTemplateId(), qScore);
				answer.setExamInfo(examInfo);
				answerService.updateById(answer);
			}
		}
		else if (noteProvided && existingUserBook == null) {
			Template template = templateService.getReadableTemplate(request.getTemplateId());
			userBook.setRepoId(template.getRepoId());
			userBook.setName(template.getName());
			userBook.setType(BOOK_TYPE_WRONG);
		}
		if (userBook.getId() != null) {
			userBookService.updateById(userBook);
		}
		else {
			userBookService.save(userBook);
		}

		return result;

	}

	private UserBook selectUserBookForUpdate(List<UserBook> userBooks, UserBookRequest request) {
		if (CollectionUtils.isEmpty(userBooks)) {
			return null;
		}
		if (request.getAnswer() != null) {
			return userBooks.stream().filter(x -> Objects.equals(x.getType(), BOOK_TYPE_WRONG)).findFirst()
					.orElse(null);
		}
		if (request.getNote() != null) {
			return userBooks.stream().filter(x -> StringUtils.hasText(x.getNote())).findFirst()
					.orElseGet(() -> userBooks.stream().filter(x -> Objects.equals(x.getType(), BOOK_TYPE_WRONG))
							.findFirst().orElse(userBooks.get(0)));
		}
		return null;
	}

	private void clearUserBookNote(UserBook userBook) {
		if (userBook == null) {
			return;
		}
		if (!Objects.equals(userBook.getType(), UserBookServiceImpl.BOOK_TYPE_FAVORITE)
				&& userBook.getWrongTimes() == null && userBook.getCorrectTimes() == null) {
			userBookService.remove(Wrappers.<UserBook>lambdaQuery().eq(UserBook::getId, userBook.getId())
					.eq(UserBook::getCreateBy, SecurityContextUtils.getUserId()));
			return;
		}
		userBookService.update(Wrappers.<UserBook>lambdaUpdate().eq(UserBook::getId, userBook.getId())
				.eq(UserBook::getCreateBy, SecurityContextUtils.getUserId()).set(UserBook::getNote, null));
	}

	@Override
	public void deleteUserBook(UserBookRequest request) {
		if (request.getId() != null) {
			userBookService.remove(Wrappers.<UserBook>lambdaQuery().eq(UserBook::getId, request.getId())
					.eq(UserBook::getCreateBy, SecurityContextUtils.getUserId()));
		}
		if (CollectionUtils.isNotEmpty(request.getIds())) {
			userBookService.remove(Wrappers.<UserBook>lambdaQuery().in(UserBook::getId, request.getIds())
					.eq(UserBook::getCreateBy, SecurityContextUtils.getUserId()));
		}
		if (request.getTemplateId() != null) {
			userBookService
					.remove(Wrappers.<UserBook>lambdaUpdate().eq(UserBook::getTemplateId, request.getTemplateId())
							.eq(UserBook::getCreateBy, SecurityContextUtils.getUserId()));
		}
	}

	private void assertOwnedUserBook(String userBookId) {
		if (userBookService.count(Wrappers.<UserBook>lambdaQuery().eq(UserBook::getId, userBookId)
				.eq(UserBook::getCreateBy, SecurityContextUtils.getUserId())) == 0) {
			throw new AccessDeniedException("无权修改该笔记");
		}
	}

	@Override
	public List<RepoView> selectRepo(SelectRepoRequest request) {
		List<RepoView> result = repoViewMapper
				.toView(list(Wrappers.<Repo>lambdaQuery().eq(Repo::getMode, request.getMode()).and(x -> x
						.eq(Repo::getCreateBy, SecurityContextUtils.getUserId()).or(y -> y.eq(Repo::getShared, 1)))));
		result.forEach(repoView -> {
			repoView.setTotal(
					templateService.count(Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, repoView.getId())));

			repoView.setTemplateTags(this.getBaseMapper().selectRepoTemplateTags(repoView.getId()));

			repoView.setRepoQuestionTypes(this.getBaseMapper().selectRepoQuestionTypes(repoView.getId()));
		});
		return result;
	}

	@Override
	@SneakyThrows
	public void exportRepoQuestions(RepoRequest request) {

		byte[] content = exportRepoQuestionsBytes(request);
		Repo repo = getById(request.getId());
		String fileName = (repo != null && repo.getName() != null ? repo.getName() : "题库") + ".xlsx";
		HttpServletResponse response = ContextHelper.getCurrentHttpResponse();
		response.setContentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
		response.setHeader("Content-Disposition",
				"attachment; filename=" + java.net.URLEncoder.encode(fileName, "UTF-8"));
		response.getOutputStream().write(content);
	}

	/** 导出题库的全部题目为 xlsx 字节（只拼内容，不碰 HTTP 响应）；返回 xlsx 字节。 */
	byte[] exportRepoQuestionsBytes(RepoRequest request) {
		assertReadableRepo(request.getId());

		List<Template> questions = templateService.list(Wrappers.<Template>lambdaQuery()
				.eq(Template::getRepoId, request.getId())
				.in(Template::getQuestionType, RepoQuestionExcelExporter.EXPORTABLE_TYPES)
				.orderByAsc(Template::getQuestionType, Template::getCreateAt));
		if (CollectionUtils.isEmpty(questions)) {

			throw new ValidationException("题库里没有可导出的题目");
		}
		return RepoQuestionExcelExporter.export(questions);
	}

	private void assertTemplatesBelongToRepo(String repoId, Collection<String> templateIds) {
		List<String> normalizedIds = normalizeTemplateIds(templateIds);
		if (normalizedIds.isEmpty()) {
			return;
		}
		long matchedCount = templateService.count(
				Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, repoId).in(Template::getId, normalizedIds));
		if (matchedCount != normalizedIds.size()) {
			throw new AccessDeniedException("模板不存在或不属于当前题库");
		}
	}

	private List<String> normalizeTemplateIds(Collection<String> templateIds) {
		if (CollectionUtils.isEmpty(templateIds)) {
			return Collections.emptyList();
		}
		if (templateIds.stream().anyMatch(id -> !StringUtils.hasText(id))) {
			throw new AccessDeniedException("模板不存在或不属于当前题库");
		}
		return templateIds.stream().distinct().collect(Collectors.toList());
	}

	private void assertManageRepo(String repoId) {
		Repo repo = getRepoOrThrow(repoId);

		if (SecurityContextUtils.isAdmin()) {
			return;
		}
		String userId = SecurityContextUtils.getUserId();
		User current = userMapper.selectById(userId);
		if (current != null && "student".equals(current.getUserType())) {
			throw new AccessDeniedException("学员没有题库管理权限");
		}
		if (Objects.equals(repo.getCreateBy(), userId)) {
			return;
		}

		java.util.Set<String> deptScope = userDeptScopeService.resolveDeptScope(userId);
		boolean canEdit = repoPartnerMapper
				.selectList(Wrappers.<RepoPartner>lambdaQuery().eq(RepoPartner::getRepoId, repoId).and(w -> {
					w.eq(RepoPartner::getUserId, userId);
					if (!deptScope.isEmpty()) {
						w.or().isNotNull(RepoPartner::getDeptId).in(RepoPartner::getDeptId, deptScope);
					}
				}))
				.stream().anyMatch(partner -> (partner.getAccessLevel() == null ? 2 : partner.getAccessLevel()) >= 2);
		if (!canEdit) {
			throw new AccessDeniedException("无权限管理该题库");
		}
	}

	private void assertReadableRepo(String repoId) {
		Repo repo = getRepoOrThrow(repoId);
		String userId = SecurityContextUtils.getUserId();

		User current = userMapper.selectById(userId);
		if (current != null && "student".equals(current.getUserType())) {
			if (classResourceService.canStudentReadRepo(repoId)) {
				return;
			}
			throw new AccessDeniedException("无权限访问该题库");
		}



		if (SecurityContextUtils.isAdmin() || Objects.equals(repo.getCreateBy(), userId)
				|| Boolean.TRUE.equals(repo.getShared())) {
			return;
		}


		if (classResourceService.canStudentReadRepo(repoId)) {
			return;
		}

		Set<String> deptScope = userDeptScopeService.resolveDeptScope(userId);
		long authorized = repoPartnerMapper.selectCount(Wrappers.<RepoPartner>lambdaQuery()
				.eq(RepoPartner::getRepoId, repoId).and(w -> {
					w.eq(RepoPartner::getUserId, userId);
					if (!deptScope.isEmpty()) {
						w.or(q -> q.isNotNull(RepoPartner::getDeptId).in(RepoPartner::getDeptId, deptScope));
					}
				}));
		if (authorized > 0) {
			return;
		}
		throw new AccessDeniedException("无权限访问该题库");
	}

	private Repo getRepoOrThrow(String repoId) {
		Repo repo = getById(repoId);
		if (repo == null) {
			throw new AccessDeniedException("无权限访问该题库");
		}
		return repo;
	}

}
