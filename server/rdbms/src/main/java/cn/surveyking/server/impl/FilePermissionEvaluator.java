package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.ScheduleItemConfig;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.ClassResource;
import cn.surveyking.server.domain.model.Course;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.FileAcl;
import cn.surveyking.server.domain.model.ScheduleItem;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ClassResourceMapper;
import cn.surveyking.server.mapper.CourseMapper;
import cn.surveyking.server.mapper.FileAclMapper;
import cn.surveyking.server.mapper.ScheduleItemMapper;
import cn.surveyking.server.service.AnonymousIdentityService;
import cn.surveyking.server.service.UserDeptScopeService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.util.Date;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/** 文件可见性的唯一求值入口：所有读路径都走 canRead，避免判定散落成多份各说各话 */
@Component
@RequiredArgsConstructor
public class FilePermissionEvaluator {

	public static final String FILE_MANAGE = "file:manage";

	private static final String SUBJECT_USER = "user";

	private static final String PERMISSION_READ = "read";

	private static final String ANSWER_GRADE = "answer:grade";

	private static final String CLASS_SCOPE_SQL = "class_id IN (" + UserDeptScopeService.DEPT_SCOPE_SQL + ")";

	private static final long UNBOUND_ANON_PREVIEW_MS = 2L * 60 * 60 * 1000;

	private final AnswerMapper answerMapper;

	private final FileAclMapper fileAclMapper;

	private final ClassResourceMapper classResourceMapper;

	private final AnswerAccessGuard answerAccessGuard;

	private final ObjectProvider<AnonymousIdentityService> anonymousIdentityServiceProvider;

	@Autowired(required = false)
	private CourseMapper courseMapper;

	@Autowired(required = false)
	private ScheduleItemMapper scheduleItemMapper;

	@Autowired(required = false)
	private ObjectMapper objectMapper;

	/** 读权限求值：匿名走匿名分支，登录用户走归属 / 权限 / 答卷附件 / 可见性 / 班级资料逐级判定 */
	public boolean canRead(File file) {
		if (file == null) {
			return false;
		}
		if (SecurityContextUtils.isAnonymous()) {
			return canReadAnonymously(file);
		}
		return canReadAsUser(file, SecurityContextUtils.getUserId());
	}

	/** 匿名可读范围：shared=1 的公开资源，或当前匿名主体自己上传/提交的答卷附件 */
	public boolean canReadAnonymously(File file) {
		if (file == null) {
			return false;
		}
		if (Objects.equals(file.getShared(), 1)) {
			return true;
		}
		if (!isAnswerAttachment(file)) {
			return false;
		}
		AnonymousIdentityService anonService = anonymousIdentityServiceProvider.getIfAvailable();
		String subjectId = anonService == null ? null : anonService.currentSubjectId();
		if (StringUtils.isBlank(subjectId)) {
			return false;
		}
		if (StringUtils.isNotBlank(file.getAnswerId())) {
			Answer answer = loadAnswer(file);
			return answer != null && Objects.equals(answer.getAnonymousSubjectId(), subjectId);
		}
		return StringUtils.isNotBlank(file.getAnonymousSubjectId())
				&& Objects.equals(file.getAnonymousSubjectId(), subjectId) && file.getCreateAt() != null
				&& (System.currentTimeMillis() - file.getCreateAt().getTime()) <= UNBOUND_ANON_PREVIEW_MS;
	}

	boolean canReadAsUser(File file, String userId) {
		if (file == null || StringUtils.isBlank(userId)) {
			return false;
		}
		if (Objects.equals(file.getCreateBy(), userId)) {
			return true;
		}
		if (SecurityContextUtils.hasAuthority(FILE_MANAGE)) {
			return true;
		}
		Answer answer = loadAnswer(file);
		if (isOwnAnswerAttachment(answer, userId)) {
			return true;
		}
		if (canGradeAnswerAttachment(file, answer)) {
			return true;
		}
		Integer visibility = file.getVisibility();
		if (Objects.equals(visibility, 1)) {
			return true;
		}
		if (Objects.equals(visibility, 2) && matchesAcl(file, userId)) {
			return true;
		}
		return isClassResourceFile(file, userId) || isScheduleMaterialFile(file, userId);
	}

	private boolean isAnswerAttachment(File file) {
		return Objects.equals(file.getStorageType(), StorageTypeEnum.ANSWER_ATTACHMENT.getType())
				&& StringUtils.isNotBlank(file.getProjectId());
	}

	/** 取文件绑定的答卷；非答卷附件、未绑定答卷或答卷不存在时返回 null */
	private Answer loadAnswer(File file) {
		if (!Objects.equals(file.getStorageType(), StorageTypeEnum.ANSWER_ATTACHMENT.getType())
				|| StringUtils.isBlank(file.getAnswerId())) {
			return null;
		}
		return answerMapper.selectById(file.getAnswerId());
	}

