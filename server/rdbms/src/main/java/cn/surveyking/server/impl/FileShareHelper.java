// 文件外链分享的创建、列表、撤销与限流访问辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.FileQuery;
import cn.surveyking.server.domain.dto.FileShareView;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.FileShare;
import cn.surveyking.server.mapper.FileShareMapper;
import cn.surveyking.server.storage.StorageProperties;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import org.apache.commons.lang3.StringUtils;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;

import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Objects;
import java.util.function.BiFunction;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.Supplier;

final class FileShareHelper {

	private FileShareHelper() {
	}

	static FileShareView createShare(String fileId, Integer days, Integer maxDownloads, int maxShareExpireDays,
			String shareUrlPrefix, StorageProperties storageProperties, FileShareMapper fileShareMapper,
			Function<String, File> getById, Consumer<File> assertOwnsOrManager, Supplier<String> newToken) {
		File file = getById.apply(fileId);
		if (file == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		assertOwnsOrManager.accept(file);
		int rawDays = days == null || days <= 0 ? storageProperties.getShareExpireDays() : days;
		int expireDays = Math.min(Math.max(rawDays, 1), maxShareExpireDays);
		FileShare share = new FileShare().setFileId(fileId)
			.setToken(newToken.get())
			.setExpireAt(new Date(System.currentTimeMillis() + expireDays * 24L * 60L * 60L * 1000L))
			.setMaxDownloads(maxDownloads == null || maxDownloads <= 0 ? null : maxDownloads)
			.setDownloadCount(0)
			.setRevoked(false)
			.setCreatedBy(SecurityContextUtils.getUserId())
			.setCreateAt(new Date());
		fileShareMapper.insert(share);
		return toShareView(share, shareUrlPrefix);
	}

	static List<FileShareView> listShares(String fileId, String shareUrlPrefix, FileShareMapper fileShareMapper,
			Function<String, File> getById, Consumer<File> assertOwnsOrManager) {
		if (StringUtils.isBlank(fileId)) {
			return Collections.emptyList();
		}
		File file = getById.apply(fileId);
		if (file == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		assertOwnsOrManager.accept(file);
		Date now = new Date();
		List<FileShare> list = fileShareMapper.selectList(Wrappers.<FileShare>lambdaQuery()
			.eq(FileShare::getFileId, fileId)
			.eq(FileShare::getRevoked, false)
			.and(w -> w.isNull(FileShare::getExpireAt).or().gt(FileShare::getExpireAt, now))
			.orderByDesc(FileShare::getCreateAt));
		return list.stream().map(share -> toShareView(share, shareUrlPrefix)).toList();
	}

	static FileShareView toShareView(FileShare share, String shareUrlPrefix) {
		FileShareView view = new FileShareView();
		view.setId(share.getId());
		view.setToken(share.getToken());
		view.setUrl(shareUrlPrefix + share.getToken());
		view.setExpireAt(share.getExpireAt());
		view.setMaxDownloads(share.getMaxDownloads());
		return view;
	}

	static void revokeShare(String shareId, FileShareMapper fileShareMapper, Function<String, File> getById,
			Consumer<File> assertOwnsOrManager) {
		if (StringUtils.isBlank(shareId)) {
			return;
		}
		FileShare share = fileShareMapper.selectById(shareId);
		if (share == null) {
			return;
		}
		File file = getById.apply(share.getFileId());
		if (file == null) {
			if (!Objects.equals(share.getCreatedBy(), SecurityContextUtils.getUserId())
					&& !SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
				throw new AccessDeniedException("无权限操作该分享链接");
			}
		}
		else {
			assertOwnsOrManager.accept(file);
		}
		fileShareMapper.update(null,
				Wrappers.<FileShare>lambdaUpdate().eq(FileShare::getId, shareId).set(FileShare::getRevoked, true));
	}

	static ResponseEntity<Resource> loadSharedFile(String token, FileShareMapper fileShareMapper,
			Function<String, File> getById, BiFunction<FileQuery, File, ResponseEntity<Resource>> buildFileResponse) {
		if (StringUtils.isBlank(token)) {
			throw new AccessDeniedException("分享链接不存在");
		}
		FileShare share = fileShareMapper.selectOne(Wrappers.<FileShare>lambdaQuery().eq(FileShare::getToken, token));
		if (share == null || Boolean.TRUE.equals(share.getRevoked()) || share.getExpireAt() == null
				|| share.getExpireAt().before(new Date())) {
			throw new AccessDeniedException("分享链接已失效");
		}
		File file = getById.apply(share.getFileId());
		if (file == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		var counter = Wrappers.<FileShare>lambdaUpdate()
			.eq(FileShare::getId, share.getId())
			.setSql("download_count = COALESCE(download_count, 0) + 1");
		if (share.getMaxDownloads() != null && share.getMaxDownloads() > 0) {
			counter.apply("COALESCE(download_count, 0) < max_downloads");
		}
		if (fileShareMapper.update(null, counter) == 0) {
			throw new AccessDeniedException("分享链接已失效");
		}
		ResponseEntity<Resource> response = buildFileResponse.apply(new FileQuery(file.getId()), file);
		HttpHeaders headers = new HttpHeaders();
		headers.putAll(response.getHeaders());
		headers.set(HttpHeaders.CACHE_CONTROL, "private, no-store");
		return ResponseEntity.status(response.getStatusCode()).headers(headers).body(response.getBody());
	}

}
