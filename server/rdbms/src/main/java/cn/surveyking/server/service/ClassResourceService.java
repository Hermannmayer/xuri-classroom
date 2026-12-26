package cn.surveyking.server.service;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.extension.ClassRepoAccessExtension;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.constant.ProjectPartnerTypeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.NanoIdUtils;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.ClassResourceAssignRequest;
import cn.surveyking.server.domain.dto.ClassResourceDeleteRequest;
import cn.surveyking.server.domain.dto.ClassResourceSetting;
import cn.surveyking.server.domain.dto.ClassResourceUpdateRequest;
import cn.surveyking.server.domain.dto.ClassResourceView;
import cn.surveyking.server.domain.dto.ExerciseProjectTemplate;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.ClassResource;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.ProjectPartner;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.domain.model.UserDept;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ClassResourceMapper;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.ProjectPartnerMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.UserDeptMapper;
import cn.surveyking.server.mapper.UserMapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import tools.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import jakarta.validation.ValidationException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

















@Slf4j
@Service
@RequiredArgsConstructor
public class ClassResourceService {


	public static final String STATUS_CLOSED = "CLOSED";


	public static final String STATUS_NOT_STARTED = "NOT_STARTED";


	public static final String STATUS_OPEN = "OPEN";


	public static final String STATUS_ENDED = "ENDED";





	public static final String RESOURCE_TYPE_REPO = "repo";

	private final ClassResourceMapper classResourceMapper;

	private final DeptMapper deptMapper;

	private final ProjectMapper projectMapper;

	private final ProjectPartnerMapper projectPartnerMapper;

	private final RepoMapper repoMapper;

	private final FileMapper fileMapper;

	private final AnswerMapper answerMapper;

	private final UserMapper userMapper;



	private final UserDeptMapper userDeptMapper;


	private final ClassService classService;

	private final cn.surveyking.server.service.FileFolderService fileFolderService;

	private final ObjectMapper objectMapper;

	@org.springframework.beans.factory.annotation.Autowired(required = false)
	private List<ClassRepoAccessExtension> classRepoAccessExtensions;

	/** 班级资源面板：某个班已分配的资源（project 考试/问卷，repo 题库，file 班级资料）；资料面板允许本班学员查看，考试与题库仍要求班级管理权 */
	public List<ClassResourceView> list(String classId, String resourceType) {
		String id = trim(classId);
		Dept dept = requireClass(id);
		String type = normalizeResourceType(resourceType);
		if (ClassResource.TYPE_FILE.equals(type)) {
			assertCanReadClassFiles(id);
		}
		else {
			classService.assertManage(id);
		}
		List<ClassResource> resources = new ArrayList<>(classResourceMapper
				.selectList(Wrappers.<ClassResource>lambdaQuery().eq(ClassResource::getClassId, id)
						.eq(ClassResource::getResourceType, type).orderByAsc(ClassResource::getCreateAt)));
		if (ClassResource.TYPE_PROJECT.equals(type)) {
			mergePartnerGrantedProjects(id, resources);
		}
		if (resources.isEmpty()) {
			return Collections.emptyList();
		}
		List<String> resourceIds = resources.stream().map(ClassResource::getResourceId)
				.filter(StringUtils::hasText).distinct().collect(Collectors.toList());
		Map<String, User> assigners = loadUsers(resources.stream().map(ClassResource::getAssignedBy)
				.filter(StringUtils::hasText).distinct().collect(Collectors.toList()));
		if (RESOURCE_TYPE_REPO.equals(type)) {
			return toRepoViews(id, dept, resources, resourceIds, assigners);
		}
		if (ClassResource.TYPE_FILE.equals(type)) {
			return toFileViews(id, dept, resources, resourceIds, assigners);
		}
		return toProjectViews(id, dept, resources, resourceIds, assigners);
	}

