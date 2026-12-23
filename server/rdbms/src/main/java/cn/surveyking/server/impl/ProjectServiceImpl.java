package cn.surveyking.server.impl;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.CacheConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.constant.ProjectPartnerTypeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.ClassUtils;
import cn.surveyking.server.core.uitls.ContextHelper;
import cn.surveyking.server.core.uitls.NanoIdUtils;
import cn.surveyking.server.core.uitls.RichTextSanitizer;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.domain.mapper.ProjectViewMapper;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.ProjectPartner;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.ProjectPartnerMapper;
import cn.surveyking.server.service.BaseService;
import cn.surveyking.server.service.FileRefService;
import cn.surveyking.server.service.ProjectPartnerService;
import cn.surveyking.server.service.ProjectService;
import cn.surveyking.server.service.UserDeptScopeService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import tools.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.SneakyThrows;
import cn.surveyking.server.core.extension.event.BizAssetLifecycleEvent;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.expression.spel.standard.SpelExpressionParser;
import org.springframework.stereotype.Service;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.cache.CacheManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import java.time.Duration;

import jakarta.validation.ValidationException;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

import static com.baomidou.mybatisplus.core.toolkit.StringUtils.isNotBlank;
import static org.apache.commons.lang3.StringUtils.isBlank;





@Service
@Transactional
@RequiredArgsConstructor
@lombok.extern.slf4j.Slf4j
public class ProjectServiceImpl extends BaseService<ProjectMapper, Project> implements ProjectService {


	private static final String UNCATEGORIZED_NAME = "未分类";

	private final AnswerMapper answerMapper;

	private final ProjectViewMapper projectViewMapper;

	private final ProjectPartnerService projectPartnerService;

	private final FileRefService fileRefService;

	private final ObjectMapper objectMapper;

	private final ApplicationEventPublisher eventPublisher;

	private final CacheManager cacheManager;

	private final Cache<String, Object> projectLocks = Caffeine.newBuilder().maximumSize(20_000L)
			.expireAfterAccess(Duration.ofHours(4)).build();

	private SpelExpressionParser spelParser = new SpelExpressionParser();

	private volatile List<String> projectSettingUpdateKeys;

	@Override
	public PaginationResponse<ProjectView> listProject(ProjectQuery query) {

		String category = isBlank(query.getCategory()) ? null : query.getCategory().trim();
		boolean uncategorized = ProjectQuery.UNCATEGORIZED.equals(category);


		boolean categoryActive = category != null;

		boolean flat = Boolean.TRUE.equals(query.getFlat());
		boolean rootLevel = isBlank(query.getParentId()) && !categoryActive && !flat;



		List<String> grantedProjectIds = SecurityContextUtils.isAdmin() ? java.util.Collections.emptyList()
				: projectPartnerService.getProjectPerms();
		boolean canManageProject = SecurityContextUtils.isAdmin()
				|| SecurityContextUtils.hasAuthority("project:create")
				|| SecurityContextUtils.hasAuthority("project:update")
				|| SecurityContextUtils.hasAuthority("project:delete");
		Page<Project> page = pageByQuery(query, Wrappers.<Project>lambdaQuery()
				.eq(!canManageProject, Project::getStatus, 1)
				.like(isNotBlank(query.getName()), Project::getName, query.getName())
				.eq(isNotBlank(query.getParentId()), Project::getParentId, query.getParentId())

				.and(rootLevel,
						c -> c.isNull(Project::getParentId).or().eq(Project::getParentId, "0"))
				.eq(query.getMode() != null, Project::getMode, query.getMode())





				.and(!SecurityContextUtils.isAdmin(), w -> w
						.eq(Project::getCreateBy, SecurityContextUtils.getUserId())
						.or()
						.exists("SELECT 1 FROM t_project_partner t WHERE t.project_id = t_project.id"
								+ " AND (t.user_id = {0} OR (t.group_id IS NOT NULL AND t.group_id IN ("
								+ UserDeptScopeService.DEPT_SCOPE_SQL + ")))"
								+ " AND t.type IN (1, 2, 3)",
								SecurityContextUtils.getUserId())


						.or()
						.exists("SELECT 1 FROM t_class_resource cr WHERE cr.resource_id = t_project.id"
								+ " AND cr.resource_type = 'project' AND cr.is_deleted = 0"
								+ " AND cr.class_id IN (" + UserDeptScopeService.DEPT_SCOPE_SQL + ")",
								SecurityContextUtils.getUserId())

						.or(!grantedProjectIds.isEmpty())
						.in(!grantedProjectIds.isEmpty(), Project::getId, grantedProjectIds))

				.and(uncategorized, c -> c.isNull(Project::getCategory).or().eq(Project::getCategory, ""))
				.eq(category != null && !uncategorized, Project::getCategory, category)

				.ne(categoryActive, Project::getMode, ProjectModeEnum.folder)

				.last("ORDER BY CASE WHEN mode = 'folder' THEN 0 ELSE 1 END ASC, create_at DESC"));
		PaginationResponse<ProjectView> result = new PaginationResponse<>(page.getTotal(),
				projectViewMapper.toView(page.getRecords()));
		fillPendingCount(result.getList());
		result.getList().forEach(view -> {
			if (ProjectModeEnum.folder.equals(view.getMode())) {
				view.setTotal(count(Wrappers.<Project>lambdaQuery().eq(Project::getParentId, view.getId())));
			}
			else {
				view.setTotal(answerMapper.selectCount(Wrappers.<Answer>lambdaQuery().eq(Answer::getTempSave, 1)
						.eq(Answer::getProjectId, view.getId())));
			}
		});
		return result;
	}

