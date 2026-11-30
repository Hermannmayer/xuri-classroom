package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.FileAcl;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.FileAclMapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.Date;
import java.util.Objects;

/** 文件可见性的唯一求值入口：所有读路径都走 canRead，避免判定散落成多份各说各话 */
@Component
@RequiredArgsConstructor
public class FilePermissionEvaluator {

	public static final String FILE_MANAGE = "file:manage";

	private static final String SUBJECT_USER = "user";

	private static final String PERMISSION_READ = "read";

	private static final String ANSWER_GRADE = "answer:grade";

	private final AnswerMapper answerMapper;

	private final FileAclMapper fileAclMapper;

	private final AnswerAccessGuard answerAccessGuard;

	/** 读权限求值：匿名走匿名分支，登录用户走归属/权限/可见性/ACL 四级判定 */
	public boolean canRead(File file) {
		if (file == null) {
			return false;
		}
		if (SecurityContextUtils.isAnonymous()) {
			return canReadAnonymously(file);
		}
		return canReadAsUser(file, SecurityContextUtils.getUserId());
	}

	/** 匿名可读范围保持改造前的语义：shared=1 的公开资源，以及可回看的答卷附件；收紧到分享 token 属于 P3 */
	public boolean canReadAnonymously(File file) {
		if (file == null) {
			return false;
		}
		return Objects.equals(file.getShared(), 1) || isAnswerAttachment(file);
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
		return Objects.equals(visibility, 2) && matchesAcl(file, userId);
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

	/** 老师读学员答卷附件：必须同时具备 answer:grade 与该项目（含班级分配）的读权限，学员没有 answer:grade 所以进不来 */
	private boolean canGradeAnswerAttachment(File file, Answer answer) {
		if (answer == null || !SecurityContextUtils.hasAuthority(ANSWER_GRADE)) {
			return false;
		}
		String projectId = StringUtils.isNotBlank(answer.getProjectId()) ? answer.getProjectId() : file.getProjectId();
		return answerAccessGuard.canReadProject(projectId);
	}

	private boolean matchesAcl(File file, String userId) {
		Date now = new Date();
		return fileAclMapper.selectCount(Wrappers.<FileAcl>lambdaQuery().eq(FileAcl::getFileId, file.getId())
				.eq(FileAcl::getSubjectType, SUBJECT_USER).eq(FileAcl::getSubjectId, userId)
				.eq(FileAcl::getPermission, PERMISSION_READ)
				.and(wrapper -> wrapper.isNull(FileAcl::getExpireAt).or().gt(FileAcl::getExpireAt, now))) > 0;
	}

}