	/** 将仅通过试卷页「授权给班级」(t_project_partner) 授权给本班的历史试卷合并到班级资源列表中 */
	private void mergePartnerGrantedProjects(String classId, List<ClassResource> resources) {
		Set<String> groupIds = new LinkedHashSet<>();
		String cursor = classId;
		for (int hop = 0; hop < 6 && StringUtils.hasText(cursor); hop++) {
			if (!groupIds.add(cursor)) {
				break;
			}
			Dept d = deptMapper.selectById(cursor);
			cursor = d == null ? null : d.getParentId();
		}
		List<ProjectPartner> partners = projectPartnerMapper.selectList(Wrappers.<ProjectPartner>lambdaQuery()
				.in(ProjectPartner::getGroupId, groupIds)
				.eq(ProjectPartner::getType, ProjectPartnerTypeEnum.RESPONDENT_SYS_USER.getType()));
		if (CollectionUtils.isEmpty(partners)) {
			return;
		}
		Set<String> existingProjectIds = resources.stream().map(ClassResource::getResourceId)
				.filter(StringUtils::hasText).collect(Collectors.toSet());
		for (ProjectPartner partner : partners) {
			String pid = partner.getProjectId();
			if (!StringUtils.hasText(pid) || existingProjectIds.contains(pid)) {
				continue;
			}
			Project proj = projectMapper.selectById(pid);
			if (proj == null || ProjectModeEnum.folder.equals(proj.getMode())) {
				continue;
			}
			ClassResource virtual = new ClassResource();
			virtual.setId("partner:" + partner.getId());
			virtual.setClassId(classId);
			virtual.setResourceType(ClassResource.TYPE_PROJECT);
			virtual.setResourceId(pid);
			virtual.setStatus(1);
			virtual.setAssignedBy(partner.getCreateBy());
			virtual.setCreateAt(partner.getCreateAt());
			resources.add(virtual);
			existingProjectIds.add(pid);
		}
	}

	/** 学员视角：我所在班级分配给我的资源（考试/题库/文件），按班级与开放时间排序；未开始与已结束的也返回，由前端显示状态 */
	public List<ClassResourceView> listForStudent(String resourceType) {
		return ClassResourceViewHelper.listForStudent(resourceType, userMapper, userDeptMapper, deptMapper,
				classResourceMapper, projectMapper, repoMapper, fileMapper, answerMapper, objectMapper,
				this::normalizeResourceType);
	}

	private List<ClassResourceView> toProjectViews(String classId, Dept dept, List<ClassResource> resources,
			List<String> resourceIds, Map<String, User> assigners) {
		return ClassResourceViewHelper.toProjectViews(classId, dept, resources, resourceIds, assigners, projectMapper,
				answerMapper, objectMapper);
	}

	private List<ClassResourceView> toRepoViews(String classId, Dept dept, List<ClassResource> resources,
			List<String> resourceIds, Map<String, User> assigners) {
		return ClassResourceViewHelper.toRepoViews(classId, dept, resources, resourceIds, assigners, repoMapper,
				answerMapper, objectMapper);
	}

	private List<ClassResourceView> toFileViews(String classId, Dept dept, List<ClassResource> resources,
			List<String> resourceIds, Map<String, User> assigners) {
		return ClassResourceViewHelper.toFileViews(classId, dept, resources, resourceIds, assigners, fileMapper,
				objectMapper);
	}

	private ClassResourceView baseView(String classId, Dept dept, ClassResource resource,
			Map<String, User> assigners) {
		return ClassResourceViewHelper.baseView(classId, dept, resource, assigners, objectMapper);
	}

	/** 给班级分配资源：按 (class_id, resource_type, resource_id) upsert */
	@Transactional(rollbackFor = Exception.class)
	public void assign(ClassResourceAssignRequest request) {
		if (request == null) {
			throw new ValidationException("缺少分配参数");
		}
		String classId = trim(request.getClassId());
		requireClass(classId);
		classService.assertManage(classId);
		String type = normalizeResourceType(request.getResourceType());
		List<String> resourceIds = normalizeResourceIds(request.getResourceIds());
		if (resourceIds.isEmpty()) {
			throw new ValidationException(emptySelectionMessage(type));
		}

		Date startAt = toDate(request.getStartAt());
		Date endAt = toDate(request.getEndAt());
		if (RESOURCE_TYPE_REPO.equals(type)) {

			Map<String, Repo> repos = loadRepos(resourceIds);
			if (repos.size() != resourceIds.size()) {
				throw new ValidationException("部分题库不存在，请刷新后重试");
			}
			for (String resourceId : resourceIds) {
				assertRepoAssignable(repos.get(resourceId), startAt, endAt);
			}
		}
		else if (ClassResource.TYPE_FILE.equals(type)) {
			if (loadFiles(resourceIds).size() != resourceIds.size()) {
				throw new IllegalArgumentException("文件不存在");
			}
			Dept classDept = requireClass(classId);
			String classFolderId = fileFolderService.ensureClassFolder(classId, classDept.getName());
			if (StringUtils.hasText(classFolderId)) {
				fileMapper.update(null, Wrappers.<File>lambdaUpdate().in(File::getId, resourceIds)
						.set(File::getFolderId, classFolderId).set(File::getOrigin, "class"));
			}
		}
		else {
			Map<String, Project> projects = loadProjects(resourceIds);
			if (projects.size() != resourceIds.size()) {
				throw new ValidationException("部分考试不存在，请刷新后重试");
			}
			for (String resourceId : resourceIds) {
				assertAssignable(projects.get(resourceId), startAt, endAt);
			}
		}
		int status = normalizeStatus(request.getStatus(), 1);
		String currentUserId = SecurityContextUtils.getUserId();
		for (String resourceId : resourceIds) {
			ClassResource exist = classResourceMapper
					.selectOne(Wrappers.<ClassResource>lambdaQuery().eq(ClassResource::getClassId, classId)
							.eq(ClassResource::getResourceType, type).eq(ClassResource::getResourceId, resourceId));
			if (exist == null) {
				ClassResource resource = new ClassResource();
				resource.setClassId(classId);
				resource.setResourceType(type);
				resource.setResourceId(resourceId);

				if (ClassResource.TYPE_PROJECT.equals(type)) {
					resource.setShareToken(NanoIdUtils.randomNanoId(24));
				}
				resource.setStatus(status);
				resource.setStartAt(startAt);
				resource.setEndAt(endAt);
				resource.setAssignedBy(currentUserId);
				resource.setSettings(writeSettings(request.getSettings()));
				classResourceMapper.insert(resource);
				continue;
			}

			updateWindow(exist.getId(), startAt, endAt, status);
			if (request.getSettings() != null) {
				classResourceMapper.update(null, Wrappers.<ClassResource>lambdaUpdate().eq(ClassResource::getId, exist.getId())
						.set(ClassResource::getSettings, writeSettings(request.getSettings())));
			}
		}
	}

