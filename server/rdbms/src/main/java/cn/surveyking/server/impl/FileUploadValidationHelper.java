// 文件上传魔数校验、扩展名/大小限制与 owner/visibility 越权校验辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.FileUtils;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.UploadFileRequest;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.service.FilePolicyService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.function.BiPredicate;
import java.util.function.Function;
import java.util.function.Predicate;

import static cn.surveyking.server.core.constant.ErrorCode.FileUploadError;

final class FileUploadValidationHelper {

	private FileUploadValidationHelper() {
	}

	static void validateMagicBytes(MultipartFile file, String extName) {
		if (file == null || file.isEmpty() || StringUtils.isBlank(extName)) {
			return;
		}
		String ext = extName.toLowerCase(Locale.ROOT);
		byte[] head = new byte[12];
		int n;
		try (InputStream in = file.getInputStream()) {
			n = in.read(head);
		}
		catch (IOException e) {
			throw new ErrorCodeException(FileUploadError);
		}
		boolean ok = switch (ext) {
			case "pdf" -> n >= 4 && head[0] == '%' && head[1] == 'P' && head[2] == 'D' && head[3] == 'F';
			case "zip", "docx", "xlsx", "pptx" -> n >= 4 && head[0] == 'P' && head[1] == 'K'
					&& ((head[2] == 3 && head[3] == 4) || (head[2] == 5 && head[3] == 6));
			case "doc", "xls", "ppt" -> n >= 4 && (head[0] & 0xFF) == 0xD0 && (head[1] & 0xFF) == 0xCF
					&& (head[2] & 0xFF) == 0x11 && (head[3] & 0xFF) == 0xE0;
			case "mp4", "m4a" -> n >= 8 && head[4] == 'f' && head[5] == 't' && head[6] == 'y' && head[7] == 'p';
			case "mp3" -> n >= 3 && ((head[0] == 'I' && head[1] == 'D' && head[2] == '3')
					|| ((head[0] & 0xFF) == 0xFF && (head[1] & 0xE0) == 0xE0));
			case "webp" -> n >= 12 && head[0] == 'R' && head[1] == 'I' && head[2] == 'F' && head[3] == 'F'
					&& head[8] == 'W' && head[9] == 'E' && head[10] == 'B' && head[11] == 'P';
			case "ico" -> n >= 6 && head[0] == 0x00 && head[1] == 0x00 && (head[2] == 0x01 || head[2] == 0x02)
					&& head[3] == 0x00 && (head[4] != 0 || head[5] != 0);
			case "png" -> n >= 8 && (head[0] & 0xFF) == 0x89 && head[1] == 'P' && head[2] == 'N' && head[3] == 'G'
					&& head[4] == 0x0D && head[5] == 0x0A && head[6] == 0x1A && head[7] == 0x0A;
			case "jpg", "jpeg" -> n >= 3 && (head[0] & 0xFF) == 0xFF && (head[1] & 0xFF) == 0xD8
					&& (head[2] & 0xFF) == 0xFF;
			case "gif" -> n >= 6 && head[0] == 'G' && head[1] == 'I' && head[2] == 'F' && head[3] == '8'
					&& (head[4] == '7' || head[4] == '9') && head[5] == 'a';
			case "bmp" -> n >= 2 && head[0] == 'B' && head[1] == 'M';
			default -> true;
		};
		if (!ok) {
			throw new ErrorCodeException(FileUploadError);
		}
	}

	static void assertQuestionAccepts(SurveySchema uploadSchema, String originalName, String extName,
			Function<SurveySchema, SurveySchema.Attribute> getUploadAttribute, Predicate<String> isSupportImage) {
		if (!isAllowedExtension(extName)) {
			throw new ErrorCodeException(FileUploadError);
		}
		if (uploadSchema != null) {
			SurveySchema.Attribute attribute = getUploadAttribute.apply(uploadSchema);
			String fileAccept = attribute.getFileAccept();
			if (StringUtils.isNotEmpty(fileAccept)) {
				boolean notAllowExtension = Arrays.stream(fileAccept.split(","))
					.map(type -> type.trim().replaceFirst("^\\.", ""))
					.noneMatch(type -> type.equalsIgnoreCase(extName));
				if (notAllowExtension) {
					throw new ErrorCodeException(FileUploadError);
				}
			}
			if ((SurveySchema.QuestionType.Signature.equals(uploadSchema.getType())
					|| SurveySchema.QuestionType.RichText.equals(uploadSchema.getType())
					|| SurveySchema.QuestionType.Barcode.equals(uploadSchema.getType()))
					&& !isSupportImage.test(originalName)) {
				throw new ErrorCodeException(FileUploadError);
			}
		}
	}

