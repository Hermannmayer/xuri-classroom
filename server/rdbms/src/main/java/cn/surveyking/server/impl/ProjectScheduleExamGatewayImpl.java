// 基于 t_project 与班级资源的课表发卷网关默认实现。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.NanoIdUtils;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.ScheduleSelectableExamView;
import cn.surveyking.server.domain.dto.StudentExamProgressView;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.dto.ClassResourceSetting;
import cn.surveyking.server.domain.model.ClassResource;
import tools.jackson.databind.ObjectMapper;
import cn.surveyking.server.domain.model.Course;
import cn.surveyking.server.domain.model.Notice;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.ProjectPartner;
import cn.surveyking.server.domain.model.ProjectSession;
import cn.surveyking.server.domain.model.ScheduleExamBinding;
import cn.surveyking.server.domain.model.ScheduleItem;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ClassResourceMapper;
import cn.surveyking.server.mapper.CourseMapper;
import cn.surveyking.server.mapper.NoticeMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.ProjectPartnerMapper;
import cn.surveyking.server.mapper.ProjectSessionMapper;
import cn.surveyking.server.mapper.ScheduleExamBindingMapper;
import cn.surveyking.server.service.ScheduleExamGateway;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.text.SimpleDateFormat;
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
public class ProjectScheduleExamGatewayImpl implements ScheduleExamGateway {

	private final ProjectMapper projectMapper;

	private final ProjectPartnerMapper projectPartnerMapper;

	private final ClassResourceMapper classResourceMapper;

	private final ProjectSessionMapper projectSessionMapper;

	private final NoticeMapper noticeMapper;

	private final ObjectMapper objectMapper;

	private final ScheduleExamBindingMapper scheduleExamBindingMapper;

	private final AnswerMapper answerMapper;

	private final CourseMapper courseMapper;

	@Override
	public List<ScheduleSelectableExamView> listSelectableExams(String userId, String courseId, String keyword) {
		LambdaQueryWrapper<Project> wrapper = Wrappers.<Project>lambdaQuery()
			.eq(Project::getMode, ProjectModeEnum.exam)
			.orderByDesc(Project::getUpdateAt)
			.orderByDesc(Project::getCreateAt)
			.last("limit 100");
		if (StringUtils.isNotBlank(keyword)) {
			wrapper.like(Project::getName, keyword.trim());
		}
		if (!SecurityContextUtils.isAdmin()) {
			Set<String> partnerProjectIds = projectPartnerMapper
				.selectList(Wrappers.<ProjectPartner>lambdaQuery().eq(ProjectPartner::getUserId, userId))
				.stream()
				.map(ProjectPartner::getProjectId)
				.collect(Collectors.toSet());
			wrapper.and(w -> {
				w.eq(Project::getCreateBy, userId);
				if (!partnerProjectIds.isEmpty()) {
					w.or().in(Project::getId, partnerProjectIds);
				}
			});
		}
		List<Project> projects = projectMapper.selectList(wrapper);
		return projects.stream().map(project -> {
			ScheduleSelectableExamView view = new ScheduleSelectableExamView();
			view.setId(project.getId());
			view.setName(project.getName());
			view.setStatus(project.getStatus());
			view.setRecommended(Objects.equals(project.getStatus(), 1));
			return view;
		}).collect(Collectors.toList());
	}