	/** 修改一条分配：窗口与班级开关；status 不传表示不改；兼容 partner:<id> 历史授权虚拟行自动转正为真实分配记录 */
	@Transactional(rollbackFor = Exception.class)
	public void update(ClassResourceUpdateRequest request) {
		if (request == null || !StringUtils.hasText(request.getId())) {
			throw new ValidationException("缺少分配记录 id");
		}
		String rawId = request.getId().trim();
		ClassResource record;
		if (rawId.startsWith("partner:")) {
			String partnerId = rawId.substring("partner:".length()).trim();
			ProjectPartner partner = StringUtils.hasText(partnerId) ? projectPartnerMapper.selectById(partnerId) : null;
			if (partner == null || !StringUtils.hasText(partner.getGroupId()) || !StringUtils.hasText(partner.getProjectId())) {
				throw new ValidationException("分配记录不存在，请刷新后重试");
			}
			classService.assertManage(partner.getGroupId());
			ClassResource existing = classResourceMapper.selectOne(Wrappers.<ClassResource>lambdaQuery()
					.eq(ClassResource::getClassId, partner.getGroupId())
					.eq(ClassResource::getResourceType, ClassResource.TYPE_PROJECT)
					.eq(ClassResource::getResourceId, partner.getProjectId()));
			if (existing != null) {
				record = existing;
			}
			else {
				ClassResource created = new ClassResource();
				created.setClassId(partner.getGroupId());
				created.setResourceType(ClassResource.TYPE_PROJECT);
				created.setResourceId(partner.getProjectId());
				created.setShareToken(NanoIdUtils.randomNanoId(24));
				created.setStatus(1);
				created.setAssignedBy(SecurityContextUtils.getUserId());
				classResourceMapper.insert(created);
				record = created;
			}
		}
		else {
			record = classResourceMapper.selectById(rawId);
			if (record == null) {
				throw new ValidationException("分配记录不存在，请刷新后重试");
			}
		}
		classService.assertManage(record.getClassId());
		Date startAt = toDate(request.getStartAt());
		Date endAt = toDate(request.getEndAt());
		if (RESOURCE_TYPE_REPO.equals(record.getResourceType())) {

			assertRepoAssignable(repoMapper.selectById(record.getResourceId()), startAt, endAt);
		}
		else if (!ClassResource.TYPE_FILE.equals(record.getResourceType())) {
			Project project = projectMapper.selectById(record.getResourceId());
			assertAssignable(project, startAt, endAt);
		}
		Integer status = request.getStatus() == null ? null : Integer.valueOf(normalizeStatus(request.getStatus(), 1));
		updateWindow(record.getId(), startAt, endAt, status);
		if (request.getSettings() != null) {
			classResourceMapper.update(null, Wrappers.<ClassResource>lambdaUpdate().eq(ClassResource::getId, record.getId())
					.set(ClassResource::getSettings, writeSettings(request.getSettings())));
		}
	}