	/** 批量回填「待批改答卷数」 */
	private void fillPendingCount(java.util.List<ProjectView> views) {
		if (views == null || views.isEmpty()) {
			return;
		}
		views.forEach(view -> view.setPendingCount(0));
		java.util.List<String> projectIds = views.stream()
				.filter(view -> view.getId() != null && !ProjectModeEnum.folder.equals(view.getMode()))
				.map(ProjectView::getId).collect(java.util.stream.Collectors.toList());
		if (projectIds.isEmpty()) {
			return;
		}
		java.util.List<java.util.Map<String, Object>> rows = answerMapper.selectMaps(Wrappers.<Answer>query()
				.select("project_id AS pid", "COUNT(*) AS cnt").eq("temp_save", 1)
				.eq("grade_status", "pending").in("project_id", projectIds).groupBy("project_id"));
		java.util.Map<String, Integer> counts = new java.util.HashMap<>();
		for (java.util.Map<String, Object> row : rows) {
			Object pid = row.get("pid");
			Object cnt = row.get("cnt");
			if (pid != null && cnt instanceof Number number) {
				counts.put(String.valueOf(pid), number.intValue());
			}
		}
		for (ProjectView view : views) {
			if (view.getId() != null && !ProjectModeEnum.folder.equals(view.getMode())) {
				view.setPendingCount(counts.getOrDefault(view.getId(), 0));
			}
		}
	}

