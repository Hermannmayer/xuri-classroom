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

	private void applyRepoOrder(com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<Repo> wrapper,
			RepoQuery query) {
		RepoQueryHelper.applyRepoOrder(wrapper, query);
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

	private void fillCreatorNames(List<RepoView> views) {
		RepoQueryHelper.fillCreatorNames(views, userMapper);
	}

	private void applyRepoVisibility(
			com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<Repo> wrapper, String currentUserId,
			boolean memberOnly) {
		RepoQueryHelper.applyRepoVisibility(wrapper, currentUserId, memberOnly, userMapper, classResourceService);
	}

	@Override
	public List<RepoCategoryView> listRepoCategories() {
		String currentUserId = SecurityContextUtils.getUserId();
		com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<Repo> repoWrapper = Wrappers
				.<Repo>lambdaQuery().select(Repo::getId, Repo::getCategory);
		applyRepoVisibility(repoWrapper, currentUserId, false);
		return RepoQueryHelper.listRepoCategories(currentUserId, list(repoWrapper), repoCategoryMapper,
				this::normalizeCategoryPath, CATEGORY_PATH_SEPARATOR, UNCATEGORIZED_NAME);
	}

	@Override
	public void createRepoCategory(RepoCategoryRequest request) {
		RepoQueryHelper.createRepoCategory(request, repoCategoryMapper, this::normalizeCategoryPath,
				CATEGORY_PATH_SEPARATOR);
	}

	@Override
	public void renameRepoCategory(RepoCategoryRequest request) {
		RepoQueryHelper.renameRepoCategory(request, repoCategoryMapper, getBaseMapper(), this::normalizeCategoryPath,
				CATEGORY_PATH_SEPARATOR, MAX_CATEGORY_NAME_LENGTH, MAX_CATEGORY_PATH_LENGTH, MAX_REPO_CATEGORY_LENGTH,
				(oldPath, newPath, name) -> mutateCategorySubtreeScoped(oldPath, newPath, name, null, false));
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
		return RepoImportParseHelper.parseWordToTemplate(file, repoId, fileService, templateService);
	}

	private void resolveImageTokens(SurveySchema node, Map<String, String> urls) {
		RepoImportParseHelper.resolveImageTokens(node, urls);
	}

	private int maxSerialNo(String repoId) {
		return RepoImportParseHelper.maxSerialNo(repoId, templateService);
	}

	private List<TemplateRequest> parseTextToTemplate(String text, String repoId) {
		return RepoImportParseHelper.parseTextToTemplate(text, repoId, templateService);
	}

	private List<TemplateRequest> parseExcelToTemplate(MultipartFile file) {
		return RepoImportParseHelper.parseExcelToTemplate(file, fileService);
	}

	@Override
	public PaginationResponse<UserBookView> listUserBook(UserBookQuery query) {
		return RepoUserBookHelper.listUserBook(query, userBookService, userBookViewMapper, templateService,
				projectMapper);
	}

	private SurveySchema findQuestionInSurvey(SurveySchema root, String questionId) {
		return RepoUserBookHelper.findQuestionInSurvey(root, questionId);
	}

	private SurveySchema findProjectSurveyQuietly(String projectId) {
		return RepoUserBookHelper.findProjectSurveyQuietly(projectId, projectMapper);
	}

	private SurveySchema resolveBookQuestionSchema(UserBook userBook) {
		return RepoUserBookHelper.resolveBookQuestionSchema(userBook, templateService, projectMapper);
	}

	private void fillAvailability(List<UserBookView> views, List<UserBook> records) {
		RepoUserBookHelper.fillAvailability(views, records, templateService, projectMapper);
	}

	@Override
	public SurveySchema getUserBookQuestion(String id, Boolean withAnswer) {
		return RepoUserBookHelper.getUserBookQuestion(id, withAnswer, userBookService, templateService, projectMapper);
	}

	@Override
	public void createUserBook(UserBookRequest request) {
		RepoUserBookHelper.createUserBook(request, userBookService, userBookViewMapper, projectService, templateService,
				answerService);
	}

	@Override
	public List<String> listFavoriteTemplateIds() {
		return RepoUserBookHelper.listFavoriteTemplateIds(userBookService);
	}

	@Override
	public boolean toggleFavorite(UserBookRequest request) {
		return RepoUserBookHelper.toggleFavorite(request, userBookService, projectService, templateService,
				answerService);
	}

	private void assertFavoriteAllowed(String projectId) {
		RepoUserBookHelper.assertFavoriteAllowed(projectId, projectService);
	}

	private void fillFavoriteMeta(UserBook userBook, UserBookRequest request) {
		RepoUserBookHelper.fillFavoriteMeta(userBook, request, templateService, answerService, projectService);
	}

	@Override
	public UserBookView updateUserBook(UserBookRequest request) {
		return RepoUserBookHelper.updateUserBook(request, userBookService, userBookViewMapper, templateService,
				answerService, this::assertOwnedUserBook, this::selectUserBookForUpdate, this::clearUserBookNote);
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

	byte[] exportRepoQuestionsBytes(RepoRequest request) {
		return RepoAccessSupport.exportRepoQuestionsBytes(request, templateService, this::assertReadableRepo);
	}

	private void assertTemplatesBelongToRepo(String repoId, Collection<String> templateIds) {
		RepoAccessSupport.assertTemplatesBelongToRepo(repoId, templateIds, templateService);
	}

	private List<String> normalizeTemplateIds(Collection<String> templateIds) {
		return RepoAccessSupport.normalizeTemplateIds(templateIds);
	}

	private void assertManageRepo(String repoId) {
		RepoAccessSupport.assertManageRepo(repoId, this::getRepoOrThrow, userMapper, userDeptScopeService,
				repoPartnerMapper);
	}

	private void assertReadableRepo(String repoId) {
		RepoAccessSupport.assertReadableRepo(repoId, this::getRepoOrThrow, userMapper, classResourceService,
				userDeptScopeService, repoPartnerMapper);
	}

	private Repo getRepoOrThrow(String repoId) {
		Repo repo = getById(repoId);
		if (repo == null) {
			throw new AccessDeniedException("无权限访问该题库");
		}
		return repo;
	}

}