	/** 取消一条分配（兼容 partner:<id> 历史授权虚拟行） */
	@Transactional(rollbackFor = Exception.class)
	public void delete(ClassResourceDeleteRequest request) {
		if (request == null || !StringUtils.hasText(request.getId())) {
			throw new ValidationException("缺少分配记录 id");
		}
		String rawId = request.getId().trim();
		if (rawId.startsWith("partner:")) {
			String partnerId = rawId.substring("partner:".length()).trim();
			ProjectPartner partner = StringUtils.hasText(partnerId) ? projectPartnerMapper.selectById(partnerId) : null;
			if (partner == null) {
				return;
			}
			if (StringUtils.hasText(partner.getGroupId())) {
				classService.assertManage(partner.getGroupId());
			}
			projectPartnerMapper.deleteById(partner.getId());
			return;
		}
		ClassResource record = classResourceMapper.selectById(rawId);
		if (record == null) {

			return;
		}
		classService.assertManage(record.getClassId());
		classResourceMapper.hardDelete(record.getId());
	}

	/** 为班级 × 考试生成/读取专属链接 token；只有能管理该班的人可调用 */
	@Transactional(rollbackFor = Exception.class)
	public String ensureShareToken(String classId, String resourceId) {
		String cid = trim(classId);
		String rid = trim(resourceId);
		requireClass(cid);
		classService.assertManage(cid);
		ClassResource row = classResourceMapper.selectOne(Wrappers.<ClassResource>lambdaQuery()
				.eq(ClassResource::getClassId, cid).eq(ClassResource::getResourceType, ClassResource.TYPE_PROJECT)
				.eq(ClassResource::getResourceId, rid));
		if (row == null) {
			throw new ValidationException("这个考试还没有分配给本班");
		}
		if (StringUtils.hasText(row.getShareToken())) {
			return row.getShareToken();
		}
		String token = NanoIdUtils.randomNanoId(24);
		classResourceMapper.update(null, Wrappers.<ClassResource>lambdaUpdate().eq(ClassResource::getId, row.getId())
				.set(ClassResource::getShareToken, token));
		return token;
	}

	/** 公开班级链接解析：只认「token + project + 有效班级分配」；成功返回 classId，失败抛业务错误 */
	public String resolveShareToken(String projectId, String token) {
		if (!StringUtils.hasText(projectId) || !StringUtils.hasText(token)) {
			return null;
		}
		ClassResource row = classResourceMapper.selectOne(Wrappers.<ClassResource>lambdaQuery()
				.eq(ClassResource::getShareToken, token.trim())
				.eq(ClassResource::getResourceType, ClassResource.TYPE_PROJECT)
				.eq(ClassResource::getResourceId, projectId.trim()));
		if (row == null) {
			throw new ValidationException("班级专属链接无效或已失效");
		}
		requireClass(row.getClassId());
		Project project = projectMapper.selectById(projectId.trim());
		ErrorCode reason = invalidReason(row, project == null ? null : project.getStatus(),
				project == null ? null : project.getSetting());
		if (reason != null) {
			throw new ErrorCodeException(reason);
		}
		return row.getClassId();
	}

	/** 登录学员是否属于某个班级（班级链接归属校验用） */
	public boolean isStudentInClass(String userId, String classId) {
		User student = loadStudent(userId);
		return student != null && StringUtils.hasText(classId) && studentClassIds(student).contains(classId);
	}

	/** 解析某个学生对某个项目的「可参加班级」：返回命中的 classId；不适用（匿名 / staff / 无有效分配）返回 null */
	public String resolveForStudent(String projectId, String userId) {
		if (!StringUtils.hasText(projectId) || ExerciseProjectTemplate.EXERCISE_PROJECT_ID.equals(projectId.trim())) {

			return null;
		}
		User student = loadStudent(userId);
		if (student == null) {
			return null;
		}
		List<String> classIds = studentClassIds(student);
		if (classIds.isEmpty()) {
			return null;
		}
		List<ClassResource> rows = loadAssignments(ClassResource.TYPE_PROJECT, projectId.trim(), classIds);
		if (rows.isEmpty()) {
			return null;
		}
		Project project = projectMapper.selectById(projectId.trim());
		Integer projectStatus = project == null ? null : project.getStatus();
		ProjectSetting setting = project == null ? null : project.getSetting();
		for (ClassResource row : rows) {
			if (invalidReason(row, projectStatus, setting) == null) {
				return row.getClassId();
			}
		}
		return null;
	}