	@Override
	public void assertCanUseExam(String userId, String projectId) {
		Project project = projectMapper.selectById(projectId);
		if (project == null) {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound, "目标试卷不存在");
		}
		if (SecurityContextUtils.isAdmin() || Objects.equals(project.getCreateBy(), userId)) {
			return;
		}
		Long partnerCount = projectPartnerMapper.selectCount(Wrappers.<ProjectPartner>lambdaQuery()
			.eq(ProjectPartner::getProjectId, projectId)
			.eq(ProjectPartner::getUserId, userId));
		if (partnerCount == null || partnerCount == 0) {
			throw new AccessDeniedException("无权向班级下发未协作的试卷");
		}
	}

	@Override
	public DispatchResult dispatchExamToClass(ScheduleExamBinding binding, ScheduleItem item, String operatorId) {
		Project project = projectMapper.selectById(binding.getProjectId());
		if (project == null) {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound, "目标试卷不存在或已删除");
		}

		Date startAt = binding.getExamStartAt() != null ? binding.getExamStartAt() : new Date();
		Date endAt = binding.getExamEndAt();

		ClassResource resource = classResourceMapper.selectOne(Wrappers.<ClassResource>lambdaQuery()
			.eq(ClassResource::getClassId, binding.getClassId())
			.eq(ClassResource::getResourceType, ClassResource.TYPE_PROJECT)
			.eq(ClassResource::getResourceId, binding.getProjectId())
			.last("limit 1"));
		if (resource == null) {
			resource = new ClassResource();
			resource.setClassId(binding.getClassId());
			resource.setResourceType(ClassResource.TYPE_PROJECT);
			resource.setResourceId(binding.getProjectId());
			resource.setShareToken(NanoIdUtils.randomNanoId(10));
			resource.setStatus(1);
			resource.setStartAt(startAt);
			resource.setEndAt(endAt);
			resource.setAssignedBy(operatorId);
			ClassResourceSetting setting = new ClassResourceSetting();
			setting.setSource("SCHEDULE");
			setting.setScheduleItemId(binding.getScheduleItemId());
			setting.setScheduleTitle(StringUtils.trimToNull(binding.getSessionName()));
			if (item != null && item.getLessonDate() != null) {
				setting.setLessonDate(item.getLessonDate().toString());
			}
			try {
				resource.setSettings(objectMapper.writeValueAsString(setting));
			}
			catch (Exception ignored) {
			}
			classResourceMapper.insert(resource);
		}
		else {
			resource.setStatus(1);
			resource.setStartAt(startAt);
			resource.setEndAt(endAt);
			resource.setAssignedBy(operatorId);
			classResourceMapper.updateById(resource);
		}

		String sessionName = StringUtils.trimToNull(binding.getSessionName());
		if (sessionName == null) {
			Course course = courseMapper.selectById(binding.getCourseId());
			String datePart = item != null && item.getLessonDate() != null
					? item.getLessonDate().toString().substring(5)
					: new SimpleDateFormat("MM-dd").format(new Date());
			sessionName = datePart + " " + (course != null ? course.getName() : project.getName()) + " 随堂测";
		}

		ProjectSession session = new ProjectSession();
		session.setProjectId(binding.getProjectId());
		session.setName(sessionName);
		session.setToken(NanoIdUtils.randomNanoId(8));
		session.setStartAt(startAt);
		session.setEndAt(endAt);
		session.setStatus(1);
		session.setClassIds(binding.getClassId());
		session.setIsDefault(null);
		projectSessionMapper.insert(session);

		if (Boolean.TRUE.equals(binding.getAutoNotify())) {
			Notice notice = new Notice();
			notice.setTitle("随堂测验通知：" + project.getName());
			notice.setContent("课程「" + sessionName + "」已发放随堂测验，请前往「我的课表」或「考试安排」参加。");
			notice.setType(Notice.TYPE_NOTICE);
			notice.setAudience(Notice.AUDIENCE_STUDENT);
			notice.setScopeType(Notice.SCOPE_CLASS);
			notice.setScopeId(binding.getClassId());
			notice.setPinned(false);
			notice.setRequireAck(false);
			notice.setStatus(Notice.STATUS_PUBLISHED);
			notice.setPublishAt(new Date());
			notice.setCreateBy(operatorId);
			noticeMapper.insert(notice);
		}

		DispatchResult result = new DispatchResult();
		result.setClassResourceId(resource.getId());
		result.setSessionId(session.getId());
		return result;
	}

	@Override
	public void closeDispatchedExam(ScheduleExamBinding binding) {
		if (StringUtils.isNotBlank(binding.getClassResourceId())) {
			long otherActive = scheduleExamBindingMapper.selectCount(Wrappers.<ScheduleExamBinding>lambdaQuery()
				.eq(ScheduleExamBinding::getClassId, binding.getClassId())
				.eq(ScheduleExamBinding::getProjectId, binding.getProjectId())
				.eq(ScheduleExamBinding::getDispatchStatus, "DISPATCHED")
				.ne(ScheduleExamBinding::getId, binding.getId()));
			if (otherActive == 0) {
				ClassResource existing = classResourceMapper.selectById(binding.getClassResourceId());
				boolean isScheduleOnly = false;
				if (existing != null && StringUtils.isNotBlank(existing.getSettings())) {
					try {
						ClassResourceSetting s = objectMapper.readValue(existing.getSettings(), ClassResourceSetting.class);
						isScheduleOnly = "SCHEDULE".equals(s.getSource());
					}
					catch (Exception ignored) {
					}
				}
				if (isScheduleOnly) {
					classResourceMapper.update(null,
							Wrappers.<ClassResource>lambdaUpdate()
								.eq(ClassResource::getId, binding.getClassResourceId())
								.set(ClassResource::getStatus, 0));
				}
			}
		}
		if (StringUtils.isNotBlank(binding.getSessionId())) {
			projectSessionMapper.update(null,
					Wrappers.<ProjectSession>lambdaUpdate()
						.eq(ProjectSession::getId, binding.getSessionId())
						.set(ProjectSession::getStatus, 0));
		}
	}

	@Override
	public Map<String, StudentExamProgressView> queryStudentProgress(String studentId, String classId,
			List<String> projectIds) {
		if (StringUtils.isBlank(studentId) || projectIds == null || projectIds.isEmpty()) {
			return Collections.emptyMap();
		}
		LambdaQueryWrapper<Answer> wrapper = Wrappers.<Answer>lambdaQuery()
			.eq(Answer::getCreateBy, studentId)
			.in(Answer::getProjectId, projectIds)
			.eq(Answer::getTempSave, 1)
			.orderByDesc(Answer::getCreateAt);
		if (StringUtils.isNotBlank(classId)) {
			wrapper.eq(Answer::getClassId, classId);
		}
		List<Answer> answers = answerMapper.selectList(wrapper);
		Map<String, StudentExamProgressView> map = new HashMap<>();
		for (Answer answer : answers) {
			StudentExamProgressView view = map.computeIfAbsent(answer.getProjectId(), pid -> {
				StudentExamProgressView v = new StudentExamProgressView();
				v.setProjectId(pid);
				return v;
			});
			view.setAttemptCount(view.getAttemptCount() + 1);
			if (view.getLatestAnswerId() == null) {
				view.setLatestAnswerId(answer.getId());
			}
			if (answer.getExamScore() != null
					&& (view.getBestScore() == null || answer.getExamScore() > view.getBestScore())) {
				view.setBestScore(answer.getExamScore());
			}
		}
		return map;
	}

}
