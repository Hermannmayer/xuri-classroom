// 文件上传配额校验、目录落位、答卷附件归位与业务归属元数据解析辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.UploadFileRequest;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.FileFolder;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.ProjectSession;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.mapper.FileFolderMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.ProjectSessionMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.service.FileCatalogService;
import cn.surveyking.server.service.FilePolicyService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.Optional;
import java.util.function.Function;
import java.util.function.Predicate;

@Slf4j
final class FileUploadMetaHelper {

	private FileUploadMetaHelper() {
	}

	static void assertPolicyQuota(String scene, long size, FilePolicyService filePolicyService, FileMapper fileMapper,
			String originCourse) {
		if (SecurityContextUtils.isAdmin()) {
			return;
		}
		Long quotaMb = filePolicyService.effectiveRule(scene).getQuotaMb();
		if (quotaMb == null || quotaMb <= 0) {
			return;
		}
		long quota = quotaMb * 1024L * 1024L;
		if (quota <= 0) {
			return;
		}
		long used;
		if (FilePolicyService.SCENE_COURSE.equals(scene)) {
			used = Optional.ofNullable(fileMapper.selectTotalSizeByOrigin(originCourse)).orElse(0L);
		}
		else {
			String userId = SecurityContextUtils.getUserId();
			if (StringUtils.isBlank(userId) || AppConsts.ANONYMOUS_USER_ID.equals(userId)) {
				return;
			}
			used = Optional.ofNullable(fileMapper.selectTotalSizeByCreateBy(userId)).orElse(0L);
		}
		if (used > quota || size > quota - used) {
			throw new ErrorCodeException(ErrorCode.FileStorageQuotaExceeded);
		}
	}

	static String resolveFolderId(String folderId, String origin, String bizType, String bizId, String bizName,
			String originPersonal, String originImported, FileCatalogService fileCatalogService,
			FileFolderMapper fileFolderMapper, Predicate<FileFolder> isWritableFolder) {
		if (StringUtils.isNotBlank(folderId)) {
			return resolveExplicitFolder(folderId, origin, fileCatalogService, fileFolderMapper, isWritableFolder);
		}
		if (StringUtils.isNotBlank(bizId) && StringUtils.isNotBlank(bizType)) {
			String parent = fileCatalogService.folderIdFor(origin);
			return fileCatalogService.bizFolderId(bizType, bizId, parent, bizName);
		}
		if (originPersonal.equals(origin)) {
			String userId = SecurityContextUtils.getUserId();
			if (StringUtils.isBlank(userId) || !canHavePersonalSpace()) {
				return fileCatalogService.folderIdFor(originImported);
			}
			String personal = fileCatalogService.personalFolderId(userId);
			if (personal != null) {
				return personal;
			}
		}
		return resolveExplicitFolder(folderId, origin, fileCatalogService, fileFolderMapper, isWritableFolder);
	}

	static String resolveExplicitFolder(String folderId, String origin, FileCatalogService fileCatalogService,
			FileFolderMapper fileFolderMapper, Predicate<FileFolder> isWritableFolder) {
		String target = StringUtils.trimToNull(folderId);
		if (target == null) {
			return fileCatalogService.folderIdFor(origin);
		}
		FileFolder folder = fileFolderMapper.selectById(target);
		if (folder == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		if (!isWritableFolder.test(folder)) {
			throw new AccessDeniedException("无权限上传到该目录");
		}
		return target;
	}

	static void fileAnswerAttachmentsToSession(String answerId, String projectId, String sessionId,
			String originAnswer, FileMapper fileMapper, ProjectSessionMapper projectSessionMapper,
			ProjectMapper projectMapper, FileCatalogService fileCatalogService) {
		if (StringUtils.isBlank(answerId) || StringUtils.isBlank(projectId)) {
			return;
		}
		List<File> attachments = fileMapper.selectList(Wrappers.<File>lambdaQuery()
			.eq(File::getAnswerId, answerId)
			.eq(File::getStorageType, StorageTypeEnum.ANSWER_ATTACHMENT.getType()));
		if (attachments.isEmpty()) {
			return;
		}
		String sessionName = sessionNameOf(sessionId, projectSessionMapper);
		String parentId;
		String projName = projectNameOf(projectId, projectMapper);
		if (StringUtils.isBlank(sessionId) || StringUtils.isBlank(sessionName)) {
			parentId = fileCatalogService.projectFolderId(originAnswer, projectId, projName);
		}
		else {
			String answerRoot = fileCatalogService.projectFolderId(originAnswer, projectId, projName);
			parentId = fileCatalogService.bizFolderId("session", sessionId, answerRoot, sessionName);
		}
		if (StringUtils.isBlank(parentId)) {
			return;
		}
		List<String> ids = attachments.stream().map(File::getId).toList();
		fileMapper.update(null, Wrappers.<File>lambdaUpdate().in(File::getId, ids).set(File::getFolderId, parentId));
		log.debug("[file-upload] 答卷附件归位场次 answerId={} sessionId={} folderId={} files={}", answerId, sessionId, parentId,
				ids.size());
	}

	static String sessionNameOf(String sessionId, ProjectSessionMapper projectSessionMapper) {
		if (StringUtils.isBlank(sessionId)) {
			return null;
		}
		ProjectSession session = projectSessionMapper.selectById(sessionId);
		return session == null ? null : session.getName();
	}

	static boolean canHavePersonalSpace() {
		return SecurityContextUtils.isAdmin() || SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)
				|| SecurityContextUtils.hasAuthority("ROLE_teacher");
	}