	/** 学生能不能参加这场考试：未登录 / staff / 管理员直接放行；没分配到学生所在班 → ProjectNotFound； 未开始 / 已结束 / 手动关闭（或全局停用）分别抛对应业务错误 */
	public void assertStudentCanAnswer(ProjectView project) {
		if (project == null || !StringUtils.hasText(project.getId())) {
			return;
		}

		if (ExerciseProjectTemplate.EXERCISE_PROJECT_ID.equals(project.getId())) {
			return;
		}
		User student = loadStudent(SecurityContextUtils.getUserId());
		if (student == null) {
			return;
		}
		List<String> classIds = studentClassIds(student);
		List<ClassResource> rows = classIds.isEmpty() ? Collections.emptyList()
				: loadAssignments(ClassResource.TYPE_PROJECT, project.getId(), classIds);
		if (!rows.isEmpty()) {
			ErrorCode reason = null;
			for (ClassResource row : rows) {
				ErrorCode invalid = invalidReason(row, project.getStatus(), project.getSetting());
				if (invalid == null) {
					return;
				}
				if (reason == null) {
					reason = invalid;
				}
			}
			throw new ErrorCodeException(reason == null ? ErrorCode.ProjectNotFound : reason);
		}
		// 兼容通过「授权给班级 / 文件夹授权 / 系统用户白名单」写入 t_project_partner 的授权记录
		if (hasPartnerRespondentGrant(project.getId(), student.getId(), classIds)) {
			if (!Integer.valueOf(1).equals(project.getStatus())) {
				throw new ErrorCodeException(ErrorCode.SurveySuspend);
			}
			return;
		}
		throw new ErrorCodeException(ErrorCode.ProjectNotFound);
	}

	/** 检查试卷（或其上级文件夹）是否通过 t_project_partner 授权给了学员本人或所在班级（含上级容器班） */
	private boolean hasPartnerRespondentGrant(String projectId, String studentId, List<String> classIds) {
		if (!StringUtils.hasText(projectId)) {
			return false;
		}
		Set<String> targetProjectIds = new LinkedHashSet<>();
		String cursor = projectId;
		for (int hop = 0; hop < 10 && StringUtils.hasText(cursor); hop++) {
			if (!targetProjectIds.add(cursor)) {
				break;
			}
			Project node = projectMapper.selectById(cursor);
			cursor = node == null ? null : node.getParentId();
		}
		Set<String> groupIds = new LinkedHashSet<>();
		if (!CollectionUtils.isEmpty(classIds)) {
			for (String cid : classIds) {
				String dCursor = cid;
				for (int hop = 0; hop < 6 && StringUtils.hasText(dCursor); hop++) {
					if (!groupIds.add(dCursor)) {
						break;
					}
					Dept dept = deptMapper.selectById(dCursor);
					dCursor = dept == null ? null : dept.getParentId();
				}
			}
		}
		if (!StringUtils.hasText(studentId) && groupIds.isEmpty()) {
			return false;
		}
		Long count = projectPartnerMapper.selectCount(Wrappers.<ProjectPartner>lambdaQuery()
				.in(ProjectPartner::getProjectId, targetProjectIds)
				.eq(ProjectPartner::getType, ProjectPartnerTypeEnum.RESPONDENT_SYS_USER.getType())
				.and(w -> {
					boolean hasLeft = false;
					if (!groupIds.isEmpty()) {
						w.in(ProjectPartner::getGroupId, groupIds);
						hasLeft = true;
					}
					if (StringUtils.hasText(studentId)) {
						if (hasLeft) {
							w.or();
						}
						w.eq(ProjectPartner::getUserId, studentId);
					}
				}));
		return count != null && count > 0;
	}

	/** 资源本身被删除时清理它的班级分配（例如题库删除） */
	@Transactional(rollbackFor = Exception.class)
	public void removeByResource(String resourceType, String resourceId) {
		if (!StringUtils.hasText(resourceId) || !StringUtils.hasText(resourceType)) {
			return;
		}
		String type = resourceType.trim().toLowerCase(Locale.ROOT);
		if (!ClassResource.TYPE_PROJECT.equals(type) && !RESOURCE_TYPE_REPO.equals(type)) {
			return;
		}
		classResourceMapper.delete(Wrappers.<ClassResource>lambdaQuery()
				.eq(ClassResource::getResourceType, type).eq(ClassResource::getResourceId, resourceId.trim()));
	}

