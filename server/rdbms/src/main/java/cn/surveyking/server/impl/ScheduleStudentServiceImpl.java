// 学员「我的课表」服务实现，严格限制仅返回已发布课表与本人所在班级。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.CourseMaterialQuery;
import cn.surveyking.server.domain.dto.CourseMaterialView;
import cn.surveyking.server.domain.dto.ScheduleItemConfig;
import cn.surveyking.server.domain.dto.StudentExamProgressView;
import cn.surveyking.server.domain.dto.StudentLessonExamView;
import cn.surveyking.server.domain.dto.StudentLessonRepoView;
import cn.surveyking.server.domain.dto.StudentScheduleItemDetailView;
import cn.surveyking.server.domain.dto.StudentScheduleItemView;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.ClassResource;
import cn.surveyking.server.domain.model.ClassSchedule;
import cn.surveyking.server.domain.model.Course;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.ScheduleExamBinding;
import cn.surveyking.server.domain.model.ScheduleItem;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ClassResourceMapper;
import cn.surveyking.server.mapper.ClassScheduleMapper;
import cn.surveyking.server.mapper.CourseMapper;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.ScheduleExamBindingMapper;
import cn.surveyking.server.mapper.ScheduleItemMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.ClassResourceService;
import cn.surveyking.server.service.CourseFileService;
import cn.surveyking.server.service.ScheduleExamGateway;
import cn.surveyking.server.service.ScheduleStudentService;
import cn.surveyking.server.service.UserDeptScopeService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.BeanUtils;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ScheduleStudentServiceImpl implements ScheduleStudentService {

	private final UserDeptScopeService userDeptScopeService;

	private final DeptMapper deptMapper;

	private final ClassScheduleMapper classScheduleMapper;

	private final ScheduleItemMapper scheduleItemMapper;

	private final CourseMapper courseMapper;

	private final UserMapper userMapper;

	private final RepoMapper repoMapper;

	private final ProjectMapper projectMapper;

	private final ClassResourceMapper classResourceMapper;

	private final ScheduleExamBindingMapper bindingMapper;

	private final CourseFileService courseFileService;

	private final ClassResourceService classResourceService;

	private final ScheduleExamGateway examGateway;

	private final AnswerMapper answerMapper;

	private final ObjectMapper objectMapper;

	@Override
	public List<StudentScheduleItemView> listWeek(String startDate, String endDate) {
		String userId = SecurityContextUtils.getUserId();
		Set<String> classIds = resolveStudentClassIds(userId);
		if (classIds.isEmpty()) {
			return Collections.emptyList();
		}
		List<ClassSchedule> publishedSchedules = classScheduleMapper.selectList(Wrappers.<ClassSchedule>lambdaQuery()
			.in(ClassSchedule::getClassId, classIds)
			.eq(ClassSchedule::getStatus, "PUBLISHED"));
		if (publishedSchedules.isEmpty()) {
			return Collections.emptyList();
		}
		Set<String> scheduleIds = publishedSchedules.stream().map(ClassSchedule::getId).collect(Collectors.toSet());
		LambdaQueryWrapper<ScheduleItem> wrapper = Wrappers.<ScheduleItem>lambdaQuery()
			.in(ScheduleItem::getScheduleId, scheduleIds)
			.orderByAsc(ScheduleItem::getLessonDate)
			.orderByAsc(ScheduleItem::getStartAt);
		if (StringUtils.isNotBlank(startDate)) {
			wrapper.ge(ScheduleItem::getLessonDate, LocalDate.parse(startDate.trim()));
		}
		if (StringUtils.isNotBlank(endDate)) {
			wrapper.le(ScheduleItem::getLessonDate, LocalDate.parse(endDate.trim()));
		}
		List<ScheduleItem> items = scheduleItemMapper.selectList(wrapper);
		if (items.isEmpty()) {
			return Collections.emptyList();
		}
		return buildStudentItemViews(items, userId);
	}

	@Override
	public StudentScheduleItemDetailView getItemDetail(String itemId) {
		if (StringUtils.isBlank(itemId)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课次ID不能为空");
		}
		ScheduleItem item = scheduleItemMapper.selectById(itemId.trim());
		if (item == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课次不存在");
		}
		ClassSchedule schedule = classScheduleMapper.selectById(item.getScheduleId());
		if (schedule == null || !"PUBLISHED".equals(schedule.getStatus())) {
			throw new AccessDeniedException("该课表尚未发布或不可访问");
		}
		String userId = SecurityContextUtils.getUserId();
		Set<String> classIds = resolveStudentClassIds(userId);
		if (!SecurityContextUtils.isAdmin() && !classIds.contains(item.getClassId())) {
			throw new AccessDeniedException("无权查看非本人所在班级的课次");
		}

		StudentScheduleItemView base = buildStudentItemViews(Collections.singletonList(item), userId).get(0);
		StudentScheduleItemDetailView detail = new StudentScheduleItemDetailView();
		BeanUtils.copyProperties(base, detail);

		Course course = courseMapper.selectById(item.getCourseId());
		if (course != null) {
			detail.setCourseDescription(course.getDescription());
		}
		ScheduleItemConfig cfg = parseConfig(item.getConfigJson());
		detail.setSummary(cfg.getSummary());

		CourseMaterialQuery materialQuery = new CourseMaterialQuery();
		materialQuery.setScheduleItemId(item.getId());
		materialQuery.setCourseId(item.getCourseId());
		materialQuery.setSize(100);
		List<CourseMaterialView> materials = courseFileService.listMaterials(materialQuery);
		detail.setMaterials(materials);
		detail.setMaterialCount(materials.size());

		if (!base.getRepoIds().isEmpty()) {
			List<Repo> repos = repoMapper.selectByIds(base.getRepoIds());
			ClassResourceService.ScheduleRepoAccessResult lessonWindow = ClassResourceService
					.evaluateSingleLessonRepoAccess(item.getLessonDate(), cfg.getRepoAccessMode(),
							java.time.LocalDate.now());
			detail.setRepos(repos.stream().map(r -> {
				StudentLessonRepoView rv = new StudentLessonRepoView();
				rv.setId(r.getId());
				rv.setName(r.getName());
				boolean manualOrActive = classResourceService.resolveForStudentRepo(r.getId(), userId) != null;
				rv.setAccessible(manualOrActive || lessonWindow.accessible);
				rv.setAccessMode(lessonWindow.accessMode);
				rv.setAccessTip(manualOrActive && !lessonWindow.accessible ? "班级已单独开放练习" : lessonWindow.tip);
				return rv;
			}).collect(Collectors.toList()));
		}
		return detail;
	}

	/** 按场次/时间窗口精确归属每次课次测验的作答进度，避免同试卷多场次进度串单 */
	private Map<String, StudentExamProgressView> resolveBindingProgress(String studentId,
			List<ScheduleExamBinding> bindings) {
		List<ScheduleExamBinding> dispatched = bindings.stream()
				.filter(b -> "DISPATCHED".equals(b.getDispatchStatus()) && StringUtils.isNotBlank(b.getProjectId()))
				.collect(Collectors.toList());
		if (dispatched.isEmpty() || StringUtils.isBlank(studentId)) {
			return Collections.emptyMap();
		}
		Set<String> projectIds = dispatched.stream().map(ScheduleExamBinding::getProjectId).collect(Collectors.toSet());
		List<Answer> answers = answerMapper.selectList(Wrappers.<Answer>lambdaQuery()
				.select(Answer::getId, Answer::getProjectId, Answer::getClassId, Answer::getSessionId,
						Answer::getExamScore, Answer::getCreateAt)
				.eq(Answer::getCreateBy, studentId)
				.in(Answer::getProjectId, projectIds)
				.eq(Answer::getTempSave, 1)
				.orderByDesc(Answer::getCreateAt));
		Map<String, StudentExamProgressView> result = new HashMap<>();
		for (ScheduleExamBinding binding : dispatched) {
			StudentExamProgressView progress = new StudentExamProgressView();
			progress.setProjectId(binding.getProjectId());
			for (Answer answer : answers) {
				if (!Objects.equals(answer.getProjectId(), binding.getProjectId())) {
					continue;
				}
				if (StringUtils.isNotBlank(binding.getClassId())
						&& !Objects.equals(answer.getClassId(), binding.getClassId())) {
					continue;
				}
				if (StringUtils.isNotBlank(binding.getSessionId()) && StringUtils.isNotBlank(answer.getSessionId())) {
					if (!Objects.equals(binding.getSessionId(), answer.getSessionId())) {
						continue;
					}
				}
				else {
					if (binding.getExamStartAt() != null && answer.getCreateAt() != null
							&& answer.getCreateAt().before(binding.getExamStartAt())) {
						continue;
					}
					if (binding.getExamEndAt() != null && answer.getCreateAt() != null
							&& answer.getCreateAt().after(binding.getExamEndAt())) {
						continue;
					}
				}
				progress.setAttemptCount(progress.getAttemptCount() + 1);
				if (progress.getLatestAnswerId() == null) {
					progress.setLatestAnswerId(answer.getId());
				}
				if (answer.getExamScore() != null
						&& (progress.getBestScore() == null || answer.getExamScore() > progress.getBestScore())) {
					progress.setBestScore(answer.getExamScore());
				}
			}
			result.put(binding.getId(), progress);
		}
		return result;
	}

	private Set<String> resolveStudentClassIds(String userId) {
		Set<String> deptIds = userDeptScopeService.resolveDeptScope(userId);
		if (deptIds.isEmpty()) {
			return Collections.emptySet();
		}
		Date now = new Date();
		return deptMapper.selectByIds(deptIds).stream()
			.filter(d -> d != null && Dept.TYPE_CLASS.equals(d.getDeptType()))
			.filter(d -> !Dept.STATUS_DISABLED.equals(d.getStatus()))
			.filter(d -> d.getValidFrom() == null || !now.before(d.getValidFrom()))
			.filter(d -> d.getValidTo() == null || !now.after(d.getValidTo()))
			.map(Dept::getId)
			.collect(Collectors.toSet());
	}

	private List<StudentScheduleItemView> buildStudentItemViews(List<ScheduleItem> items, String studentId) {
		Set<String> classIds = items.stream().map(ScheduleItem::getClassId).collect(Collectors.toSet());
		Map<String, String> classNames = deptMapper.selectByIds(classIds).stream()
			.collect(Collectors.toMap(Dept::getId, Dept::getName, (a, b) -> a));

		Set<String> courseIds = items.stream().map(ScheduleItem::getCourseId).collect(Collectors.toSet());
		Map<String, Course> courseMap = courseMapper.selectByIds(courseIds).stream()
			.collect(Collectors.toMap(Course::getId, c -> c, (a, b) -> a));

		Set<String> teacherIds = items.stream()
			.map(ScheduleItem::getTeacherId)
			.filter(StringUtils::isNotBlank)
			.collect(Collectors.toSet());
		Map<String, String> teacherNames = teacherIds.isEmpty() ? Collections.emptyMap()
				: userMapper.selectByIds(teacherIds).stream()
					.collect(Collectors.toMap(User::getId, User::getName, (a, b) -> a));

		List<String> itemIds = items.stream().map(ScheduleItem::getId).collect(Collectors.toList());
		List<ScheduleExamBinding> bindings = bindingMapper.selectList(Wrappers.<ScheduleExamBinding>lambdaQuery()
			.in(ScheduleExamBinding::getScheduleItemId, itemIds)
			.in(ScheduleExamBinding::getDispatchStatus, List.of("PENDING", "DISPATCHED")));

		Map<String, List<ScheduleExamBinding>> bindingByItem = bindings.stream()
			.collect(Collectors.groupingBy(ScheduleExamBinding::getScheduleItemId));

		Set<String> projectIds = bindings.stream().map(ScheduleExamBinding::getProjectId).collect(Collectors.toSet());
		Map<String, String> projectNames = projectIds.isEmpty() ? Collections.emptyMap()
				: projectMapper.selectByIds(projectIds).stream()
					.collect(Collectors.toMap(Project::getId, Project::getName, (a, b) -> a));

		Set<String> resourceIds = bindings.stream()
			.map(ScheduleExamBinding::getClassResourceId)
			.filter(StringUtils::isNotBlank)
			.collect(Collectors.toSet());
		Map<String, ClassResource> resourceMap = resourceIds.isEmpty() ? Collections.emptyMap()
				: classResourceMapper.selectByIds(resourceIds).stream()
					.collect(Collectors.toMap(ClassResource::getId, r -> r, (a, b) -> a));

		Map<String, StudentExamProgressView> progressByBinding = resolveBindingProgress(studentId, bindings);

		Date now = new Date();
		List<StudentScheduleItemView> result = new ArrayList<>();
		for (ScheduleItem item : items) {
			StudentScheduleItemView view = new StudentScheduleItemView();
			view.setId(item.getId());
			view.setClassId(item.getClassId());
			view.setClassName(classNames.get(item.getClassId()));
			view.setCourseId(item.getCourseId());
			Course c = courseMap.get(item.getCourseId());
			view.setCourseName(c != null ? c.getName() : null);
			view.setTeacherName(item.getTeacherId() != null ? teacherNames.get(item.getTeacherId()) : null);
			view.setLessonTitle(item.getLessonTitle());
			view.setLessonDate(item.getLessonDate() != null ? item.getLessonDate().toString() : null);
			view.setDayOfWeek(item.getDayOfWeek());
			view.setStartAt(item.getStartAt());
			view.setEndAt(item.getEndAt());
			view.setLocation(item.getLocation());
			view.setStatus(item.getStatus());

			ScheduleItemConfig cfg = parseConfig(item.getConfigJson());
			view.setMaterialCount(cfg.getFileIds() != null ? cfg.getFileIds().size() : 0);
			view.setRepoIds(cfg.getRepoIds() != null ? cfg.getRepoIds() : new ArrayList<>());

			List<ScheduleExamBinding> itemBindings = bindingByItem.getOrDefault(item.getId(), Collections.emptyList());
			List<StudentLessonExamView> examViews = new ArrayList<>();
			for (ScheduleExamBinding b : itemBindings) {
				StudentLessonExamView ev = new StudentLessonExamView();
				ev.setProjectId(b.getProjectId());
				ev.setProjectName(projectNames.get(b.getProjectId()));
				ev.setClassId(b.getClassId());
				ev.setDispatchStatus(b.getDispatchStatus());
				ev.setExamStartAt(b.getExamStartAt());
				ev.setExamEndAt(b.getExamEndAt());
				if ("PENDING".equals(b.getDispatchStatus())) {
					ev.setExamStatus("NOT_STARTED");
					ev.setAttemptCount(0);
				}
				else {
					ev.setSessionId(b.getSessionId());
					ClassResource res = b.getClassResourceId() != null ? resourceMap.get(b.getClassResourceId())
							: null;
					StudentExamProgressView progress = progressByBinding.get(b.getId());
					ev.setAttemptCount(progress != null ? progress.getAttemptCount() : 0);
					ev.setBestScore(progress != null ? progress.getBestScore() : null);
					ev.setLatestAnswerId(progress != null ? progress.getLatestAnswerId() : null);
					if (res != null && !Objects.equals(res.getStatus(), 1)) {
						ev.setExamStatus("ENDED");
					}
					else if (progress != null && progress.getAttemptCount() > 0) {
						ev.setExamStatus("SUBMITTED");
					}
					else if (b.getExamStartAt() != null && now.before(b.getExamStartAt())) {
						ev.setExamStatus("NOT_STARTED");
					}
					else if (b.getExamEndAt() != null && now.after(b.getExamEndAt())) {
						ev.setExamStatus("ENDED");
					}
					else {
						ev.setExamStatus("OPEN");
					}
				}
				examViews.add(ev);
			}
			view.setExams(examViews);
			result.add(view);
		}
		return result;
	}

	private ScheduleItemConfig parseConfig(String json) {
		if (StringUtils.isBlank(json)) {
			return new ScheduleItemConfig();
		}
		try {
			ScheduleItemConfig cfg = objectMapper.readValue(json, ScheduleItemConfig.class);
			return cfg != null ? cfg : new ScheduleItemConfig();
		}
		catch (Exception ignored) {
			return new ScheduleItemConfig();
		}
	}

}
