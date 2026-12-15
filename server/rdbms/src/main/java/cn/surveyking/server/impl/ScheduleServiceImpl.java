// 班级课表与排课引擎服务实现。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.NanoIdUtils;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.ClassSchedulePublishRequest;
import cn.surveyking.server.domain.dto.ClassScheduleSaveRequest;
import cn.surveyking.server.domain.dto.ClassScheduleView;
import cn.surveyking.server.domain.dto.ScheduleBatchResultView;
import cn.surveyking.server.domain.dto.ScheduleConflictCheckRequest;
import cn.surveyking.server.domain.dto.ScheduleConflictView;
import cn.surveyking.server.domain.dto.ScheduleImportResultView;
import cn.surveyking.server.domain.dto.ScheduleItemBatchRequest;
import cn.surveyking.server.domain.dto.ScheduleItemConfig;
import cn.surveyking.server.domain.dto.ScheduleItemQuery;
import cn.surveyking.server.domain.dto.ScheduleItemSaveRequest;
import cn.surveyking.server.domain.dto.ScheduleItemSaveResultView;
import cn.surveyking.server.domain.dto.ScheduleItemStatusRequest;
import cn.surveyking.server.domain.dto.ScheduleItemView;
import cn.surveyking.server.domain.dto.ClassResourceSetting;
import cn.surveyking.server.domain.model.ClassPartner;
import cn.surveyking.server.domain.model.ClassResource;
import cn.surveyking.server.domain.model.ClassSchedule;
import cn.surveyking.server.domain.model.Course;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.ScheduleExamBinding;
import cn.surveyking.server.domain.model.ScheduleItem;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.mapper.ClassPartnerMapper;
import cn.surveyking.server.mapper.ClassResourceMapper;
import cn.surveyking.server.mapper.ClassScheduleMapper;
import cn.surveyking.server.mapper.CourseMapper;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.mapper.ScheduleExamBindingMapper;
import cn.surveyking.server.mapper.ScheduleItemMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.RepoService;
import cn.surveyking.server.service.ScheduleExamGateway;
import cn.surveyking.server.service.ScheduleService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.BeanUtils;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ScheduleServiceImpl implements ScheduleService {

	private static final Pattern HH_MM_PATTERN = Pattern.compile("^([01]\\d|2[0-3]):[0-5]\\d$");

	private final ClassScheduleMapper classScheduleMapper;

	private final ScheduleItemMapper scheduleItemMapper;

	private final ScheduleExamBindingMapper bindingMapper;

	private final CourseMapper courseMapper;

	private final DeptMapper deptMapper;

	private final UserMapper userMapper;

	private final ClassPartnerMapper classPartnerMapper;

	private final FileMapper fileMapper;

	private final FilePermissionEvaluator filePermissionEvaluator;

	private final ClassResourceMapper classResourceMapper;

	private final RepoService repoService;

	private final SchedulePermissionEvaluator permissionEvaluator;

	private final ScheduleImportService scheduleImportService;

	private final ScheduleExamGateway examGateway;

	private final ObjectMapper objectMapper;

	@Override
	public List<ClassScheduleView> listClassSchedules(String classId) {
		String userId = SecurityContextUtils.getUserId();
		LambdaQueryWrapper<ClassSchedule> wrapper = Wrappers.<ClassSchedule>lambdaQuery()
			.orderByDesc(ClassSchedule::getStartDate)
			.orderByDesc(ClassSchedule::getCreateAt);
		if (StringUtils.isNotBlank(classId)) {
			String trimmedClassId = classId.trim();
			if (!permissionEvaluator.canViewClassSchedule(userId, trimmedClassId)) {
				throw new AccessDeniedException("无权查看该班级课表");
			}
			wrapper.eq(ClassSchedule::getClassId, trimmedClassId);
		}
		List<ClassSchedule> list = classScheduleMapper.selectList(wrapper).stream()
			.filter(s -> permissionEvaluator.canViewClassSchedule(userId, s.getClassId()))
			.collect(Collectors.toList());
		if (list.isEmpty()) {
			return Collections.emptyList();
		}
		Set<String> classIds = list.stream().map(ClassSchedule::getClassId).collect(Collectors.toSet());
		Map<String, String> classNames = deptMapper.selectByIds(classIds).stream()
			.collect(Collectors.toMap(Dept::getId, Dept::getName, (a, b) -> a));
		Set<String> scheduleIds = list.stream().map(ClassSchedule::getId).collect(Collectors.toSet());
		Map<String, Long> itemCounts = scheduleItemMapper
			.selectList(Wrappers.<ScheduleItem>lambdaQuery().in(ScheduleItem::getScheduleId, scheduleIds))
			.stream()
			.collect(Collectors.groupingBy(ScheduleItem::getScheduleId, Collectors.counting()));
		return list.stream().map(s -> {
			ClassScheduleView view = new ClassScheduleView();
			BeanUtils.copyProperties(s, view);
			view.setClassName(classNames.get(s.getClassId()));
			view.setItemCount(itemCounts.getOrDefault(s.getId(), 0L).intValue());
			view.setCanManage(permissionEvaluator.canManageClassSchedule(userId, s.getClassId()));
			return view;
		}).collect(Collectors.toList());
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public ClassScheduleView saveClassSchedule(ClassScheduleSaveRequest request) {
		String userId = SecurityContextUtils.getUserId();
		if (!permissionEvaluator.canManageClassSchedule(userId, request.getClassId().trim())) {
			throw new AccessDeniedException("无权管理该班级课表");
		}
		if (request.getStartDate().isAfter(request.getEndDate())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课表开始日期不能晚于结束日期");
		}
		Dept dept = deptMapper.selectById(request.getClassId().trim());
		if (dept == null || !Dept.TYPE_CLASS.equals(dept.getDeptType())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "目标班级不存在");
		}
		ClassSchedule entity;
		String previousClassId = null;
		if (StringUtils.isNotBlank(request.getId())) {
			entity = classScheduleMapper.selectById(request.getId().trim());
			if (entity == null) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "课表不存在");
			}
			if (!permissionEvaluator.canManageClassSchedule(userId, entity.getClassId())) {
				throw new AccessDeniedException("无权修改该班级课表");
			}
			previousClassId = entity.getClassId();
		}
		else {
			entity = new ClassSchedule();
			entity.setStatus("DRAFT");
		}
		String targetClassId = request.getClassId().trim();
		entity.setClassId(targetClassId);
		entity.setName(request.getName().trim());
		entity.setTerm(StringUtils.trimToNull(request.getTerm()));
		entity.setStartDate(request.getStartDate());
		entity.setEndDate(request.getEndDate());
		if (StringUtils.isNotBlank(entity.getId())) {
			classScheduleMapper.updateById(entity);
			if (previousClassId != null && !Objects.equals(previousClassId, targetClassId)) {
				List<ScheduleItem> childItems = scheduleItemMapper.selectList(
						Wrappers.<ScheduleItem>lambdaQuery().select(ScheduleItem::getId)
								.eq(ScheduleItem::getScheduleId, entity.getId()));
				scheduleItemMapper.update(null, Wrappers.<ScheduleItem>lambdaUpdate()
						.eq(ScheduleItem::getScheduleId, entity.getId())
						.set(ScheduleItem::getClassId, targetClassId));
				if (!childItems.isEmpty()) {
					List<String> itemIds = childItems.stream().map(ScheduleItem::getId).collect(Collectors.toList());
					bindingMapper.update(null, Wrappers.<ScheduleExamBinding>lambdaUpdate()
							.in(ScheduleExamBinding::getScheduleItemId, itemIds)
							.set(ScheduleExamBinding::getClassId, targetClassId));
				}
				syncScheduleClassRepos(previousClassId, userId);
				syncScheduleClassRepos(targetClassId, userId);
			}
		}
		else {
			classScheduleMapper.insert(entity);
		}
		ClassScheduleView view = new ClassScheduleView();
		BeanUtils.copyProperties(entity, view);
		view.setClassName(dept.getName());
		view.setCanManage(true);
		view.setItemCount(0);
		return view;
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public ClassScheduleView publishClassSchedule(ClassSchedulePublishRequest request) {
		ClassSchedule entity = requireClassSchedule(request.getId());
		String userId = SecurityContextUtils.getUserId();
		if (!permissionEvaluator.canManageClassSchedule(userId, entity.getClassId())) {
			throw new AccessDeniedException("无权发布或归档该班级课表");
		}
		String status = request.getStatus().trim().toUpperCase();
		if (!"DRAFT".equals(status) && !"PUBLISHED".equals(status) && !"ARCHIVED".equals(status)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "不支持的课表状态：" + status);
		}
		entity.setStatus(status);
		if ("PUBLISHED".equals(status)) {
			entity.setPublishedAt(new Date());
			entity.setPublishedBy(userId);
		}
		classScheduleMapper.updateById(entity);
		syncScheduleClassRepos(entity.getClassId(), userId);
		Dept dept = deptMapper.selectById(entity.getClassId());
		ClassScheduleView view = new ClassScheduleView();
		BeanUtils.copyProperties(entity, view);
		view.setClassName(dept != null ? dept.getName() : null);
		view.setCanManage(true);
		return view;
	}

	@Override
	public List<ScheduleItemView> listItems(ScheduleItemQuery query) {
		ScheduleItemQuery effective = query == null ? new ScheduleItemQuery() : query;
		String userId = SecurityContextUtils.getUserId();
		String mode = StringUtils.isBlank(effective.getViewMode()) ? "MY"
				: effective.getViewMode().trim().toUpperCase();

		LambdaQueryWrapper<ScheduleItem> wrapper = Wrappers.<ScheduleItem>lambdaQuery()
			.orderByAsc(ScheduleItem::getLessonDate)
			.orderByAsc(ScheduleItem::getStartAt);

		if ("CLASS".equals(mode)) {
			String classId = StringUtils.trimToNull(effective.getClassId());
			if (classId == null && StringUtils.isNotBlank(effective.getScheduleId())) {
				ClassSchedule cs = classScheduleMapper.selectById(effective.getScheduleId().trim());
				classId = cs == null ? null : cs.getClassId();
			}
			if (classId == null) {
				return Collections.emptyList();
			}
			if (!permissionEvaluator.canViewClassSchedule(userId, classId)) {
				throw new AccessDeniedException("无权查看该班级课表");
			}
			wrapper.eq(ScheduleItem::getClassId, classId);
		}
		else if ("TEACHER".equals(mode)) {
			String targetTeacherId = StringUtils.trimToNull(effective.getTeacherId());
			if (targetTeacherId == null) {
				return Collections.emptyList();
			}
			if (!Objects.equals(targetTeacherId, userId) && !SecurityContextUtils.isAdmin()
					&& !SecurityContextUtils.hasAuthority("class:grant")
					&& !SecurityContextUtils.hasAuthority("schedule:manage")) {
				throw new AccessDeniedException("无权查看其他老师课表");
			}
			wrapper.eq(ScheduleItem::getTeacherId, targetTeacherId);
		}
		else {
			wrapper.eq(ScheduleItem::getTeacherId, userId);
		}

		if (StringUtils.isNotBlank(effective.getScheduleId())) {
			wrapper.eq(ScheduleItem::getScheduleId, effective.getScheduleId().trim());
		}
		if (StringUtils.isNotBlank(effective.getStartDate())) {
			wrapper.ge(ScheduleItem::getLessonDate, LocalDate.parse(effective.getStartDate().trim()));
		}
		if (StringUtils.isNotBlank(effective.getEndDate())) {
			wrapper.le(ScheduleItem::getLessonDate, LocalDate.parse(effective.getEndDate().trim()));
		}

		List<ScheduleItem> items = scheduleItemMapper.selectList(wrapper);
		boolean isGlobalScheduleViewer = SecurityContextUtils.isAdmin()
				|| SecurityContextUtils.hasAuthority("class:grant")
				|| SecurityContextUtils.hasAuthority("schedule:manage");
		if (!isGlobalScheduleViewer && !"CLASS".equals(mode)) {
			items = items.stream()
					.filter(item -> permissionEvaluator.canViewClassSchedule(userId, item.getClassId()))
					.collect(Collectors.toList());
		}
		return toItemViews(items, userId);
	}

	@Override
	public List<ScheduleConflictView> checkConflicts(ScheduleConflictCheckRequest request) {
		if (request == null || request.getStartAt() == null || request.getEndAt() == null) {
			return Collections.emptyList();
		}
		String classId = StringUtils.trimToNull(request.getClassId());
		if (classId == null && StringUtils.isNotBlank(request.getScheduleId())) {
			ClassSchedule cs = classScheduleMapper.selectById(request.getScheduleId().trim());
			classId = cs != null ? cs.getClassId() : null;
		}
		String userId = SecurityContextUtils.getUserId();
		if (classId != null && !permissionEvaluator.canViewClassSchedule(userId, classId)) {
			throw new AccessDeniedException("无权检查该班级排课冲突");
		}
		List<ScheduleConflictView> conflicts = detectConflicts(request.getExcludeItemId(), classId,
				StringUtils.trimToNull(request.getTeacherId()), request.getStartAt(), request.getEndAt(),
				Boolean.TRUE.equals(request.getAllowTeacherOverlap()));
		boolean isGlobalScheduleViewer = SecurityContextUtils.isAdmin()
				|| SecurityContextUtils.hasAuthority("class:grant")
				|| SecurityContextUtils.hasAuthority("schedule:manage");
		if (!isGlobalScheduleViewer) {
			for (ScheduleConflictView c : conflicts) {
				if (StringUtils.isNotBlank(c.getConflictItemId())) {
					ScheduleItem conflictItem = scheduleItemMapper.selectById(c.getConflictItemId());
					if (conflictItem != null && !permissionEvaluator.canViewClassSchedule(userId, conflictItem.getClassId())) {
						c.setConflictItemId(null);
						c.setMessage("教师在该时段已有其他排课占用");
					}
				}
			}
		}
		return conflicts;
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public ScheduleItemSaveResultView saveItem(ScheduleItemSaveRequest request) {
		String userId = SecurityContextUtils.getUserId();
		ClassSchedule schedule = requireClassSchedule(request.getScheduleId());
		ScheduleItem existing = StringUtils.isNotBlank(request.getId())
				? scheduleItemMapper.selectById(request.getId().trim()) : null;
		if (StringUtils.isNotBlank(request.getId()) && existing == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课次不存在");
		}
		if (existing != null && (!Objects.equals(existing.getScheduleId(), schedule.getId())
				|| !Objects.equals(existing.getClassId(), schedule.getClassId()))) {
			throw new AccessDeniedException("禁止跨课表或跨班级修改课次");
		}
		assertReadableConfigFiles(request.getConfig());
		assertManageableConfigRepos(request.getConfig());
		if (request.getStartAt().compareTo(request.getEndAt()) >= 0) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "上课开始时间必须早于下课结束时间");
		}

		boolean canManageClass = permissionEvaluator.canManageClassSchedule(userId, schedule.getClassId());
		int rescheduledCount = 0;

		if (existing != null && !canManageClass) {
			if (!permissionEvaluator.canManageItemContent(userId, existing)) {
				throw new AccessDeniedException("无权修改该课次");
			}
			assertContentOnlyUpdate(existing, request);
			existing.setLessonTitle(StringUtils.trimToNull(request.getLessonTitle()));
			existing.setConfigJson(serializeConfig(request.getConfig()));
			scheduleItemMapper.updateById(existing);
		}
		else {
			if (!canManageClass) {
				throw new AccessDeniedException("无权排课或调整该班级课次");
			}
			String newTeacherId = StringUtils.trimToNull(request.getTeacherId());
			boolean teacherChanged = existing == null ? newTeacherId != null
					: !Objects.equals(newTeacherId, existing.getTeacherId());
			if (teacherChanged && newTeacherId != null) {
				if (!permissionEvaluator.canAssignTeacher(userId, schedule.getClassId())) {
					throw new AccessDeniedException("无权给该班级指派授课老师");
				}
				permissionEvaluator.validateAssignableTeacher(newTeacherId);
			}
			boolean allowOverlap = request.getConfig() != null
					&& Boolean.TRUE.equals(request.getConfig().getAllowTeacherOverlap());
			List<ScheduleConflictView> conflicts = detectConflicts(existing != null ? existing.getId() : null,
					schedule.getClassId(), newTeacherId, request.getStartAt(), request.getEndAt(), allowOverlap);
			if (!conflicts.isEmpty()) {
				throw new ErrorCodeException(ErrorCode.ValidationError, conflicts.get(0).getMessage());
			}
			Course course = courseMapper.selectById(request.getCourseId().trim());
			if (course == null) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "所选课程不存在");
			}

			boolean timeChanged = existing != null && (!Objects.equals(existing.getStartAt(), request.getStartAt())
					|| !Objects.equals(existing.getEndAt(), request.getEndAt()));
			ScheduleItem target = existing != null ? existing : new ScheduleItem();
			target.setScheduleId(schedule.getId());
			target.setClassId(schedule.getClassId());
			target.setCourseId(course.getId());
			target.setTeacherId(newTeacherId);
			target.setLessonTitle(StringUtils.trimToNull(request.getLessonTitle()));
			LocalDate date = LocalDate.parse(request.getLessonDate().trim());
			target.setLessonDate(date);
			target.setDayOfWeek(date.getDayOfWeek().getValue());
			target.setPeriodNo(request.getPeriodNo());
			target.setStartAt(request.getStartAt());
			target.setEndAt(request.getEndAt());
			target.setLocation(StringUtils.trimToNull(request.getLocation()));
			target.setConfigJson(serializeConfig(request.getConfig()));
			if (existing == null) {
				target.setStatus("NORMAL");
				scheduleItemMapper.insert(target);
			}
			else {
				if (timeChanged && !"CANCELLED".equals(existing.getStatus())) {
					target.setStatus("RESCHEDULED");
				}
				scheduleItemMapper.updateById(target);
				if (timeChanged) {
					rescheduledCount = recalculateRelativeBindings(target);
				}
			}
			if (newTeacherId != null) {
				ensureTeacherReadOnlyClassPartner(schedule.getClassId(), newTeacherId);
			}
			existing = target;
		}

		syncScheduleClassRepos(schedule.getClassId(), userId);
		ScheduleItemSaveResultView result = new ScheduleItemSaveResultView();
		result.setItem(toItemViews(Collections.singletonList(existing), userId).get(0));
		result.setRescheduledExamCount(rescheduledCount);
		return result;
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public ScheduleBatchResultView batchCreateItems(ScheduleItemBatchRequest request) {
		String userId = SecurityContextUtils.getUserId();
		ClassSchedule schedule = requireClassSchedule(request.getScheduleId());
		if (!permissionEvaluator.canManageClassSchedule(userId, schedule.getClassId())) {
			throw new AccessDeniedException("无权批量排课");
		}
		String teacherId = StringUtils.trimToNull(request.getTeacherId());
		if (teacherId != null) {
			if (!permissionEvaluator.canAssignTeacher(userId, schedule.getClassId())) {
				throw new AccessDeniedException("无权给该班级指派授课老师");
			}
			permissionEvaluator.validateAssignableTeacher(teacherId);
		}
		Course course = courseMapper.selectById(request.getCourseId().trim());
		if (course == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "所选课程不存在");
		}

		LocalDate startDate = LocalDate.parse(request.getStartDate().trim());
		LocalDate endDate = LocalDate.parse(request.getEndDate().trim());
		if (startDate.isAfter(endDate)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "开始日期不能晚于结束日期");
		}
		String startTimeStr = request.getStartTime().trim();
		String endTimeStr = request.getEndTime().trim();
		if (!HH_MM_PATTERN.matcher(startTimeStr).matches() || !HH_MM_PATTERN.matcher(endTimeStr).matches()
				|| startTimeStr.compareTo(endTimeStr) >= 0) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "上课时间格式无效或开始时间不早于结束时间");
		}
		LocalTime startTime = LocalTime.parse(startTimeStr);
		LocalTime endTime = LocalTime.parse(endTimeStr);

		ScheduleBatchResultView result = new ScheduleBatchResultView();
		boolean allowOverlap = Boolean.TRUE.equals(request.getAllowTeacherOverlap());
		boolean skipConflicts = Boolean.TRUE.equals(request.getSkipConflicts());
		ScheduleItemConfig baseConfig = new ScheduleItemConfig();
		baseConfig.setAllowTeacherOverlap(allowOverlap);
		if (StringUtils.isNotBlank(course.getDefaultRepoId())) {
			baseConfig.setRepoIds(Collections.singletonList(course.getDefaultRepoId()));
			baseConfig.setRepoAccessMode("LESSON_DAY");
		}
		String configJson = serializeConfig(baseConfig);

		int seq = 0;
		for (LocalDate cur = startDate; !cur.isAfter(endDate); cur = cur.plusDays(1)) {
			int dow = cur.getDayOfWeek().getValue();
			if (!request.getDaysOfWeek().contains(dow)) {
				continue;
			}
			Date startAt = Date.from(LocalDateTime.of(cur, startTime).atZone(ZoneId.systemDefault()).toInstant());
			Date endAt = Date.from(LocalDateTime.of(cur, endTime).atZone(ZoneId.systemDefault()).toInstant());
			List<ScheduleConflictView> conflicts = detectConflicts(null, schedule.getClassId(), teacherId, startAt,
					endAt, allowOverlap);
			if (!conflicts.isEmpty()) {
				if (skipConflicts) {
					result.getSkippedConflicts().addAll(conflicts);
					continue;
				}
				throw new ErrorCodeException(ErrorCode.ValidationError, conflicts.get(0).getMessage());
			}
			seq++;
			ScheduleItem item = new ScheduleItem();
			item.setScheduleId(schedule.getId());
			item.setClassId(schedule.getClassId());
			item.setCourseId(course.getId());
			item.setTeacherId(teacherId);
			item.setLessonTitle(formatBatchTitle(request.getLessonTitlePrefix(), seq));
			item.setLessonDate(cur);
			item.setDayOfWeek(dow);
			item.setPeriodNo(request.getPeriodNo());
			item.setStartAt(startAt);
			item.setEndAt(endAt);
			item.setLocation(StringUtils.trimToNull(request.getLocation()));
			item.setStatus("NORMAL");
			item.setConfigJson(configJson);
			scheduleItemMapper.insert(item);
			result.setCreatedCount(result.getCreatedCount() + 1);
		}
		if (result.getCreatedCount() > 0 && teacherId != null) {
			ensureTeacherReadOnlyClassPartner(schedule.getClassId(), teacherId);
		}
		syncScheduleClassRepos(schedule.getClassId(), userId);
		return result;
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public ScheduleItemSaveResultView updateItemStatus(ScheduleItemStatusRequest request) {
		ScheduleItem item = requireScheduleItem(request.getId());
		String userId = SecurityContextUtils.getUserId();
		if (!permissionEvaluator.canManageClassSchedule(userId, item.getClassId())) {
			throw new AccessDeniedException("无权变更课次状态");
		}
		String status = request.getStatus().trim().toUpperCase();
		if (!"NORMAL".equals(status) && !"CANCELLED".equals(status)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "仅支持 NORMAL 或 CANCELLED 状态");
		}
		item.setStatus(status);
		scheduleItemMapper.updateById(item);

		int dispatchedWarning = 0;
		if ("CANCELLED".equals(status)) {
			cancelPendingBindings(item.getId(), "关联课次已停课");
			Long count = bindingMapper.selectCount(Wrappers.<ScheduleExamBinding>lambdaQuery()
				.eq(ScheduleExamBinding::getScheduleItemId, item.getId())
				.eq(ScheduleExamBinding::getDispatchStatus, "DISPATCHED"));
			dispatchedWarning = count == null ? 0 : count.intValue();
		}

		syncScheduleClassRepos(item.getClassId(), userId);
		ScheduleItemSaveResultView result = new ScheduleItemSaveResultView();
		result.setItem(toItemViews(Collections.singletonList(item), userId).get(0));
		result.setDispatchedExamWarningCount(dispatchedWarning);
		return result;
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public void deleteItem(String id) {
		ScheduleItem item = requireScheduleItem(id);
		String userId = SecurityContextUtils.getUserId();
		if (!permissionEvaluator.canManageClassSchedule(userId, item.getClassId())) {
			throw new AccessDeniedException("无权删除该课次");
		}
		List<ScheduleExamBinding> bindings = bindingMapper.selectList(
				Wrappers.<ScheduleExamBinding>lambdaQuery().eq(ScheduleExamBinding::getScheduleItemId, item.getId()));
		for (ScheduleExamBinding binding : bindings) {
			if ("DISPATCHED".equals(binding.getDispatchStatus())) {
				examGateway.closeDispatchedExam(binding);
			}
		}
		cancelPendingBindings(item.getId(), "关联课次已删除");
		bindingMapper.delete(
				Wrappers.<ScheduleExamBinding>lambdaQuery().eq(ScheduleExamBinding::getScheduleItemId, item.getId()));
		scheduleItemMapper.deleteById(item.getId());
		syncScheduleClassRepos(item.getClassId(), userId);
	}

	@Override
	public byte[] buildImportTemplate() {
		return scheduleImportService.buildImportTemplate();
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public ScheduleImportResultView importItems(String scheduleId, MultipartFile file, String conflictPolicy,
			boolean autoCreateCourse) {
		return scheduleImportService.importItems(scheduleId, file, conflictPolicy, autoCreateCourse, this::saveItem);
	}

	private void ensureTeacherReadOnlyClassPartner(String classId, String teacherId) {
		Long exists = classPartnerMapper.selectCount(Wrappers.<ClassPartner>lambdaQuery()
			.eq(ClassPartner::getDeptId, classId)
			.eq(ClassPartner::getUserId, teacherId));
		if (exists == null || exists == 0) {
			ClassPartner partner = new ClassPartner();
			partner.setDeptId(classId);
			partner.setUserId(teacherId);
			partner.setAccessLevel(ClassServiceImpl.ACCESS_READ_ONLY);
			classPartnerMapper.insert(partner);
		}
	}

	private List<ScheduleConflictView> detectConflicts(String excludeItemId, String classId, String teacherId,
			Date startAt, Date endAt, boolean allowTeacherOverlap) {
		if (StringUtils.isBlank(classId) && StringUtils.isBlank(teacherId)) {
			return Collections.emptyList();
		}
		LambdaQueryWrapper<ScheduleItem> wrapper = Wrappers.<ScheduleItem>lambdaQuery()
			.ne(ScheduleItem::getStatus, "CANCELLED")
			.lt(ScheduleItem::getStartAt, endAt)
			.gt(ScheduleItem::getEndAt, startAt);
		if (StringUtils.isNotBlank(excludeItemId)) {
			wrapper.ne(ScheduleItem::getId, excludeItemId.trim());
		}
		wrapper.and(w -> {
			boolean hasCond = false;
			if (StringUtils.isNotBlank(classId)) {
				w.eq(ScheduleItem::getClassId, classId);
				hasCond = true;
			}
			if (StringUtils.isNotBlank(teacherId) && !allowTeacherOverlap) {
				if (hasCond) {
					w.or().eq(ScheduleItem::getTeacherId, teacherId);
				}
				else {
					w.eq(ScheduleItem::getTeacherId, teacherId);
				}
			}
		});
		List<ScheduleItem> overlaps = scheduleItemMapper.selectList(wrapper);
		if (overlaps.isEmpty()) {
			return Collections.emptyList();
		}
		Set<String> courseIds = overlaps.stream().map(ScheduleItem::getCourseId).collect(Collectors.toSet());
		Map<String, String> courseNames = courseMapper.selectByIds(courseIds).stream()
			.collect(Collectors.toMap(Course::getId, Course::getName, (a, b) -> a));
		Set<String> classIds = overlaps.stream().map(ScheduleItem::getClassId).collect(Collectors.toSet());
		Map<String, String> classNames = deptMapper.selectByIds(classIds).stream()
			.collect(Collectors.toMap(Dept::getId, Dept::getName, (a, b) -> a));
		Set<String> teacherIds = overlaps.stream()
			.map(ScheduleItem::getTeacherId)
			.filter(StringUtils::isNotBlank)
			.collect(Collectors.toSet());
		Map<String, String> teacherNames = teacherIds.isEmpty() ? Collections.emptyMap()
				: userMapper.selectByIds(teacherIds).stream()
					.collect(Collectors.toMap(User::getId, User::getName, (a, b) -> a));

		List<ScheduleConflictView> conflicts = new ArrayList<>();
		for (ScheduleItem other : overlaps) {
			String cName = courseNames.getOrDefault(other.getCourseId(), "未知课程");
			String dName = classNames.getOrDefault(other.getClassId(), "未知班级");
			String tName = other.getTeacherId() != null ? teacherNames.getOrDefault(other.getTeacherId(), "未知老师") : "";
			if (StringUtils.isNotBlank(classId) && Objects.equals(other.getClassId(), classId)) {
				ScheduleConflictView view = buildConflictView("CLASS", other, cName, dName, tName);
				view.setMessage(String.format("班级时间冲突：%s 在 %s 已有「%s」", dName, other.getLessonDate(), cName));
				conflicts.add(view);
			}
			else if (StringUtils.isNotBlank(teacherId) && !allowTeacherOverlap
					&& Objects.equals(other.getTeacherId(), teacherId)) {
				ScheduleConflictView view = buildConflictView("TEACHER", other, cName, dName, tName);
				view.setMessage(
						String.format("老师时间冲突：%s 在 %s 的「%s」已有「%s」（如需合班请勾选合班授课）", tName, other.getLessonDate(), dName,
								cName));
				conflicts.add(view);
			}
		}
		return conflicts;
	}

	private ScheduleConflictView buildConflictView(String type, ScheduleItem other, String courseName, String className,
			String teacherName) {
		ScheduleConflictView view = new ScheduleConflictView();
		view.setType(type);
		view.setConflictItemId(other.getId());
		view.setLessonDate(other.getLessonDate() != null ? other.getLessonDate().toString() : null);
		view.setStartAt(other.getStartAt());
		view.setEndAt(other.getEndAt());
		view.setCourseName(courseName);
		view.setClassName(className);
		view.setTeacherName(teacherName);
		return view;
	}

	private void assertContentOnlyUpdate(ScheduleItem existing, ScheduleItemSaveRequest req) {
		boolean immutableChanged = !Objects.equals(existing.getScheduleId(), req.getScheduleId())
				|| !Objects.equals(existing.getCourseId(), req.getCourseId())
				|| !Objects.equals(StringUtils.trimToNull(existing.getTeacherId()),
						StringUtils.trimToNull(req.getTeacherId()))
				|| !Objects.equals(existing.getLessonDate() != null ? existing.getLessonDate().toString() : null,
						StringUtils.trimToNull(req.getLessonDate()))
				|| !Objects.equals(existing.getStartAt(), req.getStartAt())
				|| !Objects.equals(existing.getEndAt(), req.getEndAt())
				|| !Objects.equals(StringUtils.trimToNull(existing.getLocation()),
						StringUtils.trimToNull(req.getLocation()));
		if (immutableChanged) {
			throw new AccessDeniedException("任课老师仅可维护本节课主题与学习资料，不能调整时间或更换老师");
		}
	}

	private int recalculateRelativeBindings(ScheduleItem item) {
		List<ScheduleExamBinding> pending = bindingMapper.selectList(Wrappers.<ScheduleExamBinding>lambdaQuery()
			.eq(ScheduleExamBinding::getScheduleItemId, item.getId())
			.eq(ScheduleExamBinding::getDispatchStatus, "PENDING")
			.eq(ScheduleExamBinding::getDispatchMode, "RELATIVE_TO_LESSON"));
		int count = 0;
		for (ScheduleExamBinding binding : pending) {
			Date newTrigger = computeRelativeTriggerAt(item, binding.getRelativeAnchor(), binding.getOffsetMinutes());
			if (newTrigger != null) {
				binding.setTriggerAt(newTrigger);
				bindingMapper.updateById(binding);
				count++;
			}
		}
		return count;
	}

	/** 计算相对课次时间的触发时刻，供排课调课与发卷引擎共用 */
	public static Date computeRelativeTriggerAt(ScheduleItem item, String anchor, Integer offsetMinutes) {
		if (item == null) {
			return null;
		}
		long offsetMs = Math.max(offsetMinutes == null ? 0 : offsetMinutes, 0) * 60_000L;
		if ("BEFORE_START".equals(anchor) && item.getStartAt() != null) {
			return new Date(item.getStartAt().getTime() - offsetMs);
		}
		if ("BEFORE_END".equals(anchor) && item.getEndAt() != null) {
			return new Date(item.getEndAt().getTime() - offsetMs);
		}
		if ("AFTER_END".equals(anchor) && item.getEndAt() != null) {
			return new Date(item.getEndAt().getTime() + offsetMs);
		}
		return null;
	}

	private void cancelPendingBindings(String scheduleItemId, String reason) {
		bindingMapper.update(null,
				Wrappers.<ScheduleExamBinding>lambdaUpdate()
					.eq(ScheduleExamBinding::getScheduleItemId, scheduleItemId)
					.eq(ScheduleExamBinding::getDispatchStatus, "PENDING")
					.set(ScheduleExamBinding::getDispatchStatus, "CANCELLED")
					.set(ScheduleExamBinding::getErrorMsg, reason));
	}

	private List<ScheduleItemView> toItemViews(List<ScheduleItem> items, String userId) {
		if (items == null || items.isEmpty()) {
			return Collections.emptyList();
		}
		Set<String> scheduleIds = items.stream().map(ScheduleItem::getScheduleId).collect(Collectors.toSet());
		Map<String, String> scheduleStatusMap = classScheduleMapper.selectByIds(scheduleIds).stream()
			.collect(Collectors.toMap(ClassSchedule::getId, ClassSchedule::getStatus, (a, b) -> a));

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
		List<ScheduleExamBinding> bindings = bindingMapper
			.selectList(Wrappers.<ScheduleExamBinding>lambdaQuery().in(ScheduleExamBinding::getScheduleItemId, itemIds));
		Map<String, Integer> examCountMap = new HashMap<>();
		Map<String, Integer> pendingCountMap = new HashMap<>();
		for (ScheduleExamBinding b : bindings) {
			if (!"CANCELLED".equals(b.getDispatchStatus())) {
				examCountMap.merge(b.getScheduleItemId(), 1, Integer::sum);
			}
			if ("PENDING".equals(b.getDispatchStatus())) {
				pendingCountMap.merge(b.getScheduleItemId(), 1, Integer::sum);
			}
		}

		return items.stream().map(item -> {
			ScheduleItemView view = new ScheduleItemView();
			BeanUtils.copyProperties(item, view);
			view.setLessonDate(item.getLessonDate() != null ? item.getLessonDate().toString() : null);
			view.setScheduleStatus(scheduleStatusMap.get(item.getScheduleId()));
			view.setClassName(classNames.get(item.getClassId()));
			Course c = courseMap.get(item.getCourseId());
			if (c != null) {
				view.setCourseName(c.getName());
				view.setCourseCategory(c.getCategory());
			}
			view.setTeacherName(item.getTeacherId() != null ? teacherNames.get(item.getTeacherId()) : null);
			view.setConfig(parseConfig(item.getConfigJson()));
			view.setCanEdit(permissionEvaluator.canManageClassSchedule(userId, item.getClassId()));
			view.setCanEditContent(permissionEvaluator.canManageItemContent(userId, item));
			view.setCanDispatchExam(permissionEvaluator.canDispatchExamForItem(userId, item));
			view.setExamCount(examCountMap.getOrDefault(item.getId(), 0));
			view.setPendingExamCount(pendingCountMap.getOrDefault(item.getId(), 0));
			return view;
		}).collect(Collectors.toList());
	}

	private String formatBatchTitle(String prefix, int seq) {
		if (StringUtils.isBlank(prefix)) {
			return "第" + seq + "讲";
		}
		return prefix.contains("{n}") ? prefix.replace("{n}", String.valueOf(seq)) : prefix + " 第" + seq + "讲";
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

	private void assertReadableConfigFiles(ScheduleItemConfig config) {
		if (config == null || org.springframework.util.CollectionUtils.isEmpty(config.getFileIds())) {
			return;
		}
		List<String> fileIds = config.getFileIds().stream().filter(StringUtils::isNotBlank).distinct()
				.collect(Collectors.toList());
		if (fileIds.isEmpty()) {
			return;
		}
		List<File> files = fileMapper.selectBatchIds(fileIds);
		Map<String, File> byId = files.stream()
				.filter(f -> f != null && !Integer.valueOf(1).equals(f.getDeleted()))
				.collect(Collectors.toMap(File::getId, f -> f, (a, b) -> a));
		for (String fileId : fileIds) {
			File file = byId.get(fileId);
			if (file == null || !filePermissionEvaluator.canRead(file)) {
				throw new AccessDeniedException("无权引用或访问指定的课程资料文件");
			}
		}
	}

	private void assertManageableConfigRepos(ScheduleItemConfig config) {
		if (config == null || org.springframework.util.CollectionUtils.isEmpty(config.getRepoIds())) {
			return;
		}
		List<String> repoIds = config.getRepoIds().stream().filter(StringUtils::isNotBlank).distinct()
				.collect(Collectors.toList());
		for (String repoId : repoIds) {
			try {
				if (repoService.getRpo(repoId) == null) {
					throw new AccessDeniedException("无权引用或分配指定的题库");
				}
			}
			catch (AccessDeniedException e) {
				throw new AccessDeniedException("无权引用或分配指定的题库");
			}
		}
	}

	/** 将班级已发布课表中的配套题库聚合同步到 t_class_resource（保留 MANUAL 手动分配不变） */
	private void syncScheduleClassRepos(String classId, String operatorId) {
		if (StringUtils.isBlank(classId)) {
			return;
		}
		List<ClassSchedule> published = classScheduleMapper.selectList(Wrappers.<ClassSchedule>lambdaQuery()
				.eq(ClassSchedule::getClassId, classId).eq(ClassSchedule::getStatus, "PUBLISHED"));
		Map<String, ScheduleItem> activeRepoItemMap = new HashMap<>();
		Map<String, String> activeRepoModeMap = new HashMap<>();
		if (!published.isEmpty()) {
			Set<String> scheduleIds = published.stream().map(ClassSchedule::getId).collect(Collectors.toSet());
			List<ScheduleItem> items = scheduleItemMapper.selectList(Wrappers.<ScheduleItem>lambdaQuery()
					.eq(ScheduleItem::getClassId, classId).in(ScheduleItem::getScheduleId, scheduleIds)
					.ne(ScheduleItem::getStatus, "CANCELLED"));
			for (ScheduleItem item : items) {
				ScheduleItemConfig cfg = parseConfig(item.getConfigJson());
				if (cfg.getRepoIds() == null) {
					continue;
				}
				String mode = StringUtils.isNotBlank(cfg.getRepoAccessMode()) ? cfg.getRepoAccessMode().trim()
						: "LESSON_DAY";
				for (String rid : cfg.getRepoIds()) {
					if (StringUtils.isBlank(rid)) {
						continue;
					}
					activeRepoItemMap.putIfAbsent(rid.trim(), item);
					activeRepoModeMap.putIfAbsent(rid.trim(), mode);
				}
			}
		}
		List<ClassResource> existingRows = classResourceMapper.selectList(Wrappers.<ClassResource>lambdaQuery()
				.eq(ClassResource::getClassId, classId).eq(ClassResource::getResourceType, ClassResource.TYPE_REPO));
		Map<String, ClassResource> existingByRepo = existingRows.stream()
				.collect(Collectors.toMap(ClassResource::getResourceId, r -> r, (a, b) -> a));

		for (Map.Entry<String, ScheduleItem> entry : activeRepoItemMap.entrySet()) {
			String repoId = entry.getKey();
			ScheduleItem item = entry.getValue();
			String mode = activeRepoModeMap.getOrDefault(repoId, "LESSON_DAY");
			ClassResource row = existingByRepo.get(repoId);
			ClassResourceSetting setting = new ClassResourceSetting();
			if (row != null && StringUtils.isNotBlank(row.getSettings())) {
				try {
					setting = objectMapper.readValue(row.getSettings(), ClassResourceSetting.class);
				}
				catch (Exception ignored) {
				}
			}
			if (row != null && !"SCHEDULE".equals(setting.getSource())) {
				continue;
			}
			setting.setSource("SCHEDULE");
			setting.setScheduleAccessMode(mode);
			setting.setScheduleItemId(item.getId());
			setting.setScheduleTitle(StringUtils.isNotBlank(item.getLessonTitle()) ? item.getLessonTitle() : "课表配套");
			setting.setLessonDate(item.getLessonDate() != null ? item.getLessonDate().toString() : null);
			String settingsJson = null;
			try {
				settingsJson = objectMapper.writeValueAsString(setting);
			}
			catch (Exception ignored) {
			}
			if (row == null) {
				ClassResource created = new ClassResource();
				created.setClassId(classId);
				created.setResourceType(ClassResource.TYPE_REPO);
				created.setResourceId(repoId);
				created.setShareToken(NanoIdUtils.randomNanoId(10));
				created.setStatus(1);
				created.setAssignedBy(operatorId);
				created.setSettings(settingsJson);
				classResourceMapper.insert(created);
			}
			else {
				row.setStatus(1);
				row.setSettings(settingsJson);
				classResourceMapper.updateById(row);
			}
		}

		for (ClassResource row : existingRows) {
			if (activeRepoItemMap.containsKey(row.getResourceId())) {
				continue;
			}
			ClassResourceSetting setting = new ClassResourceSetting();
			if (StringUtils.isNotBlank(row.getSettings())) {
				try {
					setting = objectMapper.readValue(row.getSettings(), ClassResourceSetting.class);
				}
				catch (Exception ignored) {
				}
			}
			if ("SCHEDULE".equals(setting.getSource()) && Integer.valueOf(1).equals(row.getStatus())) {
				row.setStatus(0);
				classResourceMapper.updateById(row);
			}
		}
	}

	private String serializeConfig(ScheduleItemConfig config) {
		if (config == null) {
			return null;
		}
		try {
			return objectMapper.writeValueAsString(config);
		}
		catch (Exception e) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课次配置序列化失败");
		}
	}

	private ClassSchedule requireClassSchedule(String id) {
		if (StringUtils.isBlank(id)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课表ID不能为空");
		}
		ClassSchedule schedule = classScheduleMapper.selectById(id.trim());
		if (schedule == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "班级课表不存在");
		}
		return schedule;
	}

	private ScheduleItem requireScheduleItem(String id) {
		if (StringUtils.isBlank(id)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课次ID不能为空");
		}
		ScheduleItem item = scheduleItemMapper.selectById(id.trim());
		if (item == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课次不存在");
		}
		return item;
	}

}