	/** 解析某个学生对某个题库的有效分配班级：返回命中的 classId；非学生 / 题库不存在 / 无有效分配返回 null */
	public String resolveForStudentRepo(String repoId, String userId) {
		if (!StringUtils.hasText(repoId)) {
			return null;
		}
		String targetRepoId = repoId.trim();
		Repo repo = repoMapper.selectById(targetRepoId);
		if (repo == null) {
			return null;
		}
		User student = loadStudent(userId);
		if (student == null) {
			return null;
		}
		List<String> classIds = studentClassIds(student);
		if (classIds.isEmpty()) {
			return null;
		}
		List<ClassResource> rows = loadAssignments(RESOURCE_TYPE_REPO, targetRepoId, classIds);
		Set<String> explicitClassIds = new LinkedHashSet<>();
		LocalDate today = LocalDate.now();
		for (ClassResource row : rows) {
			explicitClassIds.add(row.getClassId());
			ClassResourceSetting setting = parseSettings(row.getSettings());
			if (invalidRepoReason(row, repo) != null) {
				continue;
			}
			if ("SCHEDULE".equals(setting.getSource())) {
				if (evaluateExtensionRepoAccess(row.getClassId(), targetRepoId, today).accessible()) {
					return row.getClassId();
				}
			}
			else {
				return row.getClassId();
			}
		}
		// 兼容未生成 t_class_resource 记录的历史已发布课表
		if (isWithinRepoGlobalWindow(repo)) {
			for (String cid : classIds) {
				if (explicitClassIds.contains(cid)) {
					continue;
				}
				if (evaluateExtensionRepoAccess(cid, targetRepoId, today).accessible()) {
					return cid;
				}
			}
		}
		return null;
	}

	/** 当前登录学生能否通过「班级分配」读这个题库（非学生 / 无有效分配 = false） */
	public boolean canStudentReadRepo(String repoId) {
		return resolveForStudentRepo(repoId, SecurityContextUtils.getUserId()) != null;
	}

	/** 汇总扩展模块（如 Pro 已发布课表）当前对学生开放练习的题库 ID，供 /api/repo/list 合并可见范围 */
	public Set<String> listStudentExtensionRepoIds(String userId) {
		if (classRepoAccessExtensions == null || classRepoAccessExtensions.isEmpty() || !StringUtils.hasText(userId)) {
			return Collections.emptySet();
		}
		User student = loadStudent(userId);
		if (student == null) {
			return Collections.emptySet();
		}
		List<String> classIds = studentClassIds(student);
		if (classIds.isEmpty()) {
			return Collections.emptySet();
		}
		LocalDate today = LocalDate.now();
		Set<String> result = new LinkedHashSet<>();
		for (ClassRepoAccessExtension ext : classRepoAccessExtensions) {
			Set<String> ids = ext.listAccessibleRepoIds(classIds, today);
			if (ids != null && !ids.isEmpty()) {
				result.addAll(ids);
			}
		}
		return result;
	}

	/** 题库练习入口用：学生只能访问分配给自己班（或已发布课表开放期内）的题库 */
	public void assertStudentCanAccessRepo(String repoId) {
		if (!StringUtils.hasText(repoId)) {
			return;
		}
		User student = loadStudent(SecurityContextUtils.getUserId());
		if (student == null) {
			return;
		}
		String targetRepoId = repoId.trim();
		Repo repo = repoMapper.selectById(targetRepoId);
		List<String> classIds = studentClassIds(student);
		List<ClassResource> rows = classIds.isEmpty() || repo == null ? new ArrayList<>()
				: loadAssignments(RESOURCE_TYPE_REPO, targetRepoId, classIds);
		LocalDate today = LocalDate.now();
		Set<String> explicitClassIds = new LinkedHashSet<>();
		ErrorCode reason = null;
		String scheduleDenyTip = null;
		for (ClassResource row : rows) {
			explicitClassIds.add(row.getClassId());
			ErrorCode invalid = invalidRepoReason(row, repo);
			if (invalid != null) {
				if (reason == null) {
					reason = invalid;
				}
				continue;
			}
			ClassResourceSetting setting = parseSettings(row.getSettings());
			if ("SCHEDULE".equals(setting.getSource())) {
				ClassRepoAccessExtension.AccessDecision check = evaluateExtensionRepoAccess(row.getClassId(), targetRepoId, today);
				if (check.accessible()) {
					return;
				}
				if (scheduleDenyTip == null && StringUtils.hasText(check.tip())) {
					scheduleDenyTip = check.tip();
				}
			}
			else {
				return;
			}
		}
		if (repo != null && isWithinRepoGlobalWindow(repo)) {
			for (String cid : classIds) {
				if (explicitClassIds.contains(cid)) {
					continue;
				}
				ClassRepoAccessExtension.AccessDecision check = evaluateExtensionRepoAccess(cid, targetRepoId, today);
				if (check.accessible()) {
					return;
				}
				if (scheduleDenyTip == null && StringUtils.hasText(check.tip())) {
					scheduleDenyTip = check.tip();
				}
			}
		}
		if (StringUtils.hasText(scheduleDenyTip)) {
			throw new AccessDeniedException(scheduleDenyTip);
		}
		if (rows.isEmpty()) {
			throw new AccessDeniedException("无权限访问该题库");
		}
		throw new ErrorCodeException(reason == null ? ErrorCode.SurveySuspend : reason);
	}