	static void assertUploadSize(UploadFileRequest request, SurveySchema uploadSchema, long size,
			FilePolicyService filePolicyService, Function<SurveySchema, SurveySchema.Attribute> getUploadAttribute,
			java.util.function.BiFunction<Double, Long, Long> toBytes, String policyScene) {
		if (size <= 0) {
			throw new ErrorCodeException(FileUploadError);
		}
		long limitMb;
		long limit;
		if (uploadSchema != null) {
			long publicFallbackMb = filePolicyService.effectivePublicMaxFileSizeMb();
			limit = toBytes.apply(getUploadAttribute.apply(uploadSchema).getMaxFileSize(), publicFallbackMb);
			limitMb = Math.max(1L, limit / (1024L * 1024L));
		}
		else if (SecurityContextUtils.isAdmin()) {
			limitMb = filePolicyService.effectiveGlobalMaxFileSizeMb();
			limit = limitMb * 1024L * 1024L;
		}
		else {
			Long policyMb = filePolicyService.effectiveRule(policyScene).getMaxFileSizeMb();
			limitMb = policyMb != null && policyMb > 0 ? Math.min(policyMb, 5120L)
					: filePolicyService.effectiveGlobalMaxFileSizeMb();
			limit = limitMb * 1024L * 1024L;
		}
		if (limit > 0 && size > limit) {
			throw new ErrorCodeException(ErrorCode.FileSizeExceeded,
					"文件超过单文件大小上限（当前上限 " + limitMb + " MB），可在「系统设置 → 存储与上传限制」中调整");
		}
	}

	static boolean isAllowedExtension(String extName) {
		return Arrays.stream(FileUtils.ALLOWED_EXTENSIONS).anyMatch(ext -> ext.equalsIgnoreCase(extName));
	}

	static void assertPolicyAccepts(FilePolicyService filePolicyService, String policyScene, String extName) {
		if (SecurityContextUtils.isAdmin()) {
			return;
		}
		List<String> allowed = filePolicyService.effectiveRule(policyScene).getAllowedTypes();
		if (allowed == null || allowed.isEmpty()) {
			return;
		}
		boolean accepted = allowed.stream().anyMatch(type -> type.equalsIgnoreCase(extName));
		if (!accepted) {
			throw new ErrorCodeException(FileUploadError);
		}
	}

	static void validateUploadOwnerAndVisibility(UploadFileRequest request, String originCourse,
			ProjectMapper projectMapper, RepoMapper repoMapper, AnswerMapper answerMapper,
			Predicate<Boolean> canUploadCourseFile, BiPredicate<Project, String> canWriteProject,
			BiPredicate<Repo, String> canWriteRepo, BiPredicate<String, String> canWriteProjectById) {
		if (Boolean.TRUE.equals(request.getPublicUpload())) {
			request.setOwnerType(null);
			request.setOwnerId(null);
			request.setPublicRead(null);
			return;
		}
		String ownerType = StringUtils.trimToNull(request.getOwnerType());
		String ownerId = StringUtils.trimToNull(request.getOwnerId());
		request.setOwnerType(ownerType);
		request.setOwnerId(ownerId);
		boolean isAdminOrManager = SecurityContextUtils.isAdmin()
				|| SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE);
		if (Boolean.TRUE.equals(request.getPublicRead())
				&& !Boolean.TRUE.equals(request.getAllowAvatarPublicRead())
				&& !canSetPublicRead(isAdminOrManager)) {
			throw new AccessDeniedException("无权限设置公开可读文件");
		}
		if (ownerType == null) {
			return;
		}
		String userId = SecurityContextUtils.getUserId();
		switch (ownerType) {
			case "course" -> {
				if (!canUploadCourseFile.test(isAdminOrManager)) {
					throw new AccessDeniedException("无权限上传课程文件");
				}
			}
			case "project" -> {
				if (ownerId == null) {
					throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
				}
				if (!isAdminOrManager) {
					Project project = projectMapper.selectById(ownerId);
					if (project == null || !canWriteProject.test(project, userId)) {
						throw new AccessDeniedException("无权限向该项目上传文件");
					}
				}
			}
			case "repo" -> {
				if (ownerId == null) {
					throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
				}
				if (!isAdminOrManager) {
					Repo repo = repoMapper.selectById(ownerId);
					if (repo == null || !canWriteRepo.test(repo, userId)) {
						throw new AccessDeniedException("无权限向该题库上传文件");
					}
				}
			}
			case "answer" -> {
				if (ownerId == null) {
					throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
				}
				if (!isAdminOrManager) {
					Answer answer = answerMapper.selectById(ownerId);
					if (answer == null || (!Objects.equals(answer.getCreateBy(), userId)
							&& !canWriteProjectById.test(answer.getProjectId(), userId))) {
						throw new AccessDeniedException("无权限向该答卷绑定文件");
					}
				}
			}
			default -> throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
	}

	static boolean canSetPublicRead(boolean isAdminOrManager) {
		return isAdminOrManager || SecurityContextUtils.hasAuthority("project:create")
				|| SecurityContextUtils.hasAuthority("project:update")
				|| SecurityContextUtils.hasAuthority("repo:create")
				|| SecurityContextUtils.hasAuthority("repo:update")
				|| SecurityContextUtils.hasAuthority("system:setting:update")
				|| SecurityContextUtils.hasAuthority("notice:manage:system")
				|| SecurityContextUtils.hasAuthority("notice:manage:class");
	}

}
