// 课程目录与作息节次模板服务实现。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.CourseQuery;
import cn.surveyking.server.domain.dto.CourseRequest;
import cn.surveyking.server.domain.dto.CourseView;
import cn.surveyking.server.domain.dto.SchedulePeriodRequest;
import cn.surveyking.server.domain.dto.SchedulePeriodView;
import cn.surveyking.server.domain.model.Course;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.RepoPartner;
import cn.surveyking.server.domain.model.ScheduleItem;
import cn.surveyking.server.domain.model.SchedulePeriod;
import cn.surveyking.server.mapper.CourseMapper;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.RepoPartnerMapper;
import cn.surveyking.server.mapper.ScheduleItemMapper;
import cn.surveyking.server.mapper.SchedulePeriodMapper;
import cn.surveyking.server.service.CourseService;
import cn.surveyking.server.service.UserDeptScopeService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CourseServiceImpl implements CourseService {

	private static final Pattern HH_MM_PATTERN = Pattern.compile("^([01]\\d|2[0-3]):[0-5]\\d$");

	private final CourseMapper courseMapper;

	private final SchedulePeriodMapper schedulePeriodMapper;

	private final ScheduleItemMapper scheduleItemMapper;

	private final DeptMapper deptMapper;

	private final RepoMapper repoMapper;

	private final RepoPartnerMapper repoPartnerMapper;

	private final UserDeptScopeService userDeptScopeService;

	private final FileMapper fileMapper;

	private final FilePermissionEvaluator filePermissionEvaluator;

	@Override
	public PaginationResponse<CourseView> list(CourseQuery query) {
		CourseQuery effective = query == null ? new CourseQuery() : query;
		String currentUserId = SecurityContextUtils.getUserId();
		boolean isAdmin = SecurityContextUtils.isAdmin();
		Set<String> userDeptScope = isAdmin ? Collections.emptySet()
				: userDeptScopeService.resolveDeptScope(currentUserId);

		LambdaQueryWrapper<Course> wrapper = Wrappers.<Course>lambdaQuery();
		if (StringUtils.isNotBlank(effective.getKeyword())) {
			String kw = effective.getKeyword().trim();
			wrapper.and(w -> w.like(Course::getName, kw).or().like(Course::getCode, kw));
		}
		if (StringUtils.isNotBlank(effective.getCategory())) {
			wrapper.eq(Course::getCategory, effective.getCategory().trim());
		}
		if (!isAdmin) {
			wrapper.and(w -> {
				w.eq(Course::getShared, true).or().eq(Course::getCreateBy, currentUserId);
				if (!userDeptScope.isEmpty()) {
					w.or().in(Course::getOrgDeptId, userDeptScope);
				}
			});
		}
		if (Boolean.TRUE.equals(effective.getSelectableOnly())) {
			wrapper.eq(Course::getStatus, 1);
		}
		else if (effective.getStatus() != null) {
			wrapper.eq(Course::getStatus, effective.getStatus());
		}
		wrapper.orderByDesc(Course::getCreateAt);

		Page<Course> page = new Page<>(effective.getCurrent(), effective.getPageSize());
		Page<Course> resultPage = courseMapper.selectPage(page, wrapper);
		List<CourseView> views = toCourseViews(resultPage.getRecords(), currentUserId, userDeptScope, isAdmin);
		PaginationResponse<CourseView> response = new PaginationResponse<>(resultPage.getTotal(), views);
		response.setCurrent((int) resultPage.getCurrent());
		response.setPageSize((int) resultPage.getSize());
		return response;
	}

	@Override
	public CourseView getById(String id) {
		Course course = requireCourse(id);
		String currentUserId = SecurityContextUtils.getUserId();
		boolean isAdmin = SecurityContextUtils.isAdmin();
		Set<String> userDeptScope = isAdmin ? Collections.emptySet()
				: userDeptScopeService.resolveDeptScope(currentUserId);
		if (!isAdmin && !Boolean.TRUE.equals(course.getShared())
				&& !Objects.equals(course.getCreateBy(), currentUserId)
				&& (StringUtils.isBlank(course.getOrgDeptId()) || !userDeptScope.contains(course.getOrgDeptId()))) {
			throw new AccessDeniedException("无权查看该课程");
		}
		return toCourseViews(Collections.singletonList(course), currentUserId, userDeptScope, isAdmin).get(0);
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public CourseView create(CourseRequest request) {
		if (request == null || StringUtils.isBlank(request.getName())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课程名称不能为空");
		}
		Course course = new Course();
		applyRequest(course, request);
		if (course.getShared() == null) {
			course.setShared(Boolean.FALSE);
		}
		if (course.getStatus() == null) {
			course.setStatus(1);
		}
		courseMapper.insert(course);
		return getById(course.getId());
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public CourseView update(CourseRequest request) {
		if (request == null || StringUtils.isBlank(request.getId())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课程ID不能为空");
		}
		Course existing = requireCourse(request.getId());
		assertCanMutateCourse(existing);
		applyRequest(existing, request);
		courseMapper.update(null, Wrappers.<Course>lambdaUpdate()
				.eq(Course::getId, existing.getId())
				.set(Course::getName, existing.getName())
				.set(Course::getCode, existing.getCode())
				.set(Course::getCategory, existing.getCategory())
				.set(Course::getDescription, existing.getDescription())
				.set(Course::getTotalHours, existing.getTotalHours())
				.set(Course::getOrgDeptId, existing.getOrgDeptId())
				.set(Course::getShared, existing.getShared())
				.set(Course::getDefaultRepoId, existing.getDefaultRepoId())
				.set(Course::getFolderId, existing.getFolderId())
				.set(Course::getStatus, existing.getStatus()));
		return getById(existing.getId());
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public void delete(String id) {
		Course existing = requireCourse(id);
		assertCanMutateCourse(existing);
		Long refCount = scheduleItemMapper
			.selectCount(Wrappers.<ScheduleItem>lambdaQuery().eq(ScheduleItem::getCourseId, id));
		if (refCount != null && refCount > 0) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "该课程已被课表课次引用，请改为归档停用");
		}
		courseMapper.deleteById(id);
	}

	@Override
	public List<SchedulePeriodView> listPeriods() {
		List<SchedulePeriod> periods = schedulePeriodMapper.selectList(Wrappers.<SchedulePeriod>lambdaQuery()
			.orderByAsc(SchedulePeriod::getSortCode)
			.orderByAsc(SchedulePeriod::getPeriodNo));
		return periods.stream().map(period -> {
			SchedulePeriodView view = new SchedulePeriodView();
			BeanUtils.copyProperties(period, view);
			return view;
		}).collect(Collectors.toList());
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public void savePeriods(List<SchedulePeriodRequest> requests) {
		if (!SecurityContextUtils.isAdmin() && !SecurityContextUtils.hasAuthority("schedule:manage")) {
			throw new AccessDeniedException("无权维护全局节次模板");
		}
		List<SchedulePeriodRequest> list = requests == null ? Collections.emptyList() : requests;
		Set<Integer> seenPeriodNos = new java.util.HashSet<>();
		for (SchedulePeriodRequest item : list) {
			validatePeriod(item);
			if (!seenPeriodNos.add(item.getPeriodNo())) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "节次序号不能重复: " + item.getPeriodNo());
			}
		}
		schedulePeriodMapper.delete(Wrappers.emptyWrapper());
		int index = 0;
		for (SchedulePeriodRequest item : list) {
			SchedulePeriod entity = new SchedulePeriod();
			entity.setPeriodNo(item.getPeriodNo());
			entity.setName(item.getName().trim());
			entity.setStartTime(item.getStartTime().trim());
			entity.setEndTime(item.getEndTime().trim());
			entity.setSortCode(item.getSortCode() != null ? item.getSortCode() : ++index);
			schedulePeriodMapper.insert(entity);
		}
	}

	private Course requireCourse(String id) {
		if (StringUtils.isBlank(id)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课程ID不能为空");
		}
		Course course = courseMapper.selectById(id);
		if (course == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课程不存在");
		}
		return course;
	}

	private void assertCanMutateCourse(Course course) {
		if (SecurityContextUtils.isAdmin()) {
			return;
		}
		String userId = SecurityContextUtils.getUserId();
		Set<String> scope = userDeptScopeService.resolveDeptScope(userId);
		if (!isOwnerOrDeptMember(course, userId, scope)) {
			throw new ErrorCodeException(ErrorCode.PermVerifyFailed, "无权修改他人或其它教研组的课程");
		}
	}

	private boolean isOwnerOrDeptMember(Course course, String userId, Set<String> userDeptScope) {
		if (Objects.equals(course.getCreateBy(), userId)) {
			return true;
		}
		return StringUtils.isNotBlank(course.getOrgDeptId()) && userDeptScope.contains(course.getOrgDeptId());
	}

	private void applyRequest(Course target, CourseRequest request) {
		if (StringUtils.isBlank(request.getName())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课程名称不能为空");
		}
		target.setName(request.getName().trim());
		target.setCode(StringUtils.trimToNull(request.getCode()));
		target.setCategory(StringUtils.trimToNull(request.getCategory()));
		target.setDescription(StringUtils.trimToNull(request.getDescription()));
		target.setTotalHours(request.getTotalHours());
		String orgDeptId = StringUtils.trimToNull(request.getOrgDeptId());
		if (orgDeptId != null && !SecurityContextUtils.isAdmin()) {
			Set<String> userDeptScope = userDeptScopeService.resolveDeptScope(SecurityContextUtils.getUserId());
			if (!userDeptScope.contains(orgDeptId)) {
				throw new AccessDeniedException("无权将课程归属到当前部门范围之外");
			}
		}
		target.setOrgDeptId(orgDeptId);
		if (request.getShared() != null) {
			target.setShared(request.getShared());
		}
		String defaultRepoId = StringUtils.trimToNull(request.getDefaultRepoId());
		if (defaultRepoId != null && !Objects.equals(defaultRepoId, target.getDefaultRepoId())) {
			assertCanReadRepo(defaultRepoId);
		}
		target.setDefaultRepoId(defaultRepoId);
		String folderId = StringUtils.trimToNull(request.getFolderId());
		if (folderId != null && !Objects.equals(folderId, target.getFolderId())) {
			cn.surveyking.server.domain.model.File folder = fileMapper.selectById(folderId);
			if (folder == null || Integer.valueOf(1).equals(folder.getDeleted())
					|| !filePermissionEvaluator.canRead(folder)) {
				throw new AccessDeniedException("无权绑定指定的课程资料目录");
			}
		}
		target.setFolderId(folderId);
		if (request.getStatus() != null) {
			target.setStatus(request.getStatus());
		}
	}

	private void assertCanReadRepo(String repoId) {
		Repo repo = repoMapper.selectById(repoId);
		if (repo == null || repo.isDeleted()) {
			throw new AccessDeniedException("无权绑定指定的默认题库");
		}
		if (SecurityContextUtils.isAdmin() || Boolean.TRUE.equals(repo.getShared())) {
			return;
		}
		String userId = SecurityContextUtils.getUserId();
		if (Objects.equals(repo.getCreateBy(), userId)) {
			return;
		}
		Set<String> userDeptScope = userDeptScopeService.resolveDeptScope(userId);
		Long partnerCount = repoPartnerMapper.selectCount(Wrappers.<RepoPartner>lambdaQuery()
				.eq(RepoPartner::getRepoId, repoId)
				.and(w -> {
					w.eq(RepoPartner::getUserId, userId);
					if (!userDeptScope.isEmpty()) {
						w.or().in(RepoPartner::getDeptId, userDeptScope);
					}
				}));
		if (partnerCount == null || partnerCount <= 0) {
			throw new AccessDeniedException("无权绑定指定的默认题库");
		}
	}

	private void validatePeriod(SchedulePeriodRequest item) {
		if (item == null || item.getPeriodNo() == null || item.getPeriodNo() <= 0) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "节次序号必须大于 0");
		}
		if (StringUtils.isBlank(item.getName())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "节次名称不能为空");
		}
		String start = StringUtils.trimToEmpty(item.getStartTime());
		String end = StringUtils.trimToEmpty(item.getEndTime());
		if (!HH_MM_PATTERN.matcher(start).matches() || !HH_MM_PATTERN.matcher(end).matches()) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "节次时间格式必须为 HH:mm");
		}
		if (start.compareTo(end) >= 0) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "节次开始时间必须早于结束时间");
		}
	}

	private List<CourseView> toCourseViews(List<Course> courses, String currentUserId, Set<String> userDeptScope,
			boolean isAdmin) {
		if (courses == null || courses.isEmpty()) {
			return new ArrayList<>();
		}
		Set<String> deptIds = courses.stream()
			.map(Course::getOrgDeptId)
			.filter(StringUtils::isNotBlank)
			.collect(Collectors.toSet());
		Map<String, String> deptNameMap = deptIds.isEmpty() ? Collections.emptyMap()
				: deptMapper.selectByIds(deptIds).stream()
					.collect(Collectors.toMap(Dept::getId, Dept::getName, (a, b) -> a));

		Set<String> repoIds = courses.stream()
			.map(Course::getDefaultRepoId)
			.filter(StringUtils::isNotBlank)
			.collect(Collectors.toSet());
		Map<String, String> repoNameMap = repoIds.isEmpty() ? Collections.emptyMap()
				: repoMapper.selectByIds(repoIds).stream()
					.collect(Collectors.toMap(Repo::getId, Repo::getName, (a, b) -> a));

		boolean hasManagePerm = isAdmin || SecurityContextUtils.hasAuthority("course:manage");
		return courses.stream().map(course -> {
			CourseView view = new CourseView();
			BeanUtils.copyProperties(course, view);
			view.setOrgDeptName(deptNameMap.get(course.getOrgDeptId()));
			view.setDefaultRepoName(repoNameMap.get(course.getDefaultRepoId()));
			view.setManageable(
					isAdmin || (hasManagePerm && isOwnerOrDeptMember(course, currentUserId, userDeptScope)));
			return view;
		}).collect(Collectors.toList());
	}

}
