// 文件命名/路径策略、配额/速率限制、对象写权限与外部存储扩展判定辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.LocalStorageNameStrategyEnum;
import cn.surveyking.server.core.constant.LocalStoragePathStrategyEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.extension.FileExternalStorageExtension;
import cn.surveyking.server.core.uitls.ContextHelper;
import cn.surveyking.server.core.uitls.IPUtils;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.UploadFileRequest;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.FileFolder;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.ProjectPartner;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.RepoPartner;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.mapper.ProjectPartnerMapper;
import cn.surveyking.server.mapper.RepoPartnerMapper;
import cn.surveyking.server.service.UserDeptScopeService;
import cn.surveyking.server.storage.StorageProperties;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import jakarta.servlet.http.HttpServletRequest;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.ObjectProvider;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.Collectors;

import static cn.surveyking.server.core.constant.ErrorCode.FileUploadError;

final class FilePathAndAccessHelper {

	private FilePathAndAccessHelper() {
	}

	static String getFileNameByStrategy(StorageProperties storageProperties, AtomicLong seq, String originalName) {
		String strategy = storageProperties.getLocal().getNameStrategy();
		int idx = originalName.lastIndexOf('.');
		if (idx <= 0 || idx == originalName.length() - 1) {
			throw new ErrorCodeException(FileUploadError);
		}
		String fileType = originalName.substring(idx);
		if (LocalStorageNameStrategyEnum.SEQ_ADN_ORIGINAL_NAME.getStrategy().equals(strategy)) {
			return seq.incrementAndGet() + "_" + originalName;
		}
		else if (LocalStorageNameStrategyEnum.ORIGINAL_NAME_AND_SEQ.getStrategy().equals(strategy)) {
			return originalName.substring(0, idx) + "_" + seq.incrementAndGet() + fileType;
		}
		else if (LocalStorageNameStrategyEnum.SEQ.getStrategy().equals(strategy)) {
			return seq.incrementAndGet() + fileType;
		}
		else {
			return UUID.randomUUID().toString().replace("-", "") + fileType;
		}
	}

	static String getFilePathByStrategy(StorageProperties storageProperties, UploadFileRequest request, String fileId,
			String fileName) {
		String strategy = storageProperties.getLocal().getPathStrategy();
		if (LocalStoragePathStrategyEnum.BY_ID.getStrategy().equals(strategy)) {
			String basePath = sanitizeBasePath(request.getBasePath());
			return (StringUtils.isBlank(basePath) ? "" : basePath + java.io.File.separator) + fileId
					+ java.io.File.separator + fileName;
		}
		else if (LocalStoragePathStrategyEnum.BY_DATE.getStrategy().equals(strategy)) {
			String dateFormat = storageProperties.getLocal().getDateFormat();
			DateTimeFormatter dateTimeFormatter = DateTimeFormatter.ofPattern(dateFormat);
			dateFormat = LocalDate.now().format(dateTimeFormatter)
				.replace("/", java.io.File.separator)
				.replace("\\", java.io.File.separator);
			return dateFormat + java.io.File.separator + fileId + java.io.File.separator + fileName;
		}
		else {
			return fileId + java.io.File.separator + fileName;
		}
	}

	static String sanitizeBasePath(String basePath) {
		if (StringUtils.isBlank(basePath)) {
			return null;
		}
		if (basePath.length() > 256 || basePath.startsWith("/") || basePath.startsWith("\\")) {
			throw new ErrorCodeException(FileUploadError);
		}
		return Arrays.stream(basePath.replace('\\', '/').split("/", -1))
			.map(FilePathAndAccessHelper::safePathSegment)
			.collect(Collectors.joining(java.io.File.separator));
	}

	static String safePathSegment(String value) {
		if (StringUtils.isBlank(value) || !value.matches("[a-zA-Z0-9_-]{1,128}")) {
			throw new ErrorCodeException(FileUploadError);
		}
		return value;
	}

	static String validateOriginalFilename(String originalName) {
		if (StringUtils.isBlank(originalName) || originalName.length() > 255 || ".".equals(originalName)
				|| "..".equals(originalName) || originalName.indexOf('/') >= 0 || originalName.indexOf('\\') >= 0
				|| originalName.chars().anyMatch(ch -> ch == 0 || ch < 0x20 || ch == 0x7f)) {
			throw new ErrorCodeException(FileUploadError);
		}
		return originalName;
	}

	static SurveySchema findUploadSchema(SurveySchema root, String questionId,
			Set<SurveySchema.QuestionType> publicUploadTypes) {
		if (root == null || StringUtils.isBlank(questionId)) {
			return null;
		}
		if (questionId.equals(root.getId()) && root.getType() != null
				&& (SurveySchema.QuestionType.dataType().contains(root.getType())
						|| publicUploadTypes.contains(root.getType()))) {
			return root;
		}
		if (root.getChildren() != null) {
			for (SurveySchema child : root.getChildren()) {
				SurveySchema hit = findUploadSchema(child, questionId, publicUploadTypes);
				if (hit != null) {
					return hit;
				}
			}
		}
		return null;
	}

	static void assertProjectStorageQuota(StorageProperties storageProperties, FileMapper fileMapper, String projectId,
			long newFileSize) {
		long quota = megabytesToBytes(storageProperties.getMaxProjectStorageMb());
		Long currentSize = fileMapper.selectTotalSizeByProjectId(projectId);
		if (exceedsQuota(Optional.ofNullable(currentSize).orElse(0L), newFileSize, quota)) {
			throw new ErrorCodeException(ErrorCode.FileStorageQuotaExceeded);
		}
		long totalQuota = megabytesToBytes(storageProperties.getMaxTotalPublicStorageMb());
		Long totalSize = fileMapper.selectTotalPublicSize();
		if (exceedsQuota(Optional.ofNullable(totalSize).orElse(0L), newFileSize, totalQuota)) {
			throw new ErrorCodeException(ErrorCode.FileStorageQuotaExceeded);
		}
	}

