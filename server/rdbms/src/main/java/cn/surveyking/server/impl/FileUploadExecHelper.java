// 文件上传核心执行器：公开/私有上下文装配、缩略图生成、存储落盘与事件发布。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.core.event.FileUploadedEvent;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.BarcodeReader;
import cn.surveyking.server.core.uitls.ContextHelper;
import cn.surveyking.server.core.uitls.NanoIdUtils;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.FileView;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.UploadFileRequest;
import cn.surveyking.server.domain.mapper.FileViewMapper;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.service.AnonymousIdentityService;
import cn.surveyking.server.service.FileRefService;
import cn.surveyking.server.service.ProjectService;
import cn.surveyking.server.service.SurveyService;
import cn.surveyking.server.storage.StorageProperties;
import cn.surveyking.server.storage.StorageService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.web.multipart.MultipartFile;

import java.io.InputStream;
import java.util.Set;
import java.util.function.Consumer;

import static cn.surveyking.server.core.constant.ErrorCode.FileUploadError;

final class FileUploadExecHelper {

	interface Host {
		String validateOriginalFilename(String originalName);
		SurveySchema findUploadSchema(SurveySchema root, String questionId);
		void validateUploadOwnerAndVisibility(UploadFileRequest request);
		void assertUploadAllowed(UploadFileRequest request, SurveySchema uploadSchema, String originalName, String extName);
		void validateMagicBytes(MultipartFile file, String extName);
		void assertUploadSize(UploadFileRequest request, SurveySchema uploadSchema, long size);
		void assertPolicyQuota(UploadFileRequest request, SurveySchema uploadSchema, long size);
		void assertPublicUploadRate(String projectId);
		void assertProjectStorageQuota(String projectId, long newFileSize);
		boolean isSupportImage(String originalName);
		MultipartFile sanitizeImage(MultipartFile uploadFile, String originalName);
		String sha256Of(MultipartFile uploadFile);
		FileView reuseSameContent(UploadFileRequest request, String hash);
		String getFileNameByStrategy(String originalName);
		String buildPublicFilePath(UploadFileRequest request, String fileId, String fileName);
		String getFilePathByStrategy(UploadFileRequest request, String fileId, String fileName);
		String resolveOrigin(UploadFileRequest request, SurveySchema uploadSchema);
		boolean applyAnonymousUploadOwner(File file);
		String bizTypeOf(UploadFileRequest request, String origin);
		String bizIdOf(UploadFileRequest request, String origin, String ownerProjectId);
		String bizNameOf(String bizType, String bizId);
		String resolveFolderId(String folderId, String origin, String bizType, String bizId, String bizName);
	}

	private FileUploadExecHelper() {
	}