	private ClassRepoAccessExtension.AccessDecision evaluateExtensionRepoAccess(String classId, String repoId,
			LocalDate today) {
		if (classRepoAccessExtensions == null || classRepoAccessExtensions.isEmpty()) {
			return new ClassRepoAccessExtension.AccessDecision(false, null, null);
		}
		String firstMode = null;
		String firstTip = null;
		for (ClassRepoAccessExtension ext : classRepoAccessExtensions) {
			ClassRepoAccessExtension.AccessDecision d = ext.evaluateClassRepoAccess(classId, repoId, today);
			if (d == null) {
				continue;
			}
			if (d.accessible()) {
				return d;
			}
			if (firstMode == null) {
				firstMode = d.accessMode();
			}
			if (firstTip == null && StringUtils.hasText(d.tip())) {
				firstTip = d.tip();
			}
		}
		return new ClassRepoAccessExtension.AccessDecision(false, firstMode, firstTip);
	}

	private boolean isWithinRepoGlobalWindow(Repo repo) {
		long now = System.currentTimeMillis();
		Long globalStart = safeTime(repo.getOpenStartAt());
		Long globalEnd = safeTime(repo.getOpenEndAt());
		if (globalStart != null && now < globalStart) {
			return false;
		}
		if (globalEnd != null && now > globalEnd) {
			return false;
		}
		return true;
	}

	// ------ 内部

	private ClassResourceSetting parseSettings(String json) {
		if (!StringUtils.hasText(json)) {
			return new ClassResourceSetting();
		}
		try {
			return objectMapper.readValue(json, ClassResourceSetting.class);
		}
		catch (Exception e) {
			log.warn("解析班级资源设置失败: {}", json, e);
			return new ClassResourceSetting();
		}
	}

	private String writeSettings(ClassResourceSetting settings) {
		if (settings == null) {
			return null;
		}
		try {
			return objectMapper.writeValueAsString(settings);
		}
		catch (Exception e) {
			throw new ValidationException("班级设置保存失败");
		}
	}

	/** 班级资料面板的读闸门：本班学员，或能看这个班的任课老师 / 管理员 */
	private void assertCanReadClassFiles(String classId) {
		if (isStudentInClass(SecurityContextUtils.getUserId(), classId)) {
			return;
		}
		classService.assertVisible(classId);
	}

	private Dept requireClass(String classId) {
		String id = trim(classId);
		if (!StringUtils.hasText(id)) {
			throw new ValidationException("缺少班级 id");
		}
		Dept dept = deptMapper.selectById(id);
		if (dept == null) {
			throw new ValidationException("班级不存在");
		}
		if (!Dept.TYPE_CLASS.equals(dept.getDeptType())) {
			throw new ValidationException("该用户组不是班级");
		}
		classService.assertTeaching(id);
		return dept;
	}

	/** 支持 project（考试/问卷）、repo（题库）与 file（班级资料）；为空按 project 处理，其它类型直接拒绝 */
	private String normalizeResourceType(String resourceType) {
		if (!StringUtils.hasText(resourceType)) {
			return ClassResource.TYPE_PROJECT;
		}
		String normalized = resourceType.trim().toLowerCase(Locale.ROOT);
		if (!ClassResource.TYPE_PROJECT.equals(normalized) && !RESOURCE_TYPE_REPO.equals(normalized)
				&& !ClassResource.TYPE_FILE.equals(normalized)) {
			throw new ValidationException("暂只支持考试/问卷、题库与班级资料");
		}
		return normalized;
	}

	private List<String> normalizeResourceIds(List<String> resourceIds) {
		if (CollectionUtils.isEmpty(resourceIds)) {
			return Collections.emptyList();
		}
		return resourceIds.stream().map(this::trim).filter(StringUtils::hasText).distinct()
				.collect(Collectors.toList());
	}

	private String emptySelectionMessage(String resourceType) {
		return ClassResourceSupport.emptySelectionMessage(resourceType);
	}