	static boolean exceedsQuota(long currentSize, long newFileSize, long quota) {
		return quota > 0 && (newFileSize > quota || currentSize > quota - newFileSize);
	}

	static long megabytesToBytes(long megabytes) {
		if (megabytes <= 0) {
			return 0;
		}
		try {
			return Math.multiplyExact(megabytes, 1024L * 1024L);
		}
		catch (ArithmeticException e) {
			return Long.MAX_VALUE;
		}
	}

	static void assertPublicUploadRate(StorageProperties storageProperties, String projectId,
			java.util.function.BiPredicate<String, Integer> acquire) {
		HttpServletRequest httpRequest = ContextHelper.getCurrentHttpRequest();
		String remoteAddress = httpRequest == null ? "unknown" : IPUtils.getClientIpAddress(httpRequest);
		if (!acquire.test("client:" + remoteAddress, storageProperties.getMaxPublicUploadsPerMinute())
				|| !acquire.test("project:" + projectId, storageProperties.getMaxPublicUploadsPerProjectPerMinute())) {
			throw new ErrorCodeException(ErrorCode.FileUploadRateExceeded);
		}
	}

	static boolean canWriteProject(Project project, String userId, ProjectPartnerMapper projectPartnerMapper,
			UserDeptScopeService userDeptScopeService) {
		if (Objects.equals(project.getCreateBy(), userId)) {
			return true;
		}
		if (projectPartnerMapper != null && StringUtils.isNotBlank(userId)) {
			Set<String> deptScope = userDeptScopeService != null ? userDeptScopeService.resolveDeptScope(userId)
					: Collections.emptySet();
			return projectPartnerMapper.selectCount(Wrappers.<ProjectPartner>lambdaQuery()
					.eq(ProjectPartner::getProjectId, project.getId())
					.and(w -> {
						w.eq(ProjectPartner::getUserId, userId);
						if (deptScope != null && !deptScope.isEmpty()) {
							w.or().isNotNull(ProjectPartner::getGroupId).in(ProjectPartner::getGroupId, deptScope);
						}
					})) > 0;
		}
		return false;
	}

	static boolean canWriteRepo(Repo repo, String userId, RepoPartnerMapper repoPartnerMapper,
			UserDeptScopeService userDeptScopeService) {
		if (Objects.equals(repo.getCreateBy(), userId)) {
			return true;
		}
		if (repoPartnerMapper != null && StringUtils.isNotBlank(userId)) {
			Set<String> deptScope = userDeptScopeService != null ? userDeptScopeService.resolveDeptScope(userId)
					: Collections.emptySet();
			return repoPartnerMapper.selectList(Wrappers.<RepoPartner>lambdaQuery()
					.eq(RepoPartner::getRepoId, repo.getId())
					.and(w -> {
						w.eq(RepoPartner::getUserId, userId);
						if (deptScope != null && !deptScope.isEmpty()) {
							w.or().isNotNull(RepoPartner::getDeptId).in(RepoPartner::getDeptId, deptScope);
						}
					}))
					.stream()
					.anyMatch(p -> (p.getAccessLevel() == null ? 2 : p.getAccessLevel()) >= 2);
		}
		return false;
	}

	static Optional<String> resolveExternalDownloadUrl(
			ObjectProvider<List<FileExternalStorageExtension>> provider, File file, int expireSeconds) {
		if (provider == null) {
			return Optional.empty();
		}
		List<FileExternalStorageExtension> exts = provider.getIfAvailable();
		if (exts == null || exts.isEmpty()) {
			return Optional.empty();
		}
		for (FileExternalStorageExtension ext : exts) {
			Optional<String> url = ext.resolveDownloadUrl(file.getId(), file.getOrigin(),
					file.getStoragePlatform(), file.getFilePath(), expireSeconds);
			if (url.isPresent()) {
				return url;
			}
		}
		return Optional.empty();
	}

	static boolean shouldSkipPhysicalDelete(
			ObjectProvider<List<FileExternalStorageExtension>> provider, File file) {
		if (file != null && ("mount".equals(file.getOrigin()) || "external".equals(file.getOrigin()))) {
			return true;
		}
		if (provider == null) {
			return false;
		}
		List<FileExternalStorageExtension> exts = provider.getIfAvailable();
		if (exts == null || exts.isEmpty()) {
			return false;
		}
		for (FileExternalStorageExtension ext : exts) {
			if (ext.shouldSkipPhysicalDelete(file.getId(), file.getOrigin(), file.getStoragePlatform())) {
				return true;
			}
		}
		return false;
	}

	static boolean isExternalReadOnlyFolder(
			ObjectProvider<List<FileExternalStorageExtension>> provider, FileFolder folder) {
		if (folder != null && "oss_mount".equals(folder.getBizType())) {
			return true;
		}
		if (provider == null) {
			return false;
		}
		List<FileExternalStorageExtension> exts = provider.getIfAvailable();
		if (exts == null || exts.isEmpty()) {
			return false;
		}
		for (FileExternalStorageExtension ext : exts) {
			if (ext.isReadOnlyFolder(folder.getId(), folder.getBizType(), folder.getBizId())) {
				return true;
			}
		}
		return false;
	}

}