	/** 考试/问卷分类树：可见性与 #listProject(ProjectQuery) 同一口径，一次查出、内存组树 */
	@Override
	public List<ProjectTreeNode> tree(String mode) {
		ProjectModeEnum filterMode = parseMode(mode);
		String userId = SecurityContextUtils.getUserId();
		com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<Project> wrapper = Wrappers
				.<Project>lambdaQuery().select(Project::getId, Project::getName, Project::getParentId, Project::getMode,
						Project::getCreateAt);

			if (!SecurityContextUtils.isAdmin()) {

				List<String> grantedProjectIds = projectPartnerService.getProjectPerms();
				wrapper.and(w -> w.eq(Project::getCreateBy, userId)
						.or(!grantedProjectIds.isEmpty())
						.in(!grantedProjectIds.isEmpty(), Project::getId, grantedProjectIds));
			}
		List<Project> projects = list(wrapper);
		if (projects.isEmpty()) {
			return new ArrayList<>();
		}

		projects.sort(Comparator
				.comparingInt((Project project) -> ProjectModeEnum.folder.equals(project.getMode()) ? 0 : 1)
				.thenComparing(Project::getCreateAt, Comparator.nullsLast(Comparator.<Date>reverseOrder()))
				.thenComparing(Project::getName, Comparator.nullsLast(Comparator.<String>naturalOrder())));
		Map<String, Project> byId = new HashMap<>();
		Map<String, ProjectTreeNode> nodes = new LinkedHashMap<>();
		for (Project project : projects) {
			byId.put(project.getId(), project);
			ProjectTreeNode node = new ProjectTreeNode();
			node.setId(project.getId());
			node.setName(project.getName());
			node.setParentId(project.getParentId());
			node.setMode(project.getMode());
			nodes.put(project.getId(), node);
		}
		List<ProjectTreeNode> roots = new ArrayList<>();
		for (Project project : projects) {
			ProjectTreeNode node = nodes.get(project.getId());
			String parentId = project.getParentId();
			Project parent = isNotBlank(parentId) && !"0".equals(parentId) ? byId.get(parentId) : null;

			if (parent == null || Objects.equals(parent.getId(), project.getId())) {
				roots.add(node);
				continue;
			}
			nodes.get(parent.getId()).getChildren().add(node);
		}

		if (filterMode == null) {
			roots.forEach(node -> fillTreeNodeCount(node, null));
		}
		else {
			List<ProjectTreeNode> kept = new ArrayList<>();
			for (ProjectTreeNode node : roots) {
				int[] stats = fillTreeNodeCount(node, filterMode);
				if (!ProjectModeEnum.folder.equals(node.getMode())) {
					if (stats[0] > 0) {
						kept.add(node);
					}
				}
				else if (stats[0] > 0 || stats[1] == 0) {
					kept.add(node);
				}
			}
			roots = kept;
		}
		return roots;
	}

	@Override
	public List<ProjectCategoryView> listCategories(String mode) {
		ProjectModeEnum filterMode = parseMode(mode);
		String userId = SecurityContextUtils.getUserId();
		com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<Project> wrapper = Wrappers
				.<Project>lambdaQuery().select(Project::getId, Project::getCategory)

				.ne(Project::getMode, ProjectModeEnum.folder)
				.eq(filterMode != null, Project::getMode, filterMode);

		if (!SecurityContextUtils.isAdmin()) {

			wrapper.and(w -> w.eq(Project::getCreateBy, userId).or()
					.exists("SELECT 1 FROM t_project_partner t WHERE t.project_id = t_project.id"
							+ " AND (t.user_id = {0} OR (t.group_id IS NOT NULL AND t.group_id IN ("
							+ UserDeptScopeService.DEPT_SCOPE_SQL + ")))"
							+ " AND t.type IN (1, 2)",
							userId)

					.or()
					.exists("SELECT 1 FROM t_project child JOIN t_project_partner pt"
							+ " ON pt.project_id = child.parent_id OR pt.project_id = (SELECT p2.parent_id FROM t_project p2 WHERE p2.id = child.parent_id) WHERE child.id = t_project.id"
							+ " AND (pt.user_id = {0} OR (pt.group_id IS NOT NULL AND pt.group_id IN ("
							+ UserDeptScopeService.DEPT_SCOPE_SQL + ")))"
							+ " AND pt.type IN (1, 2, 3)",
							userId));
		}
		List<Project> projects = list(wrapper);
		Map<String, Integer> counts = new LinkedHashMap<>();
		for (Project project : projects) {
			if (project == null) {
				continue;
			}

			String name = isBlank(project.getCategory()) ? UNCATEGORIZED_NAME : project.getCategory().trim();
			counts.merge(name, 1, Integer::sum);
		}
		List<ProjectCategoryView> result = new ArrayList<>();
		counts.forEach((name, count) -> {
			ProjectCategoryView view = new ProjectCategoryView();
			view.setName(name);
			view.setCount(count);
			result.add(view);
		});
		result.sort(Comparator.comparing(ProjectCategoryView::getCount).reversed()
				.thenComparing(ProjectCategoryView::getName, Comparator.nullsLast(String::compareTo)));
		return result;
	}

	/** 分类名：trim，空白转 null（长度由前端限制 64，后端只做规范化） */
	private String normalizeCategory(String category) {
		if (category == null) {
			return null;
		}
		String trimmed = category.trim();
		return trimmed.isEmpty() ? null : trimmed;
	}