	static String bizTypeOf(UploadFileRequest request, String originCourse) {
		if (Boolean.TRUE.equals(request.getPublicUpload())) {
			return "answer";
		}
		String ownerType = request.getOwnerType();
		if ("repo".equals(ownerType) || "project".equals(ownerType) || originCourse.equals(ownerType)) {
			return ownerType;
		}
		return null;
	}

	static String bizIdOf(UploadFileRequest request, String originCourse, String ownerProjectId) {
		if (Boolean.TRUE.equals(request.getPublicUpload())) {
			return request.getProjectId();
		}
		String ownerType = request.getOwnerType();
		if ("repo".equals(ownerType) || "project".equals(ownerType) || originCourse.equals(ownerType)) {
			return request.getOwnerId();
		}
		return ownerProjectId;
	}

	static String bizNameOf(String bizType, String bizId, ProjectMapper projectMapper, RepoMapper repoMapper) {
		if (bizId == null || bizType == null) {
			return null;
		}
		return switch (bizType) {
			case "project", "answer" -> projectNameOf(bizId, projectMapper);
			case "repo" -> repoNameOf(bizId, repoMapper);
			default -> null;
		};
	}

	static String repoNameOf(String repoId, RepoMapper repoMapper) {
		if (StringUtils.isBlank(repoId)) {
			return null;
		}
		Repo repo = repoMapper.selectById(repoId);
		return repo == null ? null : repo.getName();
	}

	static String projectNameOf(String projectId, ProjectMapper projectMapper) {
		if (StringUtils.isBlank(projectId)) {
			return null;
		}
		Project project = projectMapper.selectById(projectId);
		return project == null ? null : project.getName();
	}

	static String resolveOrigin(UploadFileRequest request, SurveySchema uploadSchema, String originQuestion,
			String originAnswer, String originCourse, String originProject, String originPersonal,
			Function<String, String> fallbackOrigin) {
		if (Boolean.TRUE.equals(request.getPublicUpload())) {
			return uploadSchema != null && SurveySchema.QuestionType.Barcode.equals(uploadSchema.getType())
					? originQuestion : originAnswer;
		}
		if (StringUtils.isNotBlank(request.getOwnerType())) {
			if (originCourse.equals(request.getOwnerType())) {
				return originCourse;
			}
			if ("project".equals(request.getOwnerType()) || "repo".equals(request.getOwnerType())) {
				return originProject;
			}
			if ("answer".equals(request.getOwnerType())) {
				return originAnswer;
			}
		}
		if (request.getFileType() == AppConsts.FileType.QUESTION_IMAGE) {
			return originQuestion;
		}
		if (request.getFileType() == AppConsts.FileType.ANSWER_ATTACHMENT) {
			return originAnswer;
		}
		if (request.getFileType() == AppConsts.FileType.EXPORT) {
			return "export";
		}
		return fallbackOrigin != null ? fallbackOrigin.apply(request.getOwnerType()) : originPersonal;
	}

}
