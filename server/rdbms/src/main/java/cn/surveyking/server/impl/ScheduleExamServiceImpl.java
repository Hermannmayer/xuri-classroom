// 课次定时发卷编排与查询服务实现。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.ScheduleExamBindingView;
import cn.surveyking.server.domain.dto.ScheduleExamDispatchRequest;
import cn.surveyking.server.domain.dto.ScheduleSelectableExamView;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.ScheduleExamBinding;
import cn.surveyking.server.domain.model.ScheduleItem;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.domain.model.UserDept;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.ScheduleExamBindingMapper;
import cn.surveyking.server.mapper.ScheduleItemMapper;
import cn.surveyking.server.mapper.UserDeptMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.ScheduleExamGateway;
import cn.surveyking.server.service.ScheduleExamService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.BeanUtils;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ScheduleExamServiceImpl implements ScheduleExamService {

	private final ScheduleExamBindingMapper bindingMapper;

	private final ScheduleItemMapper scheduleItemMapper;

	private final ProjectMapper projectMapper;

	private final AnswerMapper answerMapper;

	private final UserMapper userMapper;

	private final UserDeptMapper userDeptMapper;

	private final SchedulePermissionEvaluator permissionEvaluator;

	private final ScheduleExamGateway examGateway;

	private final ScheduleExamDispatchJob dispatchJob;

	@Override
	public List<ScheduleSelectableExamView> listSelectable(String courseId, String keyword) {
		return examGateway.listSelectableExams(SecurityContextUtils.getUserId(), courseId, keyword);
	}

	@Override
	public List<ScheduleExamBindingView> listByItem(String scheduleItemId) {
		ScheduleItem item = requireItem(scheduleItemId);
		String userId = SecurityContextUtils.getUserId();
		if (!permissionEvaluator.canViewClassSchedule(userId, item.getClassId())
				&& !Objects.equals(userId, item.getTeacherId())) {
			throw new AccessDeniedException("无权查看该课次的发卷记录");
		}
		List<ScheduleExamBinding> bindings = bindingMapper.selectList(Wrappers.<ScheduleExamBinding>lambdaQuery()
			.eq(ScheduleExamBinding::getScheduleItemId, item.getId())
			.orderByDesc(ScheduleExamBinding::getCreateAt));
		if (bindings.isEmpty()) {
			return Collections.emptyList();
		}
		Set<String> projectIds = bindings.stream().map(ScheduleExamBinding::getProjectId).collect(Collectors.toSet());
		Map<String, String> projectNames = projectMapper.selectByIds(projectIds).stream()
			.collect(Collectors.toMap(Project::getId, Project::getName, (a, b) -> a));
		int totalStudents = countClassStudents(item.getClassId());

		return bindings.stream().map(b -> {
			ScheduleExamBindingView view = new ScheduleExamBindingView();
			BeanUtils.copyProperties(b, view);
			view.setProjectName(projectNames.get(b.getProjectId()));
			view.setTotalStudents(totalStudents);
			if ("DISPATCHED".equals(b.getDispatchStatus())) {
				com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<Answer> answerWrapper = Wrappers.<Answer>lambdaQuery()
					.select(Answer::getCreateBy)
					.eq(Answer::getProjectId, b.getProjectId())
					.eq(Answer::getClassId, b.getClassId())
					.eq(Answer::getTempSave, 1);
				if (StringUtils.isNotBlank(b.getSessionId())) {
					answerWrapper.eq(Answer::getSessionId, b.getSessionId());
				}
				long submitted = answerMapper.selectList(answerWrapper).stream()
					.map(Answer::getCreateBy)
					.filter(StringUtils::isNotBlank)
					.distinct()
					.count();
				view.setSubmittedCount((int) submitted);
			}
			else {
				view.setSubmittedCount(0);
			}
			return view;
		}).collect(Collectors.toList());
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public ScheduleExamBindingView dispatch(ScheduleExamDispatchRequest request) {
		ScheduleItem item = requireItem(request.getScheduleItemId());
		String userId = SecurityContextUtils.getUserId();
		if ("CANCELLED".equals(item.getStatus())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "已停课的课次不支持下发试卷");
		}
		if (!permissionEvaluator.canDispatchExamForItem(userId, item)) {
			throw new AccessDeniedException("无权在该课次下发试卷");
		}
		examGateway.assertCanUseExam(userId, request.getProjectId().trim());

		Date triggerAt = resolveTriggerAt(request, item);
		Date examStartAt = request.getExamStartAt() != null ? request.getExamStartAt() : triggerAt;
		if (request.getExamEndAt() != null && examStartAt != null && !request.getExamEndAt().after(examStartAt)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "考试结束时间必须晚于开始时间");
		}
		ScheduleExamBinding binding = new ScheduleExamBinding();
		binding.setScheduleItemId(item.getId());
		binding.setClassId(item.getClassId());
		binding.setCourseId(item.getCourseId());
		binding.setProjectId(request.getProjectId().trim());
		binding.setSessionName(StringUtils.trimToNull(request.getSessionName()));
		binding.setDispatchMode(request.getDispatchMode().trim().toUpperCase());
		binding.setRelativeAnchor(StringUtils.trimToNull(request.getRelativeAnchor()));
		binding.setOffsetMinutes(request.getOffsetMinutes() == null ? 0 : Math.max(request.getOffsetMinutes(), 0));
		binding.setTriggerAt(triggerAt);
		binding.setExamStartAt(request.getExamStartAt() != null ? request.getExamStartAt() : triggerAt);
		binding.setExamEndAt(request.getExamEndAt());
		binding.setDispatchStatus("PENDING");
		binding.setAutoNotify(request.getAutoNotify() == null || Boolean.TRUE.equals(request.getAutoNotify()));
		bindingMapper.insert(binding);

		if ("IMMEDIATE".equals(binding.getDispatchMode())) {
			String bindingId = binding.getId();
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					dispatchJob.dispatchWithLock(bindingId);
				}
			});
		}

		ScheduleExamBindingView view = new ScheduleExamBindingView();
		BeanUtils.copyProperties(binding, view);
		return view;
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public void cancel(String bindingId) {
		ScheduleExamBinding binding = requireBinding(bindingId);
		ScheduleItem item = requireItem(binding.getScheduleItemId());
		if (!permissionEvaluator.canDispatchExamForItem(SecurityContextUtils.getUserId(), item)) {
			throw new AccessDeniedException("无权操作该发卷任务");
		}
		if ("PROCESSING".equals(binding.getDispatchStatus())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "发卷任务正在执行中，请稍后再试");
		}
		if ("DISPATCHED".equals(binding.getDispatchStatus())) {
			examGateway.closeDispatchedExam(binding);
		}
		bindingMapper.update(null,
				Wrappers.<ScheduleExamBinding>lambdaUpdate()
					.eq(ScheduleExamBinding::getId, binding.getId())
					.set(ScheduleExamBinding::getDispatchStatus, "CANCELLED"));
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public void retry(String bindingId) {
		ScheduleExamBinding binding = requireBinding(bindingId);
		ScheduleItem item = requireItem(binding.getScheduleItemId());
		if (!permissionEvaluator.canDispatchExamForItem(SecurityContextUtils.getUserId(), item)) {
			throw new AccessDeniedException("无权重试该发卷任务");
		}
		if (!"FAILED".equals(binding.getDispatchStatus())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "仅失败状态的发卷任务支持重试");
		}
		bindingMapper.update(null,
				Wrappers.<ScheduleExamBinding>lambdaUpdate()
					.eq(ScheduleExamBinding::getId, binding.getId())
					.set(ScheduleExamBinding::getDispatchStatus, "PENDING")
					.set(ScheduleExamBinding::getErrorMsg, null)
					.set(ScheduleExamBinding::getTriggerAt, new Date()));
		String id = binding.getId();
		TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
			@Override
			public void afterCommit() {
				dispatchJob.dispatchWithLock(id);
			}
		});
	}

	private Date resolveTriggerAt(ScheduleExamDispatchRequest request, ScheduleItem item) {
		String mode = request.getDispatchMode().trim().toUpperCase();
		Date now = new Date();
		if ("IMMEDIATE".equals(mode)) {
			return now;
		}
		if ("FIXED_TIME".equals(mode)) {
			if (request.getTriggerAt() == null) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "指定时间定时发卷必须填写触发时间");
			}
			if (request.getTriggerAt().getTime() < now.getTime() - 60_000L) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "定时发卷触发时间不能早于当前时间");
			}
			return request.getTriggerAt();
		}
		if ("RELATIVE_TO_LESSON".equals(mode)) {
			Date trigger = ScheduleServiceImpl.computeRelativeTriggerAt(item, request.getRelativeAnchor(),
					request.getOffsetMinutes());
			if (trigger == null) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "相对时间发卷锚点无效");
			}
			return trigger;
		}
		throw new ErrorCodeException(ErrorCode.ValidationError, "不支持的发卷时机：" + mode);
	}

	private int countClassStudents(String classId) {
		Set<String> ids = new HashSet<>();
		userMapper
			.selectList(Wrappers.<User>lambdaQuery().eq(User::getDeptId, classId).eq(User::getUserType, "student"))
			.forEach(u -> ids.add(u.getId()));
		List<UserDept> extras = userDeptMapper
			.selectList(Wrappers.<UserDept>lambdaQuery().eq(UserDept::getDeptId, classId));
		if (!extras.isEmpty()) {
			Set<String> extraIds = extras.stream().map(UserDept::getUserId).collect(Collectors.toSet());
			userMapper.selectByIds(extraIds).stream()
				.filter(u -> "student".equals(u.getUserType()))
				.forEach(u -> ids.add(u.getId()));
		}
		return ids.size();
	}

	private ScheduleItem requireItem(String id) {
		ScheduleItem item = scheduleItemMapper.selectById(id);
		if (item == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "课次不存在");
		}
		return item;
	}

	private ScheduleExamBinding requireBinding(String id) {
		ScheduleExamBinding binding = bindingMapper.selectById(id);
		if (binding == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "发卷绑定记录不存在");
		}
		return binding;
	}

}
