// 班级资源分配的时间窗校验、有效状态计算、设置解析与批量统计加载辅助。
package cn.surveyking.server.service;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.domain.dto.ClassResourceSetting;
import cn.surveyking.server.domain.dto.ExerciseProjectTemplate;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.ClassResource;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.domain.model.UserDept;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ClassResourceMapper;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.UserDeptMapper;
import cn.surveyking.server.mapper.UserMapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import jakarta.validation.ValidationException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Slf4j
final class ClassResourceSupport {

	private ClassResourceSupport() {
	}

	static final class AnswerStat {

		long count;

		double scoreSum;

		long scoredCount;

		Double average() {
			return scoredCount == 0 ? null : scoreSum / scoredCount;
		}

	}

	static String emptySelectionMessage(String resourceType) {
		if (ClassResource.TYPE_REPO.equals(resourceType)) {
			return "请选择要分配的题库";
		}
		if (ClassResource.TYPE_FILE.equals(resourceType)) {
			return "请选择要分配的文件";
		}
		return "请选择要分配的考试";
	}

	static int normalizeStatus(Integer status, int defaultValue) {
		if (status == null) {
			return defaultValue;
		}
		return status == 0 ? 0 : 1;
	}

	static void assertWindowOrder(Date startAt, Date endAt) {
		if (startAt != null && endAt != null && startAt.getTime() > endAt.getTime()) {
			throw new ValidationException("班级开始时间不能晚于结束时间");
		}
	}