	static FileView doUpload(Object eventSource, UploadFileRequest request, Host host,
			Set<SurveySchema.QuestionType> publicUploadTypes, ProjectService projectService,
			SurveyService surveyService, StorageProperties storageProperties, StorageService storageService,
			ObjectProvider<AnonymousIdentityService> anonymousIdentityServiceProvider, Consumer<File> save,
			FileRefService fileRefService, ApplicationEventPublisher eventPublisher, FileViewMapper fileViewMapper) {
		MultipartFile uploadFile = request.getFile();
		if (uploadFile == null || uploadFile.isEmpty()) {
			throw new ErrorCodeException(FileUploadError);
		}
		String originalName = host.validateOriginalFilename(uploadFile.getOriginalFilename());
		String extName = StringUtils.substringAfterLast(originalName, ".");
		String fileId = NanoIdUtils.randomNanoId();
		SurveySchema uploadSchema = null;

		if (Boolean.TRUE.equals(request.getPublicUpload())) {
			if (StringUtils.isEmpty(request.getProjectId()) || StringUtils.isEmpty(request.getQuestionId())) {
				throw new ErrorCodeException(FileUploadError);
			}
			ProjectView projectView = projectService.getProject(request.getProjectId());
			surveyService.validateProject(projectView);
			uploadSchema = host.findUploadSchema(projectView.getSurvey(), request.getQuestionId());
			if (uploadSchema == null || !publicUploadTypes.contains(uploadSchema.getType())) {
				throw new ErrorCodeException(FileUploadError);
			}
			if (SurveySchema.QuestionType.Barcode.equals(uploadSchema.getType())) {
				request.setFileType(AppConsts.FileType.BARCODE);
			}
			else if (SurveySchema.QuestionType.RichText.equals(uploadSchema.getType())) {
				request.setFileType(AppConsts.FileType.QUESTION_IMAGE);
			}
			else {
				request.setFileType(StorageTypeEnum.ANSWER_ATTACHMENT.getType());
			}
		}

		host.validateUploadOwnerAndVisibility(request);
		host.assertUploadAllowed(request, uploadSchema, originalName, extName);
		host.validateMagicBytes(uploadFile, extName);
		host.assertUploadSize(request, uploadSchema, uploadFile.getSize());
		host.assertPolicyQuota(request, uploadSchema, uploadFile.getSize());
		if (Boolean.TRUE.equals(request.getPublicUpload())) {
			host.assertPublicUploadRate(request.getProjectId());
			host.assertProjectStorageQuota(request.getProjectId(), uploadFile.getSize());
		}

		if (host.isSupportImage(originalName)) {
			uploadFile = host.sanitizeImage(uploadFile, originalName);
			request.setFile(uploadFile);
		}

		String duplicateHash = Boolean.TRUE.equals(request.getPublicUpload()) ? null : host.sha256Of(uploadFile);
		if (duplicateHash != null) {
			FileView reused = host.reuseSameContent(request, duplicateHash);
			if (reused != null) {
				return reused;
			}
		}

		String fileName = host.getFileNameByStrategy(originalName);
		String filePath = Boolean.TRUE.equals(request.getPublicUpload())
				? host.buildPublicFilePath(request, fileId, fileName)
				: host.getFilePathByStrategy(request, fileId, fileName);
		File file = new File();
		file.setId(fileId);
		file.setStorageType(request.getFileType());
		file.setOriginalName(originalName);
		file.setFileName(fileName);
		file.setFilePath(filePath);
		boolean publicRead = Boolean.TRUE.equals(request.getPublicUpload())
				? SurveySchema.QuestionType.RichText.equals(uploadSchema.getType())
				: Boolean.TRUE.equals(request.getPublicRead());
		file.setShared(publicRead ? 1 : 0);
		file.setVisibility(publicRead ? 1 : 0);
		file.setOrigin(host.resolveOrigin(request, uploadSchema));
		file.setMimeType(uploadFile.getContentType());
		file.setStoragePlatform(storageProperties.getDefaultPlatform());
		String ownerType = request.getOwnerType();
		String ownerId = request.getOwnerId();
		String ownerProjectId = Boolean.TRUE.equals(request.getPublicUpload()) ? request.getProjectId()
				: "project".equals(ownerType) ? ownerId : null;
		file.setProjectId(ownerProjectId);
		boolean anonymousOwner = host.applyAnonymousUploadOwner(file);
		if (Boolean.TRUE.equals(request.getPublicUpload()) && SecurityContextUtils.isAnonymous()) {
			AnonymousIdentityService anonService = anonymousIdentityServiceProvider.getIfAvailable();
			if (anonService != null) {
				String subjectId = anonService.ensureSubject(ContextHelper.getCurrentHttpRequest(),
						ContextHelper.getCurrentHttpResponse());
				file.setAnonymousSubjectId(subjectId);
			}
		}
		String bizType = host.bizTypeOf(request, file.getOrigin());
		String bizId = host.bizIdOf(request, file.getOrigin(), ownerProjectId);
		String requestedFolderId = Boolean.TRUE.equals(request.getPublicUpload()) ? null : request.getFolderId();
		file.setFolderId(host.resolveFolderId(requestedFolderId, file.getOrigin(), bizType, bizId,
				host.bizNameOf(bizType, bizId)));
		file.setQuestionId(request.getQuestionId());
		file.setFileSize(uploadFile.getSize());
		file.setSha256(duplicateHash);

		String platform = storageProperties.getDefaultPlatform();
		String barcodeContent = null;
		String thumbImagePath = null;
		try {
			if (AppConsts.FileType.BARCODE == request.getFileType()) {
				barcodeContent = BarcodeReader.readBarcode(uploadFile.getInputStream());
			}
			if (host.isSupportImage(originalName)) {
				thumbImagePath = storageService.getThumbImageFilePath(platform, filePath);
				try (InputStream inputStream = uploadFile.getInputStream()) {
					storageService.uploadFile(platform, storageService.generateThumbImage(inputStream), thumbImagePath);
					file.setThumbFilePath(thumbImagePath);
				}
			}
			storageService.uploadFile(platform, uploadFile.getInputStream(), filePath);
			save.accept(file);
			if (StringUtils.isNotBlank(request.getOwnerType()) && StringUtils.isNotBlank(request.getOwnerId())) {
				fileRefService.bind(fileId, request.getOwnerType(), request.getOwnerId(), request.getQuestionId());
			}
			if (eventPublisher != null) {
				eventPublisher.publishEvent(new FileUploadedEvent(eventSource, fileId,
						originalName, file.getMimeType(), file.getFileSize(), platform, filePath, file.getOrigin(),
						file.getCreateBy(), request.getOptions()));
			}
			FileView fileView = fileViewMapper.toView(file);
			if (anonymousOwner) {
				fileView.setCreateBy(AppConsts.ANONYMOUS_USER_ID);
			}
			fileView.setQuestionId(file.getQuestionId());
			fileView.setContent(barcodeContent);
			return fileView;
		}
		catch (Exception e) {
			storageService.deleteFile(platform, filePath);
			storageService.deleteFile(platform, thumbImagePath);
			if (e instanceof RuntimeException) {
				throw (RuntimeException) e;
			}
			throw new ErrorCodeException(FileUploadError);
		}
	}

}