	private boolean isOwnAnswerAttachment(Answer answer, String userId) {
		return answer != null && Objects.equals(answer.getCreateBy(), userId);
	}

	/** 老师读学员答卷附件：必须同时具备 answer:grade 与该答卷（含项目/班级隔离）的访问权限，学员没有 answer:grade 所以进不来 */
	private boolean canGradeAnswerAttachment(File file, Answer answer) {
		if (answer == null || !SecurityContextUtils.hasAuthority(ANSWER_GRADE)) {
			return false;
		}
		if (StringUtils.isBlank(answer.getProjectId()) && StringUtils.isNotBlank(file.getProjectId())) {
			answer.setProjectId(file.getProjectId());
		}
		try {
			answerAccessGuard.assertAnswerAccess(answer);
			return true;
		}
		catch (AccessDeniedException ex) {
			return false;
		}
	}

	private boolean matchesAcl(File file, String userId) {
		Date now = new Date();
		return fileAclMapper.selectCount(Wrappers.<FileAcl>lambdaQuery()
			.eq(FileAcl::getFileId, file.getId())
			.eq(FileAcl::getSubjectType, SUBJECT_USER)
			.eq(FileAcl::getSubjectId, userId)
			.eq(FileAcl::getPermission, PERMISSION_READ)
			.and(wrapper -> wrapper.isNull(FileAcl::getExpireAt).or().gt(FileAcl::getExpireAt, now))) > 0;
	}

	/** 班级资料：文件被分配到自己所在的班级（主组 / 附加组及其祖先链）就允许读；老师侧仍走归属 / 权限 / 可见性 */
	private boolean isClassResourceFile(File file, String userId) {
		if (StringUtils.isBlank(file.getId())) {
			return false;
		}
		return classResourceMapper.selectCount(Wrappers.<ClassResource>lambdaQuery()
			.eq(ClassResource::getResourceType, ClassResource.TYPE_FILE)
			.eq(ClassResource::getResourceId, file.getId())
			.eq(ClassResource::getStatus, 1)
			.apply(CLASS_SCOPE_SQL, userId)) > 0;
	}

	private boolean isScheduleMaterialFile(File file, String userId) {
		if (StringUtils.isBlank(file.getId()) || scheduleItemMapper == null
				|| !SecurityContextUtils.hasAuthority("course:resource:read")) {
			return false;
		}
		if (matchesScheduleCourseFolder(file, userId)) {
			return true;
		}
		if (objectMapper == null) {
			return false;
		}
		List<ScheduleItem> candidates = scheduleItemMapper.selectList(Wrappers.<ScheduleItem>lambdaQuery()
			.like(ScheduleItem::getConfigJson, file.getId())
			.ne(ScheduleItem::getStatus, "CANCELLED")
			.and(w -> w.eq(ScheduleItem::getTeacherId, userId)
				.or(sw -> sw.apply(CLASS_SCOPE_SQL, userId)
					.apply("EXISTS (SELECT 1 FROM t_class_schedule cs WHERE cs.id = t_schedule_item.schedule_id AND cs.status = 'PUBLISHED')"))));
		for (ScheduleItem item : candidates) {
			if (containsFileId(item.getConfigJson(), file.getId())) {
				return true;
			}
		}
		return false;
	}

	private boolean matchesScheduleCourseFolder(File file, String userId) {
		if (StringUtils.isBlank(file.getFolderId()) || courseMapper == null) {
			return false;
		}
		List<Course> courses = courseMapper
			.selectList(Wrappers.<Course>lambdaQuery().eq(Course::getFolderId, file.getFolderId()));
		if (courses.isEmpty()) {
			return false;
		}
		Set<String> courseIds = courses.stream().map(Course::getId).collect(Collectors.toSet());
		return scheduleItemMapper.selectCount(Wrappers.<ScheduleItem>lambdaQuery()
			.in(ScheduleItem::getCourseId, courseIds)
			.ne(ScheduleItem::getStatus, "CANCELLED")
			.and(w -> w.eq(ScheduleItem::getTeacherId, userId)
				.or(sw -> sw.apply(CLASS_SCOPE_SQL, userId)
					.apply("EXISTS (SELECT 1 FROM t_class_schedule cs WHERE cs.id = t_schedule_item.schedule_id AND cs.status = 'PUBLISHED')")))) > 0;
	}

	private boolean containsFileId(String configJson, String fileId) {
		if (StringUtils.isBlank(configJson)) {
			return false;
		}
		try {
			ScheduleItemConfig config = objectMapper.readValue(configJson, ScheduleItemConfig.class);
			return config != null && config.getFileIds() != null && config.getFileIds().contains(fileId);
		}
		catch (Exception ignored) {
			return false;
		}
	}

}