	private int normalizeStatus(Integer status, int defaultValue) {
		return ClassResourceSupport.normalizeStatus(status, defaultValue);
	}

	private void assertWindowOrder(Date startAt, Date endAt) {
		ClassResourceSupport.assertWindowOrder(startAt, endAt);
	}

	private void assertAssignable(Project project, Date startAt, Date endAt) {
		ClassResourceSupport.assertAssignable(project, startAt, endAt);
	}

	private void assertRepoAssignable(Repo repo, Date startAt, Date endAt) {
		ClassResourceSupport.assertRepoAssignable(repo, startAt, endAt);
	}

	private void updateWindow(String id, Date startAt, Date endAt, Integer status) {
		ClassResourceSupport.updateWindow(classResourceMapper, id, startAt, endAt, status);
	}

	private Map<String, Project> loadProjects(List<String> projectIds) {
		return ClassResourceSupport.loadProjects(projectMapper, projectIds);
	}

	private Map<String, Repo> loadRepos(List<String> repoIds) {
		return ClassResourceSupport.loadRepos(repoMapper, repoIds);
	}

	private Map<String, File> loadFiles(List<String> fileIds) {
		return ClassResourceSupport.loadFiles(fileMapper, fileIds);
	}

	private ProjectModeEnum toProjectMode(String mode) {
		return ClassResourceSupport.toProjectMode(mode);
	}

	private Map<String, User> loadUsers(List<String> userIds) {
		return ClassResourceSupport.loadUsers(userMapper, userIds);
	}

	private Map<String, AnswerStat> loadClassAnswerStats(String classId, List<String> projectIds) {
		Map<String, AnswerStat> stats = new HashMap<>();
		ClassResourceSupport.loadClassAnswerStats(answerMapper, classId, projectIds).forEach((k, v) -> {
			AnswerStat s = new AnswerStat();
			s.count = v.count;
			s.scoreSum = v.scoreSum;
			s.scoredCount = v.scoredCount;
			stats.put(k, s);
		});
		return stats;
	}

	private Map<String, AnswerStat> loadRepoAnswerStats(String classId, List<String> repoIds) {
		Map<String, AnswerStat> stats = new HashMap<>();
		ClassResourceSupport.loadRepoAnswerStats(answerMapper, classId, repoIds).forEach((k, v) -> {
			AnswerStat s = new AnswerStat();
			s.count = v.count;
			s.scoreSum = v.scoreSum;
			s.scoredCount = v.scoredCount;
			stats.put(k, s);
		});
		return stats;
	}

	private static final class AnswerStat {
		private long count;
		private double scoreSum;
		private long scoredCount;
		private Double average() { return scoredCount == 0 ? null : scoreSum / scoredCount; }
	}

	private String effectiveStatus(ClassResource resource, Project project) {
		return ClassResourceSupport.effectiveStatus(resource, project);
	}

	private ErrorCode invalidReason(ClassResource row, Integer projectStatus, ProjectSetting setting) {
		return ClassResourceSupport.invalidReason(row, projectStatus, setting);
	}

	private ErrorCode invalidRepoReason(ClassResource row, Repo repo) {
		return ClassResourceSupport.invalidRepoReason(row, repo, objectMapper);
	}

	private String effectiveStatusForRepo(ClassResource resource, Repo repo) {
		return ClassResourceSupport.effectiveStatusForRepo(resource, repo);
	}

	private Long globalStart(Project project) {
		return ClassResourceSupport.globalStart(project);
	}

	private Long globalEnd(Project project) {
		return ClassResourceSupport.globalEnd(project);
	}

	private Long examStart(ProjectSetting setting) {
		return ClassResourceSupport.examStart(setting);
	}

	private Long examEnd(ProjectSetting setting) {
		return ClassResourceSupport.examEnd(setting);
	}

	private Date toDate(Long millis) {
		return millis == null ? null : new Date(millis);
	}

	private Long safeTime(Date date) {
		return ClassResourceSupport.safeTime(date);
	}

	private String trim(String value) {
		return value == null ? null : value.trim();
	}

	private User loadStudent(String userId) {
		return ClassResourceSupport.loadStudent(userMapper, userId);
	}

	private List<String> studentClassIds(User student) {
		return ClassResourceSupport.studentClassIds(userDeptMapper, deptMapper, student);
	}

	private List<ClassResource> loadAssignments(String resourceType, String resourceId, List<String> classIds) {
		return ClassResourceSupport.loadAssignments(classResourceMapper, resourceType, resourceId, classIds);
	}

}