	static void assertAssignable(Project project, Date startAt, Date endAt) {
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

	static void assertRepoAssignable(Repo repo, Date startAt, Date endAt) {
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

	static void updateWindow(ClassResourceMapper classResourceMapper, String id, Date startAt, Date endAt,
			Integer status) {
		LambdaUpdateWrapper<ClassResource> wrapper = Wrappers.<ClassResource>lambdaUpdate()
				.eq(ClassResource::getId, id).set(ClassResource::getStartAt, startAt)
				.set(ClassResource::getEndAt, endAt);
		if (status != null) {
			wrapper.set(ClassResource::getStatus, status);
		}
		classResourceMapper.update(null, wrapper);
	}

	static Map<String, Project> loadProjects(ProjectMapper projectMapper, List<String> projectIds) {
		if (CollectionUtils.isEmpty(projectIds)) {
			return Collections.emptyMap();
		}
		return projectMapper.selectBatchIds(projectIds).stream().filter(Objects::nonNull)
				.collect(Collectors.toMap(Project::getId, project -> project, (a, b) -> a));
	}

	static Map<String, Repo> loadRepos(RepoMapper repoMapper, List<String> repoIds) {
		if (CollectionUtils.isEmpty(repoIds)) {
			return Collections.emptyMap();
		}
		return repoMapper.selectBatchIds(repoIds).stream().filter(Objects::nonNull)
				.collect(Collectors.toMap(Repo::getId, repo -> repo, (a, b) -> a));
	}

	static Map<String, File> loadFiles(FileMapper fileMapper, List<String> fileIds) {
		if (CollectionUtils.isEmpty(fileIds)) {
			return Collections.emptyMap();
		}
		return fileMapper.selectBatchIds(fileIds).stream().filter(Objects::nonNull)
				.collect(Collectors.toMap(File::getId, file -> file, (a, b) -> a));
	}

	static ProjectModeEnum toProjectMode(String mode) {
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

	static Map<String, User> loadUsers(UserMapper userMapper, List<String> userIds) {
		if (CollectionUtils.isEmpty(userIds)) {
			return Collections.emptyMap();
		}
		return userMapper.selectBatchIds(userIds).stream().filter(Objects::nonNull)
				.collect(Collectors.toMap(User::getId, user -> user, (a, b) -> a));
	}

	static Map<String, AnswerStat> loadClassAnswerStats(AnswerMapper answerMapper, String classId,
			List<String> projectIds) {
		Map<String, AnswerStat> stats = new HashMap<>();
		if (CollectionUtils.isEmpty(projectIds)) {
			return stats;
		}
		answerMapper
				.selectList(Wrappers.<Answer>lambdaQuery().select(Answer::getProjectId, Answer::getExamScore)
						.eq(Answer::getTempSave, 1).eq(Answer::getClassId, classId)
						.in(Answer::getProjectId, projectIds))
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

	static Map<String, AnswerStat> loadRepoAnswerStats(AnswerMapper answerMapper, String classId,
			List<String> repoIds) {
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

	static String effectiveStatus(ClassResource resource, Project project) {
		if (resource == null || !Integer.valueOf(1).equals(resource.getStatus())) {
			return ClassResourceService.STATUS_CLOSED;
		}
		if (project == null || !Integer.valueOf(1).equals(project.getStatus())) {
			return ClassResourceService.STATUS_CLOSED;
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
			return ClassResourceService.STATUS_NOT_STARTED;
		}
		if (end != null && now > end) {
			return ClassResourceService.STATUS_ENDED;
		}
		return ClassResourceService.STATUS_OPEN;
	}

	static ErrorCode invalidReason(ClassResource row, Integer projectStatus, ProjectSetting setting) {
		if (row == null) {
			return ErrorCode.ProjectNotFound;
		}
		if (!Integer.valueOf(1).equals(row.getStatus()) || projectStatus == null || projectStatus != 1) {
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

	static ErrorCode invalidRepoReason(ClassResource row, Repo repo, ObjectMapper objectMapper) {
		if (row == null || repo == null) {
			return ErrorCode.ProjectNotFound;
		}
		if (!Integer.valueOf(1).equals(row.getStatus())) {
			return ErrorCode.SurveySuspend;
		}
		ClassResourceSetting settings = parseSettings(objectMapper, row.getSettings());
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

	static String effectiveStatusForRepo(ClassResource resource, Repo repo) {
		if (resource == null || !Integer.valueOf(1).equals(resource.getStatus())) {
			return ClassResourceService.STATUS_CLOSED;
		}
		long now = System.currentTimeMillis();
		Long globalStart = repo == null ? null : safeTime(repo.getOpenStartAt());
		Long globalEnd = repo == null ? null : safeTime(repo.getOpenEndAt());
		if (globalStart != null && now < globalStart) {
			return ClassResourceService.STATUS_NOT_STARTED;
		}
		if (globalEnd != null && now > globalEnd) {
			return ClassResourceService.STATUS_ENDED;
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
			return ClassResourceService.STATUS_NOT_STARTED;
		}
		if (end != null && now > end) {
			return ClassResourceService.STATUS_ENDED;
		}
		return ClassResourceService.STATUS_OPEN;
	}

	static ClassResourceSetting parseSettings(ObjectMapper objectMapper, String json) {
		if (!StringUtils.hasText(json)) {
			return new ClassResourceSetting();
		}
		try {
			ClassResourceSetting parsed = objectMapper.readValue(json, ClassResourceSetting.class);
			return parsed == null ? new ClassResourceSetting() : parsed;
		}
		catch (Exception e) {
			log.warn("解析班级资源设置失败 json={}", json, e);
			return new ClassResourceSetting();
		}
	}

	static Long globalStart(Project project) {
		try {
			return examStart(project == null ? null : project.getSetting());
		}
		catch (Exception e) {
			log.warn("读取项目全局开始时间失败 projectId={}", project == null ? null : project.getId(), e);
			return null;
		}
	}

	static Long globalEnd(Project project) {
		try {
			return examEnd(project == null ? null : project.getSetting());
		}
		catch (Exception e) {
			log.warn("读取项目全局结束时间失败 projectId={}", project == null ? null : project.getId(), e);
			return null;
		}
	}

	static Long examStart(ProjectSetting setting) {
		try {
			ProjectSetting.ExamSetting examSetting = setting == null ? null : setting.getExamSetting();
			return examSetting == null ? null : examSetting.getStartTime();
		}
		catch (Exception e) {
			log.warn("读取考试全局开始时间失败", e);
			return null;
		}
	}

	static Long examEnd(ProjectSetting setting) {
		try {
			ProjectSetting.ExamSetting examSetting = setting == null ? null : setting.getExamSetting();
			return examSetting == null ? null : examSetting.getEndTime();
		}
		catch (Exception e) {
			log.warn("读取考试全局结束时间失败", e);
			return null;
		}
	}

	static Long safeTime(Date date) {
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

	static User loadStudent(UserMapper userMapper, String userId) {
		if (!StringUtils.hasText(userId) || AppConsts.ANONYMOUS_USER_ID.equals(userId)) {
			return null;
		}
		User user = userMapper.selectById(userId);
		if (user == null || !"student".equals(user.getUserType())) {
			return null;
		}
		return user;
	}

	static List<String> studentClassIds(UserDeptMapper userDeptMapper, DeptMapper deptMapper, User student) {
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

	static List<ClassResource> loadAssignments(ClassResourceMapper classResourceMapper, String resourceType,
			String resourceId, List<String> classIds) {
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