	/** 递归回填 count，返回 [匹配当前 mode 的项目数, 其他 mode 的项目数]；在裁剪前先判定归属，保留纯空文件夹 */
	private int[] fillTreeNodeCount(ProjectTreeNode node, ProjectModeEnum mode) {
		int matched = 0;
		int other = 0;
		if (!ProjectModeEnum.folder.equals(node.getMode())) {
			if (mode == null || mode.equals(node.getMode())) {
				matched = 1;
			}
			else if (node.getMode() != null) {
				other = 1;
			}
		}
		if (node.getChildren() != null) {
			List<ProjectTreeNode> keptChildren = mode == null ? null : new ArrayList<>();
			for (ProjectTreeNode child : node.getChildren()) {
				int[] childStats = fillTreeNodeCount(child, mode);
				matched += childStats[0];
				other += childStats[1];
				if (keptChildren != null) {
					if (!ProjectModeEnum.folder.equals(child.getMode())) {
						if (childStats[0] > 0) {
							keptChildren.add(child);
						}
					}
					else if (childStats[0] > 0 || childStats[1] == 0) {
						keptChildren.add(child);
					}
				}
			}
			if (keptChildren != null) {
				node.setChildren(keptChildren);
			}
		}
		node.setCount(matched);
		return new int[] { matched, other };
	}

	/** 解析分类树/分类列表的 mode 过滤参数；空值或非法值都按「不过滤」处理 */
	private static ProjectModeEnum parseMode(String mode) {
		if (isBlank(mode)) {
			return null;
		}
		try {
			return ProjectModeEnum.valueOf(mode.trim().toLowerCase());
		}
		catch (IllegalArgumentException e) {
			return null;
		}
	}

	public ProjectView getProject(String id) {
		if (ExerciseProjectTemplate.EXERCISE_PROJECT_ID.equals(id)) {
			return ExerciseProjectTemplate.getExerciseTemplate();
		}
		if (isBlank(id)) {
			return null;
		}
		Project entity = null;
		org.springframework.cache.Cache cache = cacheManager == null ? null
				: cacheManager.getCache(CacheConsts.projectCache);
		if (cache != null) {
			entity = cache.get(id, Project.class);
		}
		if (entity == null) {
			entity = getById(id);
			if (entity != null && cache != null) {
				cache.put(id, entity);
			}
		}
		if (entity == null) {
			return null;
		}
		ProjectView view = projectViewMapper.toView(entity);
		if (view != null && view.getSurvey() != null) {
			view.setSurvey(view.getSurvey().deepCopy());
		}
		return view;
	}

