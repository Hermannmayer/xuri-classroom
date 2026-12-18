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
		User student = loadStudent(SecurityContextUtils.getUserId());
		if (student == null) {
			return Collections.emptyList();
		}
		List<String> classIds = studentClassIds(student);
		if (classIds.isEmpty()) {
			return Collections.emptyList();
		}
		Map<String, Dept> classes = new LinkedHashMap<>();
		for (Dept dept : deptMapper.selectBatchIds(classIds)) {
			if (dept != null) {
				classes.put(dept.getId(), dept);
			}
		}
		if (classes.isEmpty()) {
			return Collections.emptyList();
		}
		var wrapper = Wrappers.<ClassResource>lambdaQuery()
				.in(ClassResource::getClassId, classes.keySet())
				.eq(ClassResource::getStatus, 1);
		String type = StringUtils.hasText(resourceType) ? normalizeResourceType(resourceType) : null;
		if (type != null) {
			wrapper.eq(ClassResource::getResourceType, type);
		}
		List<ClassResource> rows = classResourceMapper.selectList(wrapper);
		if (rows.isEmpty()) {
			return Collections.emptyList();
		}
		Map<String, User> assigners = loadUsers(rows.stream().map(ClassResource::getAssignedBy)
				.filter(StringUtils::hasText).distinct().collect(Collectors.toList()));
		Map<String, List<ClassResource>> grouped = new LinkedHashMap<>();
		for (ClassResource row : rows) {
			if (row == null || !StringUtils.hasText(row.getClassId())) {
				continue;
			}
			grouped.computeIfAbsent(row.getClassId() + "|" + row.getResourceType(), key -> new ArrayList<>()).add(row);
		}
		List<ClassResourceView> result = new ArrayList<>();
		for (Map.Entry<String, List<ClassResource>> entry : grouped.entrySet()) {
			String[] parts = entry.getKey().split("\\|", 2);
			Dept dept = classes.get(parts[0]);
			if (dept == null) {
				continue;
			}
			List<ClassResource> part = entry.getValue();
			List<String> ids = part.stream().map(ClassResource::getResourceId).filter(StringUtils::hasText).distinct()
					.collect(Collectors.toList());
			if (ids.isEmpty()) {
				continue;
			}
			if (RESOURCE_TYPE_REPO.equals(parts[1])) {
				result.addAll(toRepoViews(parts[0], dept, part, ids, assigners));
			}
			else if (ClassResource.TYPE_FILE.equals(parts[1])) {
				result.addAll(toFileViews(parts[0], dept, part, ids, assigners));
			}
			else {
				result.addAll(toProjectViews(parts[0], dept, part, ids, assigners));
			}
		}
		result.sort(Comparator.comparing((ClassResourceView view) -> StringUtils.hasText(view.getClassName()) ? view.getClassName() : "")
				.thenComparing(view -> view.getStartAt() == null ? 0L : view.getStartAt().getTime()));
		return result;
	}

	/** project 面板：带项目全局窗口、本班答卷数与「全局停用」状态 */
	private List<ClassResourceView> toProjectViews(String classId, Dept dept, List<ClassResource> resources,
			List<String> resourceIds, Map<String, User> assigners) {
		Map<String, Project> projects = loadProjects(resourceIds);
		Map<String, AnswerStat> answerStats = loadClassAnswerStats(classId, resourceIds);
		List<ClassResourceView> result = new ArrayList<>();
		for (ClassResource resource : resources) {
			if (resource == null) {
				continue;
			}
			Project project = projects.get(resource.getResourceId());
			ClassResourceView view = baseView(classId, dept, resource, assigners);
			if (project != null) {
				view.setResourceName(project.getName());
				view.setResourceMode(project.getMode());
			}
			view.setGlobalStartAt(toDate(globalStart(project)));
			view.setGlobalEndAt(toDate(globalEnd(project)));
			AnswerStat stat = answerStats.get(resource.getResourceId());
			view.setAnswerCount(stat == null ? 0L : stat.count);

			view.setAvgScore(stat == null ? null : stat.average());
			view.setEffectiveStatus(effectiveStatus(resource, project));
			result.add(view);
		}
		return result;
	}

	/** repo 面板：题库不产生答卷；全局开放期是班级窗口的硬上限，状态按「班级开关 + 全局 + 本班窗口」算 */
	private List<ClassResourceView> toRepoViews(String classId, Dept dept, List<ClassResource> resources,
			List<String> resourceIds, Map<String, User> assigners) {
		Map<String, Repo> repos = loadRepos(resourceIds);
		Map<String, AnswerStat> answerStats = loadRepoAnswerStats(classId, resourceIds);
		List<ClassResourceView> result = new ArrayList<>();
		for (ClassResource resource : resources) {
			if (resource == null) {
				continue;
			}
			Repo repo = repos.get(resource.getResourceId());
			ClassResourceView view = baseView(classId, dept, resource, assigners);
			if (repo != null) {
				view.setResourceName(repo.getName());

				view.setResourceMode(toProjectMode(repo.getMode()));
			}

			view.setGlobalStartAt(repo == null ? null : repo.getOpenStartAt());
			view.setGlobalEndAt(repo == null ? null : repo.getOpenEndAt());
			AnswerStat stat = answerStats.get(resource.getResourceId());
			view.setAnswerCount(stat == null ? 0L : stat.count);
			view.setAvgScore(stat == null ? null : stat.average());
			view.setEffectiveStatus(effectiveStatusForRepo(resource, repo));
			result.add(view);
		}
		return result;
	}

	/** 资料面板：文件名 / 大小 / 类型；文件已被物理删除时保留这一行并标注 */
	private List<ClassResourceView> toFileViews(String classId, Dept dept, List<ClassResource> resources,
			List<String> resourceIds, Map<String, User> assigners) {
		Map<String, File> files = loadFiles(resourceIds);
		List<ClassResourceView> result = new ArrayList<>();
		for (ClassResource resource : resources) {
			if (resource == null) {
				continue;
			}
			File file = files.get(resource.getResourceId());
			ClassResourceView view = baseView(classId, dept, resource, assigners);
			view.setResourceName(file == null ? "文件已删除" : file.getOriginalName());
			view.setFileSize(file == null ? null : file.getFileSize());
			view.setFileMimeType(file == null ? null : file.getMimeType());
			result.add(view);
		}
		return result;
	}

	/** 三类资源共用的字段 */
	private ClassResourceView baseView(String classId, Dept dept, ClassResource resource,
			Map<String, User> assigners) {
		ClassResourceView view = new ClassResourceView();
		view.setId(resource.getId());
		view.setClassId(classId);
		view.setClassName(dept == null ? null : dept.getName());
		view.setResourceType(resource.getResourceType());
		view.setResourceId(resource.getResourceId());
		view.setShareToken(resource.getShareToken());
		view.setSettings(parseSettings(resource.getSettings()));
		view.setStatus(resource.getStatus() == null ? 1 : resource.getStatus());
		view.setStartAt(resource.getStartAt());
		view.setEndAt(resource.getEndAt());
		view.setAssignedBy(resource.getAssignedBy());
		User assigner = assigners.get(resource.getAssignedBy());
		view.setAssignedByName(assigner == null ? null : assigner.getName());
		return view;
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
		if (RESOURCE_TYPE_REPO.equals(resourceType)) {
			return "请选择要分配的题库";
		}
		if (ClassResource.TYPE_FILE.equals(resourceType)) {
			return "请选择要分配的文件";
		}
		return "请选择要分配的考试";
	}

	/** status 只落 0 / 1；不传取默认值 */
	private int normalizeStatus(Integer status, int defaultValue) {
		if (status == null) {
			return defaultValue;
		}
		return status == 0 ? 0 : 1;
	}

	/** 班级窗口自身合法：开始不能晚于结束（project 的全局上限另由 assertAssignable 校验） */
	private void assertWindowOrder(Date startAt, Date endAt) {
		if (startAt != null && endAt != null && startAt.getTime() > endAt.getTime()) {
			throw new ValidationException("班级开始时间不能晚于结束时间");
		}
	}

	private void assertAssignable(Project project, Date startAt, Date endAt) {
		if (project == null) {
			throw new ValidationException("考试不存在，请刷新后重试");
		}
		if (ProjectModeEnum.folder.equals(project.getMode())) {
			throw new ValidationException("文件夹不能分配给班级");
		}
		Long globalStartAt = globalStart(project);
		Long globalEndAt = globalEnd(project);
		assertWindowOrder(startAt, endAt);

		if (startAt != null && globalStartAt != null && startAt.getTime() < globalStartAt) {
			throw new ValidationException("班级开放时间必须在全局开放时间内");
		}
		if (endAt != null && globalEndAt != null && endAt.getTime() > globalEndAt) {
			throw new ValidationException("班级开放时间必须在全局开放时间内");
		}
	}

	/** 题库的班级窗口校验：题库全局开放期是硬上限 */
	private void assertRepoAssignable(Repo repo, Date startAt, Date endAt) {
		if (repo == null) {
			throw new ValidationException("题库不存在，请刷新后重试");
		}
		assertWindowOrder(startAt, endAt);
		Long globalStartAt = safeTime(repo.getOpenStartAt());
		Long globalEndAt = safeTime(repo.getOpenEndAt());
		if (startAt != null && globalStartAt != null && startAt.getTime() < globalStartAt) {
			throw new ValidationException("题库开放时间必须在全局开放时间内");
		}
		if (endAt != null && globalEndAt != null && endAt.getTime() > globalEndAt) {
			throw new ValidationException("题库开放时间必须在全局开放时间内");
		}
	}

	/** 显式写窗口：null 表示继承全局，必须真的落 NULL（updateById 会跳过 null 字段） */
	private void updateWindow(String id, Date startAt, Date endAt, Integer status) {
		LambdaUpdateWrapper<ClassResource> wrapper = Wrappers.<ClassResource>lambdaUpdate()
				.eq(ClassResource::getId, id).set(ClassResource::getStartAt, startAt)
				.set(ClassResource::getEndAt, endAt);
		if (status != null) {
			wrapper.set(ClassResource::getStatus, status);
		}
		classResourceMapper.update(null, wrapper);
	}

	private Map<String, Project> loadProjects(List<String> projectIds) {
		if (CollectionUtils.isEmpty(projectIds)) {
			return Collections.emptyMap();
		}
		return projectMapper.selectBatchIds(projectIds).stream().filter(Objects::nonNull)
				.collect(Collectors.toMap(Project::getId, project -> project, (a, b) -> a));
	}

	private Map<String, Repo> loadRepos(List<String> repoIds) {
		if (CollectionUtils.isEmpty(repoIds)) {
			return Collections.emptyMap();
		}
		return repoMapper.selectBatchIds(repoIds).stream().filter(Objects::nonNull)
				.collect(Collectors.toMap(Repo::getId, repo -> repo, (a, b) -> a));
	}

	private Map<String, File> loadFiles(List<String> fileIds) {
		if (CollectionUtils.isEmpty(fileIds)) {
			return Collections.emptyMap();
		}
		return fileMapper.selectBatchIds(fileIds).stream().filter(Objects::nonNull)
				.collect(Collectors.toMap(File::getId, file -> file, (a, b) -> a));
	}

	/** repo.mode 是自由字符串，转不进 ProjectModeEnum 就返回 null（前端按 resourceType 显示「题库」） */
	private ProjectModeEnum toProjectMode(String mode) {
		if (!StringUtils.hasText(mode)) {
			return null;
		}
		try {
			return ProjectModeEnum.valueOf(mode.trim().toLowerCase(Locale.ROOT));
		}
		catch (Exception e) {
			return null;
		}
	}

	private Map<String, User> loadUsers(List<String> userIds) {
		if (CollectionUtils.isEmpty(userIds)) {
			return Collections.emptyMap();
		}
		return userMapper.selectBatchIds(userIds).stream().filter(Objects::nonNull)
				.collect(Collectors.toMap(User::getId, user -> user, (a, b) -> a));
	}

	/** 本班每个项目的答卷数与平均分：一次查询把 project_id + exam_score 取回来在内存里聚合， 避免每个项目各查一次库 */
	private Map<String, AnswerStat> loadClassAnswerStats(String classId, List<String> projectIds) {
		Map<String, AnswerStat> stats = new HashMap<>();
		if (CollectionUtils.isEmpty(projectIds)) {
			return stats;
		}
		answerMapper
				.selectList(Wrappers.<Answer>lambdaQuery().select(Answer::getProjectId, Answer::getExamScore)
						.eq(Answer::getTempSave, 1)
						.eq(Answer::getClassId, classId).in(Answer::getProjectId, projectIds))
				.forEach(answer -> {
					if (answer == null || !StringUtils.hasText(answer.getProjectId())) {
						return;
					}
					AnswerStat stat = stats.computeIfAbsent(answer.getProjectId(), key -> new AnswerStat());
					stat.count++;
					if (answer.getExamScore() != null) {
						stat.scoreSum += answer.getExamScore();
						stat.scoredCount++;
					}
				});
		return stats;
	}

	/** 题库练习记录统计：project_id=exercise + repo_id + class_id + temp_save=1 */
	private Map<String, AnswerStat> loadRepoAnswerStats(String classId, List<String> repoIds) {
		Map<String, AnswerStat> stats = new HashMap<>();
		if (CollectionUtils.isEmpty(repoIds)) {
			return stats;
		}
		answerMapper
				.selectList(Wrappers.<Answer>lambdaQuery().select(Answer::getRepoId, Answer::getExamScore)
						.eq(Answer::getTempSave, 1).eq(Answer::getProjectId, ExerciseProjectTemplate.EXERCISE_PROJECT_ID)
						.eq(Answer::getClassId, classId).in(Answer::getRepoId, repoIds))
				.forEach(answer -> {
					if (answer == null || !StringUtils.hasText(answer.getRepoId())) {
						return;
					}
					AnswerStat stat = stats.computeIfAbsent(answer.getRepoId(), key -> new AnswerStat());
					stat.count++;
					if (answer.getExamScore() != null) {
						stat.scoreSum += answer.getExamScore();
						stat.scoredCount++;
					}
				});
		return stats;
	}


	private static final class AnswerStat {

		private long count;

		private double scoreSum;

		private long scoredCount;

		/** 平均分：没有带分数的答卷就返回 null（问卷模式 / 未判分） */
		private Double average() {
			return scoredCount == 0 ? null : scoreSum / scoredCount;
		}

	}

	private String effectiveStatus(ClassResource resource, Project project) {
		if (resource == null || !Integer.valueOf(1).equals(resource.getStatus())) {
			return STATUS_CLOSED;
		}
		if (project == null || !Integer.valueOf(1).equals(project.getStatus())) {
			return STATUS_CLOSED;
		}
		Long start = safeTime(resource.getStartAt());
		if (start == null) {
			start = globalStart(project);
		}
		Long end = safeTime(resource.getEndAt());
		if (end == null) {
			end = globalEnd(project);
		}
		long now = System.currentTimeMillis();
		if (start != null && now < start) {
			return STATUS_NOT_STARTED;
		}
		if (end != null && now > end) {
			return STATUS_ENDED;
		}
		return STATUS_OPEN;
	}

	/** 这一行对学生的不可用原因；null 表示可以参加 */
	private ErrorCode invalidReason(ClassResource row, Integer projectStatus, ProjectSetting setting) {
		if (row == null) {
			return ErrorCode.ProjectNotFound;
		}
		if (!Integer.valueOf(1).equals(row.getStatus())) {
			return ErrorCode.SurveySuspend;
		}
		if (projectStatus == null || projectStatus != 1) {
			return ErrorCode.SurveySuspend;
		}
		Long start = safeTime(row.getStartAt());
		if (start == null) {
			start = examStart(setting);
		}
		Long end = safeTime(row.getEndAt());
		if (end == null) {
			end = examEnd(setting);
		}
		long now = System.currentTimeMillis();
		if (start != null && now < start) {
			return ErrorCode.ExamUnStarted;
		}
		if (end != null && now > end) {
			return ErrorCode.ExamFinished;
		}
		return null;
	}

	/** 题库行的不可用原因：班级开关 + 题库全局开放期（硬上限）+ 本班窗口（为空继承全局） */
	private ErrorCode invalidRepoReason(ClassResource row, Repo repo) {
		if (row == null || repo == null) {
			return ErrorCode.ProjectNotFound;
		}
		if (!Integer.valueOf(1).equals(row.getStatus())) {
			return ErrorCode.SurveySuspend;
		}
		ClassResourceSetting settings = parseSettings(row.getSettings());
		if (Boolean.FALSE.equals(settings.getPracticeEnabled())) {
			return ErrorCode.SurveySuspend;
		}
		long now = System.currentTimeMillis();
		Long globalStart = safeTime(repo.getOpenStartAt());
		Long globalEnd = safeTime(repo.getOpenEndAt());

		if (globalStart != null && now < globalStart) {
			return ErrorCode.ExamUnStarted;
		}
		if (globalEnd != null && now > globalEnd) {
			return ErrorCode.ExamFinished;
		}
		Long start = safeTime(row.getStartAt());
		if (start == null) {
			start = globalStart;
		}
		Long end = safeTime(row.getEndAt());
		if (end == null) {
			end = globalEnd;
		}
		if (start != null && now < start) {
			return ErrorCode.ExamUnStarted;
		}
		if (end != null && now > end) {
			return ErrorCode.ExamFinished;
		}
		return null;
	}

	/** 题库面板状态：班级开关 → 题库全局开放期（硬上限）→ 本班窗口（为空用全局） */
	private String effectiveStatusForRepo(ClassResource resource, Repo repo) {
		if (resource == null || !Integer.valueOf(1).equals(resource.getStatus())) {
			return STATUS_CLOSED;
		}
		long now = System.currentTimeMillis();
		Long globalStart = repo == null ? null : safeTime(repo.getOpenStartAt());
		Long globalEnd = repo == null ? null : safeTime(repo.getOpenEndAt());
		if (globalStart != null && now < globalStart) {
			return STATUS_NOT_STARTED;
		}
		if (globalEnd != null && now > globalEnd) {
			return STATUS_ENDED;
		}
		Long start = safeTime(resource.getStartAt());
		if (start == null) {
			start = globalStart;
		}
		Long end = safeTime(resource.getEndAt());
		if (end == null) {
			end = globalEnd;
		}
		if (start != null && now < start) {
			return STATUS_NOT_STARTED;
		}
		if (end != null && now > end) {
			return STATUS_ENDED;
		}
		return STATUS_OPEN;
	}

	private Long globalStart(Project project) {
		try {
			return examStart(project == null ? null : project.getSetting());
		}
		catch (Exception e) {
			log.warn("读取项目全局开始时间失败 projectId={}", project == null ? null : project.getId(), e);
			return null;
		}
	}

	private Long globalEnd(Project project) {
		try {
			return examEnd(project == null ? null : project.getSetting());
		}
		catch (Exception e) {
			log.warn("读取项目全局结束时间失败 projectId={}", project == null ? null : project.getId(), e);
			return null;
		}
	}

	private Long examStart(ProjectSetting setting) {
		try {
			ProjectSetting.ExamSetting examSetting = setting == null ? null : setting.getExamSetting();
			return examSetting == null ? null : examSetting.getStartTime();
		}
		catch (Exception e) {
			log.warn("读取考试全局开始时间失败", e);
			return null;
		}
	}

	private Long examEnd(ProjectSetting setting) {
		try {
			ProjectSetting.ExamSetting examSetting = setting == null ? null : setting.getExamSetting();
			return examSetting == null ? null : examSetting.getEndTime();
		}
		catch (Exception e) {
			log.warn("读取考试全局结束时间失败", e);
			return null;
		}
	}

	private Date toDate(Long millis) {
		return millis == null ? null : new Date(millis);
	}

	/** 时间字段的空安全取值：Date 本身或 getTime 异常都按 null 处理 */
	private Long safeTime(Date date) {
		if (date == null) {
			return null;
		}
		try {
			return date.getTime();
		}
		catch (Exception e) {
			log.warn("读取班级资源时间失败", e);
			return null;
		}
	}

	private String trim(String value) {
		return value == null ? null : value.trim();
	}

	/** 登录用户若是 student 返回该用户；匿名 / staff / 管理员返回 null（他们对班级分配免疫） */
	private User loadStudent(String userId) {
		if (!StringUtils.hasText(userId) || AppConsts.ANONYMOUS_USER_ID.equals(userId)) {
			return null;
		}
		User user = userMapper.selectById(userId);
		if (user == null || !"student".equals(user.getUserType())) {
			return null;
		}
		return user;
	}

	/** 学员所属有效班级：主组在前（主班优先），附加组按绑定时间在后，去重并排除已停用/未生效/已过期的班级 */
	private List<String> studentClassIds(User student) {
		Set<String> classIds = new LinkedHashSet<>();
		if (student == null) {
			return new ArrayList<>(classIds);
		}
		if (StringUtils.hasText(student.getDeptId())) {
			classIds.add(student.getDeptId().trim());
		}
		List<UserDept> extraBindings = userDeptMapper
				.selectList(Wrappers.<UserDept>lambdaQuery().eq(UserDept::getUserId, student.getId())
						.orderByAsc(UserDept::getCreateAt));
		for (UserDept binding : extraBindings) {
			if (binding != null && StringUtils.hasText(binding.getDeptId())) {
				classIds.add(binding.getDeptId().trim());
			}
		}
		if (classIds.isEmpty()) {
			return new ArrayList<>();
		}
		Map<String, Dept> deptMap = deptMapper.selectBatchIds(classIds).stream()
				.filter(d -> d != null && StringUtils.hasText(d.getId()))
				.collect(Collectors.toMap(Dept::getId, d -> d, (a, b) -> a));
		Date now = new Date();
		List<String> activeClassIds = new ArrayList<>();
		for (String classId : classIds) {
			Dept dept = deptMap.get(classId);
			if (dept == null || Dept.STATUS_DISABLED.equals(dept.getStatus())) {
				continue;
			}
			if (dept.getValidFrom() != null && now.before(dept.getValidFrom())) {
				continue;
			}
			if (dept.getValidTo() != null && now.after(dept.getValidTo())) {
				continue;
			}
			activeClassIds.add(classId);
		}
		return activeClassIds;
	}

	/** 学生班级上、某个资源的全部分配行（主班在前；含 status=0 的行，用来区分「关闭」与「未分配」） */
	private List<ClassResource> loadAssignments(String resourceType, String resourceId, List<String> classIds) {
		if (!StringUtils.hasText(resourceId) || CollectionUtils.isEmpty(classIds)) {
			return new ArrayList<>();
		}
		List<ClassResource> rows = classResourceMapper
				.selectList(Wrappers.<ClassResource>lambdaQuery()
						.eq(ClassResource::getResourceType, resourceType)
						.eq(ClassResource::getResourceId, resourceId).in(ClassResource::getClassId, classIds));
		if (rows.size() > 1) {
			Map<String, Integer> order = new HashMap<>();
			for (int index = 0; index < classIds.size(); index++) {
				order.put(classIds.get(index), index);
			}
			rows.sort(Comparator.comparingInt((ClassResource row) -> order.getOrDefault(row.getClassId(),
					Integer.MAX_VALUE)));
		}
		return rows;
	}

}
