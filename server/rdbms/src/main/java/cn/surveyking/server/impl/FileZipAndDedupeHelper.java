// 文件批量 ZIP 打包、SHA-256 去重与同内容记录复用辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.event.FileUploadedEvent;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.FileView;
import cn.surveyking.server.domain.dto.UploadFileRequest;
import cn.surveyking.server.domain.mapper.FileViewMapper;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.service.FileRefService;
import cn.surveyking.server.storage.StorageProperties;
import cn.surveyking.server.storage.StorageService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.multipart.MultipartFile;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

@Slf4j
final class FileZipAndDedupeHelper {

	private FileZipAndDedupeHelper() {
	}

	static Resource zipFiles(Collection<String> fileIds, Function<List<String>, List<String>> normalizeIds,
			StorageProperties storageProperties, Function<String, File> getById,
			FilePermissionEvaluator permissionEvaluator, StorageService storageService,
			Function<File, String> platformOf) throws IOException {
		List<String> ids = normalizeIds.apply(fileIds == null ? List.of() : new ArrayList<>(fileIds));
		if (ids.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		if (ids.size() > storageProperties.getMaxListIds()) {
			throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
		List<File> files = new ArrayList<>();
		List<String> skipped = new ArrayList<>();
		for (String id : ids) {
			File file = getById.apply(id);
			if (file == null) {
				skipped.add(id + "：文件不存在");
				continue;
			}
			if (!permissionEvaluator.canRead(file)) {
				skipped.add(id + "：无读取权限");
				continue;
			}
			files.add(file);
		}
		if (files.isEmpty()) {
			throw new AccessDeniedException("选中的文件都没有读取权限");
		}
		Path tempZip = Files.createTempFile("xuri-zip-", ".zip");
		Set<String> usedNames = new HashSet<>();
		long maxZipBytes = 512L * 1024 * 1024;
		long writtenBytes = 0L;
		try (ZipOutputStream zout = new ZipOutputStream(Files.newOutputStream(tempZip), StandardCharsets.UTF_8)) {
			for (File file : files) {
				if (writtenBytes >= maxZipBytes || (file.getFileSize() != null && file.getFileSize() > 0
						&& writtenBytes + file.getFileSize() > maxZipBytes)) {
					skipped.add(file.getOriginalName() + "：超过批量打包大小上限");
					continue;
				}
				String entryName = uniqueEntryName(file.getOriginalName(), usedNames);
				try (InputStream input = storageService.downloadAsStream(platformOf.apply(file), file.getFilePath())) {
					zout.putNextEntry(new ZipEntry(entryName));
					byte[] buf = new byte[8192];
					int read;
					while ((read = input.read(buf)) != -1) {
						if (writtenBytes + read > maxZipBytes) {
							throw new ErrorCodeException(ErrorCode.FileSizeExceeded);
						}
						zout.write(buf, 0, read);
						writtenBytes += read;
					}
					zout.closeEntry();
				}
				catch (ErrorCodeException e) {
					throw e;
				}
				catch (RuntimeException | IOException e) {
					log.warn("批量打包跳过文件 id={} name={}", file.getId(), file.getOriginalName(), e);
					skipped.add(file.getOriginalName() + "：文件读取失败");
				}
			}
			if (!skipped.isEmpty()) {
				zout.putNextEntry(new ZipEntry("skipped.txt"));
				zout.write(String.join("\n", skipped).getBytes(StandardCharsets.UTF_8));
				zout.closeEntry();
			}
		}
		catch (Exception e) {
			Files.deleteIfExists(tempZip);
			throw e;
		}
		InputStream zipStream = new FilterInputStream(Files.newInputStream(tempZip)) {
			@Override
			public void close() throws IOException {
				try {
					super.close();
				}
				finally {
					Files.deleteIfExists(tempZip);
				}
			}
		};
		return new InputStreamResource(zipStream);
	}

	static String sha256Of(MultipartFile uploadFile, long maxBytes) {
		try {
			if (uploadFile == null || uploadFile.getSize() <= 0 || uploadFile.getSize() > maxBytes) {
				return null;
			}
			byte[] bytes = uploadFile.getBytes();
			MessageDigest digest = MessageDigest.getInstance("SHA-256");
			return HexFormat.of().formatHex(digest.digest(bytes));
		}
		catch (Exception e) {
			log.debug("计算 sha256 失败，跳过查重", e);
			return null;
		}
	}

	static FileView reuseSameContent(Object eventSource, UploadFileRequest request, String hash,
			Function<com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<File>, File> getOne,
			FileRefService fileRefService, ApplicationEventPublisher eventPublisher, FileViewMapper fileViewMapper) {
		String currentUserId = SecurityContextUtils.getUserId();
		if (StringUtils.isBlank(currentUserId) || AppConsts.ANONYMOUS_USER_ID.equals(currentUserId)) {
			return null;
		}
		int sharedFlag = Boolean.TRUE.equals(request.getPublicRead()) ? 1 : 0;
		var query = Wrappers.<File>lambdaQuery()
			.eq(File::getSha256, hash)
			.ne(File::getDeleted, true)
			.eq(File::getCreateBy, currentUserId)
			.eq(File::getShared, sharedFlag)
			.eq(File::getVisibility, sharedFlag);
		if (StringUtils.isNotBlank(request.getFolderId())) {
			query.eq(File::getFolderId, request.getFolderId().trim());
		}
		else {
			query.isNull(File::getFolderId);
		}
		File existing = getOne.apply(query.orderByAsc(File::getCreateAt).last("limit 1"));
		if (existing == null) {
			return null;
		}
		if (StringUtils.isNotBlank(request.getOwnerType()) && StringUtils.isNotBlank(request.getOwnerId())) {
			fileRefService.bind(existing.getId(), request.getOwnerType(), request.getOwnerId(),
					request.getQuestionId());
		}
		if (eventPublisher != null && request.getOptions() != null && !request.getOptions().isEmpty()) {
			eventPublisher.publishEvent(new FileUploadedEvent(eventSource, existing.getId(),
					existing.getOriginalName(), existing.getMimeType(), existing.getFileSize(),
					existing.getStoragePlatform(), existing.getFilePath(), existing.getOrigin(),
					existing.getCreateBy(), request.getOptions()));
		}
		FileView view = fileViewMapper.toView(existing);
		view.setDuplicate(true);
		return view;
	}

	static String uniqueEntryName(String originalName, Set<String> used) {
		String name = StringUtils.isBlank(originalName) ? "file" : originalName.replaceAll("[\\\\/:*?\"<>|]", "_");
		if (used.add(name)) {
			return name;
		}
		String base = name;
		String ext = "";
		int dot = name.lastIndexOf('.');
		if (dot > 0) {
			base = name.substring(0, dot);
			ext = name.substring(dot);
		}
		for (int i = 2;; i++) {
			String candidate = base + "(" + i + ")" + ext;
			if (used.add(candidate)) {
				return candidate;
			}
		}
	}

}