	/** 考前预热热试卷缓存并返回耗时信息。 */
	@Override
	public Map<String, Object> warmupProject(String id) {
		assertCanEditProject(id);
		long startNs = System.nanoTime();
		evictProjectCache(id);
		ProjectView loaded = getProject(id);
		if (loaded == null) {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound);
		}
		long elapsedMs = Math.max(0L, (System.nanoTime() - startNs) / 1_000_000L);
		Map<String, Object> result = new java.util.LinkedHashMap<>();
		result.put("projectId", id);
		result.put("cached", true);
		result.put("elapsedMs", elapsedMs);
		return result;
	}

	private void evictProjectCache(String id) {
		if (isBlank(id) || cacheManager == null) {
			return;
		}
		org.springframework.cache.Cache cache = cacheManager.getCache(CacheConsts.projectCache);
		if (cache != null) {
			cache.evict(id);
		}
	}

	@Override
	public ProjectView addProject(ProjectRequest request) {
		RichTextSanitizer.sanitizeSchema(request.getSurvey());
		Project project = projectViewMapper.fromRequest(request);

		project.setCategory(normalizeCategory(project.getCategory()));




		project.setSetting(completeSetting(project.getSetting()));


		if (request.getStatus() == null && project.getSetting().getStatus() != null) {
			project.setStatus(project.getSetting().getStatus());
		}
		String projectId = generateProjectId();
		project.setId(projectId);
		if (project.getSurvey() != null) {
			project.getSurvey().setId(projectId);
		}
		if (ProjectModeEnum.folder.equals(request.getMode())) {
			project.setPriority(
					count(Wrappers.<Project>lambdaQuery().eq(Project::getMode, ProjectModeEnum.folder)) + 1);
		}
		else {
			project.setPriority(
					count(Wrappers.<Project>lambdaQuery().ne(Project::getMode, ProjectModeEnum.folder)) + 1000);
		}
		save(project);
		syncOwnerRefs(project.getId(), project.getSurvey());

		ProjectPartnerRequest partnerRequest = new ProjectPartnerRequest();
		partnerRequest.setType(ProjectPartnerTypeEnum.OWNER.getType());
		partnerRequest.setProjectId(project.getId());
		partnerRequest.setUserIds(Collections.singletonList(SecurityContextUtils.getUserId()));
		projectPartnerService.addProjectPartner(partnerRequest);
		return projectViewMapper.toView(project);
	}

	@Override
	public ProjectView copyProject(ProjectCopyRequest request) {
		if (request == null || isBlank(request.getSourceId())) {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound);
		}
		Project source = getById(request.getSourceId().trim());
		if (source == null || ProjectModeEnum.folder.equals(source.getMode())) {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound);
		}
		int level = projectPartnerService.accessLevel(source.getId());
		if (level < 1) {
			throw new org.springframework.security.access.AccessDeniedException("没有查看该项目的权限");
		}

		String rawName = request.getName() == null ? "" : request.getName().trim();
		String finalName = rawName.isEmpty()
				? ((source.getName() == null ? "未命名" : source.getName().trim()) + "（副本）")
				: rawName;
		String category = request.getCategory() != null
				? normalizeCategory(request.getCategory())
				: source.getCategory();
		String parentId;
		if (request.getParentId() != null) {
			String pid = request.getParentId().trim();
			parentId = pid.isEmpty() || "0".equals(pid) ? "0" : pid;
		}
		else {
			parentId = source.getParentId();
		}

		String projectId = generateProjectId();
		SurveySchema surveyCopy = null;
		if (source.getSurvey() != null) {
			surveyCopy = objectMapper.readValue(objectMapper.writeValueAsString(source.getSurvey()),
					SurveySchema.class);
			surveyCopy.setId(projectId);
			surveyCopy.setTitle(finalName);
			RichTextSanitizer.sanitizeSchema(surveyCopy);
		}

		boolean shouldCopySetting = !Boolean.FALSE.equals(request.getCopySetting());
		ProjectSetting settingCopy;
		if (shouldCopySetting && source.getSetting() != null) {
			settingCopy = completeSetting(objectMapper
					.readValue(objectMapper.writeValueAsString(source.getSetting()), ProjectSetting.class));
			if (settingCopy.getAnswerSetting() != null
					&& settingCopy.getAnswerSetting().getEndTime() != null
					&& settingCopy.getAnswerSetting().getEndTime() < System.currentTimeMillis()) {
				settingCopy.getAnswerSetting().setEndTime(null);
			}
		}
		else {
			settingCopy = completeSetting(null);
		}
		// 复制出的新试卷一律默认为未发布草稿，防止未修改完就暴露给学员
		settingCopy.setStatus(0);
		settingCopy.setMode(source.getMode());

		Project copy = new Project();
		copy.setId(projectId);
		copy.setName(finalName);
		copy.setCategory(category);
		copy.setParentId(parentId);
		copy.setMode(source.getMode());
		copy.setSurvey(surveyCopy);
		copy.setSetting(settingCopy);
		copy.setStatus(0);
		copy.setPriority(
				count(Wrappers.<Project>lambdaQuery().ne(Project::getMode, ProjectModeEnum.folder)) + 1000);
		save(copy);
		syncOwnerRefs(copy.getId(), copy.getSurvey());

		ProjectPartnerRequest ownerReq = new ProjectPartnerRequest();
		ownerReq.setType(ProjectPartnerTypeEnum.OWNER.getType());
		ownerReq.setProjectId(copy.getId());
		ownerReq.setUserIds(Collections.singletonList(SecurityContextUtils.getUserId()));
		projectPartnerService.addProjectPartner(ownerReq);

		if (Boolean.TRUE.equals(request.getCopyPartners())) {
			copyRespondentPartners(source.getId(), copy.getId());
		}
		evictProjectPermissionCache();
		return projectViewMapper.toView(copy);
	}

	private void copyRespondentPartners(String sourceProjectId, String targetProjectId) {
		ProjectPartnerMapper partnerMapper;
		try {
			partnerMapper = ContextHelper.getBean(ProjectPartnerMapper.class);
		}
		catch (Exception ex) {
			return;
		}
		if (partnerMapper == null) {
			return;
		}
		List<ProjectPartner> partners = partnerMapper.selectList(Wrappers.<ProjectPartner>lambdaQuery()
				.eq(ProjectPartner::getProjectId, sourceProjectId)
				.eq(ProjectPartner::getType, ProjectPartnerTypeEnum.RESPONDENT_SYS_USER.getType()));
		if (partners == null || partners.isEmpty()) {
			return;
		}
		List<String> userIds = new ArrayList<>();
		for (ProjectPartner p : partners) {
			if (isNotBlank(p.getGroupId())) {
				ProjectPartnerRequest req = new ProjectPartnerRequest();
				req.setProjectId(targetProjectId);
				req.setType(ProjectPartnerTypeEnum.RESPONDENT_SYS_USER.getType());
				req.setGroupId(p.getGroupId());
				projectPartnerService.addProjectPartner(req);
			}
			else if (isNotBlank(p.getUserId())) {
				userIds.add(p.getUserId());
			}
		}
		if (!userIds.isEmpty()) {
			ProjectPartnerRequest req = new ProjectPartnerRequest();
			req.setProjectId(targetProjectId);
			req.setType(ProjectPartnerTypeEnum.RESPONDENT_SYS_USER.getType());
			req.setUserIds(userIds);
			projectPartnerService.addProjectPartner(req);
		}
	}

	/** 把 ProjectSetting 补齐成完整结构：缺整份就给默认值，缺某一层子结构就补该层 */
	private ProjectSetting completeSetting(ProjectSetting setting) {
		ProjectSetting target = setting == null ? new ProjectSetting() : setting;
		if (target.getStatus() == null) {
			target.setStatus(0);
		}
		if (target.getAnswerSetting() == null) {
			target.setAnswerSetting(new ProjectSetting.AnswerSetting());
		}
		if (target.getAnswerSetting().getProgressBar() == null) {
			target.getAnswerSetting().setProgressBar(true);
		}
		if (target.getAnswerSetting().getAutoSave() == null) {
			target.getAnswerSetting().setAutoSave(true);
		}
		if (target.getSubmittedSetting() == null) {
			target.setSubmittedSetting(new ProjectSetting.SubmittedSetting());
		}
		if (target.getExamSetting() == null) {
			target.setExamSetting(new ProjectSetting.ExamSetting());
		}
		return target;
	}

	private String generateProjectId() {
		String projectId = NanoIdUtils.randomNanoId(6);

		if (Character.isDigit(projectId.charAt(0))) {
			return generateProjectId();
		}
		if (getById(projectId) != null) {
			return generateProjectId();
		}
		return projectId;
	}

	/** 单独更新发布状态（开启/关闭收集） */
	@Override
	public void updateProjectStatus(ProjectStatusRequest request) {
		assertCanEditProject(request == null ? null : request.getId());
		if (request == null || isBlank(request.getId())) {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound);
		}

		Integer status = request.getStatus() != null && request.getStatus() == 1 ? 1 : 0;
		synchronized (projectLocks.get(request.getId(), k -> new Object())) {
			Project project = new Project();
			project.setId(request.getId());
			project.setStatus(status);
			Project existing = getById(request.getId());
			if (existing == null) {
				throw new ErrorCodeException(ErrorCode.ProjectNotFound);
			}
			ProjectSetting setting = completeSetting(existing.getSetting());
			setting.setStatus(status);


			project.setSetting(setting);
			updateById(project);
			evictProjectCache(request.getId());
		}
	}

	@Override
	@SneakyThrows
	public void updateProject(ProjectRequest request) {
		assertCanEditProject(request == null ? null : request.getId());
		RichTextSanitizer.sanitizeSchema(request.getSurvey());



		boolean clearCategory = request.getCategory() != null && isBlank(request.getCategory());
		request.setCategory(normalizeCategory(request.getCategory()));
		synchronized (projectLocks.get(request.getId(), k -> new Object())) {
			Project project = projectViewMapper.fromRequest(request);
			if (request.getSettingKey() != null) {
				validateSettingKey(request.getSettingKey());

				Project existing = getById(request.getId());


				ProjectSetting setting = completeSetting(existing == null ? null : existing.getSetting());
				spelParser.parseExpression(request.getSettingKey()).setValue(setting, request.getSettingValue());
				project.setSetting(setting);

				if ("status".equals(request.getSettingKey())) {
					project.setStatus(setting.getStatus());
				}
			}
			else if (project.getSetting() != null) {
				keepAnswerPassword(project.getSetting(), request.getId());
				if (project.getSetting().getStatus() != null) {
					project.setStatus(project.getSetting().getStatus());
				}
			}
			updateById(project);
			if (request.getName() != null && !request.getName().isBlank()) {
				eventPublisher.publishEvent(BizAssetLifecycleEvent.renameBizFolder("project", request.getId(), request.getName()));
			}
			if (request.getSurvey() != null) {
				syncOwnerRefs(request.getId(), request.getSurvey());
			}
			if (clearCategory) {
				getBaseMapper().update(null, Wrappers.<Project>lambdaUpdate().eq(Project::getId, request.getId())
						.set(Project::getCategory, null));
			}
			if (request.getParentId() != null) {
				evictProjectPermissionCache();
			}
		}
	}

	private void evictProjectPermissionCache() {
		org.springframework.cache.Cache cache = cacheManager == null ? null
				: cacheManager.getCache(CacheConsts.projectPermissionCacheName);
		if (cache == null) {
			return;
		}
		if (TransactionSynchronizationManager.isActualTransactionActive()
				&& TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					cache.clear();
				}
			});
		}
		else {
			cache.clear();
		}
	}

	/**
	 * 整体回写设置时保护访问密码：空密码默认沿用库内旧值，仅 clearPassword=true 才清空。
	 * @param setting 请求携带的设置，会被就地修正
	 * @param projectId 项目ID
	 */
	private void keepAnswerPassword(ProjectSetting setting, String projectId) {
		ProjectSetting.AnswerSetting answer = setting.getAnswerSetting();
		if (answer == null) {
			return;
		}
		boolean clear = Boolean.TRUE.equals(answer.getClearPassword());
		answer.setClearPassword(null);
		if (clear) {
			answer.setPassword(null);
			return;
		}
		if (answer.getPassword() != null && !answer.getPassword().isEmpty()) {
			return;
		}
		Project existing = getById(projectId);
		if (existing != null && existing.getSetting() != null && existing.getSetting().getAnswerSetting() != null) {
			answer.setPassword(existing.getSetting().getAnswerSetting().getPassword());
		}
	}

	/** spel漏洞修复，只允许更新指定参数 */
	private void validateSettingKey(String expressionString) {
		List<String> keys = projectSettingUpdateKeys;
		if (keys == null) {
			keys = java.util.Collections.unmodifiableList(
					ClassUtils.flatClassFields(ProjectSetting.class, new ArrayList<>(), 2));
			projectSettingUpdateKeys = keys;
		}
		if (isBlank(expressionString) || !keys.contains(expressionString)) {
			throw new ValidationException("非法的更新参数");
		}
	}

	@Override
	public void deleteProject(ProjectRequest request) {
		assertCanEditProject(request == null ? null : request.getId());
		eventPublisher.publishEvent(BizAssetLifecycleEvent.deleteByOwner("project", request.getId()));
		removeById(request.getId());
		// 彻底删除考试：它的业务归档目录进目录回收站，30 天内可还原
		eventPublisher.publishEvent(BizAssetLifecycleEvent.trashBizFolder("project", request.getId()));
	}

	private void syncOwnerRefs(String projectId, SurveySchema survey) {
		if (projectId == null || survey == null) {
			return;
		}
		try {
			eventPublisher.publishEvent(BizAssetLifecycleEvent.syncOwnerRefs("project", projectId, objectMapper.writeValueAsString(survey), survey));
		}
		catch (Exception e) {
			log.warn("同步项目文件引用失败 projectId={}", projectId, e);

		}
	}

	/** 项目写操作闸门：管理员/所有者或 access_level>=2 的协作者（含用户组授权） */
	private void assertCanEditProject(String projectId) {

		int level = projectPartnerService.accessLevel(projectId);
		if (level < 2) {
			throw new org.springframework.security.access.AccessDeniedException("没有编辑该项目的权限");
		}
	}

	@Override
	public ProjectSetting getSetting(ProjectQuery query) {

		Project project = getById(query.getId());
		if (project == null || project.getSetting() == null) {
			return new ProjectSetting();
		}
		ProjectSetting setting = project.getSetting();
		if (setting == null) {
			return new ProjectSetting();
		}

		if (setting.getAnswerSetting() != null) {
			setting.getAnswerSetting().setPassword(null);
		}
		return setting;
	}

	@Override
	public List<ProjectView> getDeleted(ProjectQuery query) {
		List<ProjectView> list = projectViewMapper
				.toView(getBaseMapper().selectLogicDeleted(SecurityContextUtils.getUserId()));
		list.forEach(view -> {
			if (!ProjectModeEnum.folder.equals(view.getMode())) {
				view.setTotal(answerMapper.selectCount(Wrappers.<Answer>lambdaQuery()
						.eq(Answer::getProjectId, view.getId())));
			}
		});
		return list;
	}

	@Override
	public void batchDestroyProject(ProjectRequest request) {
		List<String> ids = assertProjectIdsPermitted(request.getIds());
		getBaseMapper().batchDestroy(ids);
		ids.forEach(this::evictProjectCache);

		projectPartnerService.deleteAllProjectPartners(ids);




		Runnable purge = () -> {
			for (String id : ids) {
				eventPublisher.publishEvent(BizAssetLifecycleEvent.purgeProjectFiles(id));
			}
		};
		if (org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
			org.springframework.transaction.support.TransactionSynchronizationManager
					.registerSynchronization(new org.springframework.transaction.support.TransactionSynchronization() {
						@Override
						public void afterCommit() {
							purge.run();
						}
					});
		}
		else {
			purge.run();
		}
	}

	@Override
	public void restoreProject(ProjectRequest request) {
		List<String> ids = assertProjectIdsPermitted(request.getIds());
		getBaseMapper().restoreProject(ids);
		ids.forEach(this::evictProjectCache);
	}

	private List<String> assertProjectIdsPermitted(List<String> ids) {
		if (ids == null || ids.isEmpty()) {
			throw new ValidationException("未找到对应的问卷");
		}
		List<String> normalizedIds = ids.stream().filter(Objects::nonNull).distinct().collect(Collectors.toList());
		if (normalizedIds.isEmpty()) {
			throw new ValidationException("未找到对应的问卷");
		}
		if (SecurityContextUtils.isAdmin()) {
			return normalizedIds;
		}
		for (String id : normalizedIds) {
			if (projectPartnerService.accessLevel(id) < 2) {
				throw new org.springframework.security.access.AccessDeniedException("没有操作该问卷的权限");
			}
		}
		return normalizedIds;
	}

	private <T> T merge(T local, T remote) throws IllegalAccessException, InstantiationException {
		Class<?> clazz = local.getClass();
		Object merged = clazz.newInstance();
		for (Field field : clazz.getDeclaredFields()) {
			field.setAccessible(true);
			Object localValue = field.get(local);
			Object remoteValue = field.get(remote);
			switch (field.getType().getSimpleName()) {
			case "Integer":
			case "String":
			case "Boolean":
			case "Long":
			case "LinkedHashMap":
				field.set(merged, (remoteValue != null) ? remoteValue : localValue);
				break;
			default:
				field.set(merged, merge(localValue, remoteValue));
			}
		}
		return (T) merged;
	}

}
