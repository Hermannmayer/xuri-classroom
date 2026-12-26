// 文件下载/预览响应构造、HTTP Range 断点续传与 MediaType 判定辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.HTTPUtils;
import cn.surveyking.server.domain.dto.FileQuery;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.storage.StorageService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpRange;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;

final class FileDownloadHelper {

	private FileDownloadHelper() {
	}

	static ResponseEntity<Resource> buildFileResponse(FileQuery query, File file, Set<String> safeInlineExts,
			Map<String, String> extraMediaTypes, StorageService storageService, Function<File, String> platformOf,
			Function<File, Optional<String>> resolveExternalUrl) {
		HttpHeaders headers = new HttpHeaders();
		if (query.getHeaders() != null) {
			headers.putAll(query.getHeaders());
		}
		headers.set("X-Content-Type-Options", "nosniff");
		boolean safeInline = query.getDispositionType() == AppConsts.DispositionTypeEnum.inline
				&& isSafeInline(file, safeInlineExts);
		String ext = StringUtils.substringAfterLast(StringUtils.defaultString(file.getOriginalName()), ".")
			.toLowerCase(Locale.ROOT);
		if (safeInline) {
			String csp = "pdf".equals(ext) ? "default-src 'none'; object-src 'self'; frame-ancestors 'self'"
					: "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'none'; script-src 'none'; sandbox";
			headers.set("Content-Security-Policy", csp);
		}
		MediaType responseMediaType = safeInline ? resolveMediaType(file.getOriginalName(), extraMediaTypes)
				: MediaType.APPLICATION_OCTET_STREAM;
		String contentDisposition = safeInline
				? HTTPUtils.getContentDispositionValue(file.getOriginalName(),
						AppConsts.DispositionTypeEnum.inline.name())
				: HTTPUtils.getContentDispositionValue(file.getOriginalName());
		boolean thumb = query.getId().contains("@");
		if (!thumb) {
			Optional<String> externalUrl = resolveExternalUrl.apply(file);
			if (externalUrl.isPresent()) {
				return ResponseEntity.status(HttpStatus.FOUND)
					.location(URI.create(externalUrl.get()))
					.header(HttpHeaders.CACHE_CONTROL, "private, no-store")
					.build();
			}
		}
		String filePath = thumb ? file.getThumbFilePath() : file.getFilePath();
		if (StringUtils.isBlank(filePath)) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		long fileSize = !thumb && file.getFileSize() != null && file.getFileSize() > 0 ? file.getFileSize() : -1L;
		String rangeHeader = currentRangeHeader();
		if (fileSize > 0) {
			headers.set(HttpHeaders.ACCEPT_RANGES, "bytes");
		}
		if (fileSize > 0 && StringUtils.isNotBlank(rangeHeader)) {
			String presigned = storageService.presignedDownloadUrl(platformOf.apply(file), filePath, 300);
			if (StringUtils.isNotBlank(presigned)) {
				return ResponseEntity.status(HttpStatus.FOUND)
					.location(URI.create(presigned))
					.header(HttpHeaders.CACHE_CONTROL, "private, no-store")
					.build();
			}
			List<HttpRange> ranges;
			try {
				ranges = HttpRange.parseRanges(rangeHeader);
			}
			catch (IllegalArgumentException e) {
				return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
					.header(HttpHeaders.CONTENT_RANGE, "bytes */" + fileSize)
					.build();
			}
			if (ranges.size() == 1) {
				HttpRange range = ranges.get(0);
				long start = range.getRangeStart(fileSize);
				long end = range.getRangeEnd(fileSize);
				if (start >= fileSize || end < start) {
					return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
						.header(HttpHeaders.CONTENT_RANGE, "bytes */" + fileSize)
						.build();
				}
				long length = end - start + 1;
				InputStream stream = openRangeStream(storageService, platformOf.apply(file), filePath, start, length);
				return ResponseEntity.status(HttpStatus.PARTIAL_CONTENT)
					.contentType(responseMediaType)
					.headers(headers)
					.header(HttpHeaders.CONTENT_DISPOSITION, contentDisposition)
					.header(HttpHeaders.CONTENT_RANGE, "bytes " + start + "-" + end + "/" + fileSize)
					.contentLength(length)
					.body(new InputStreamResource(stream));
			}
		}
		ResponseEntity.BodyBuilder builder = ResponseEntity.ok()
			.contentType(responseMediaType)
			.headers(headers)
			.header(HttpHeaders.CONTENT_DISPOSITION, contentDisposition);
		if (fileSize > 0) {
			builder.contentLength(fileSize);
		}
		return builder.body(new InputStreamResource(storageService.downloadAsStream(platformOf.apply(file), filePath)));
	}

	static String currentRangeHeader() {
		RequestAttributes attrs = RequestContextHolder.getRequestAttributes();
		if (attrs instanceof ServletRequestAttributes servletAttrs) {
			return servletAttrs.getRequest().getHeader(HttpHeaders.RANGE);
		}
		return null;
	}

	static InputStream openRangeStream(StorageService storageService, String platform, String filePath, long start,
			long length) {
		try {
			return storageService.downloadRangeAsStream(platform, filePath, start, length);
		}
		catch (IOException e) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
	}

	static MediaType resolveMediaType(String originalName, Map<String, String> extraMediaTypes) {
		String ext = StringUtils.substringAfterLast(StringUtils.defaultString(originalName), ".")
			.toLowerCase(Locale.ROOT);
		String extra = extraMediaTypes.get(ext);
		if (extra != null) {
			return MediaType.parseMediaType(extra);
		}
		return MediaTypeFactory.getMediaType(originalName).orElse(MediaType.APPLICATION_OCTET_STREAM);
	}

	static boolean isSafeInline(File file, Set<String> safeInlineExts) {
		String extName = StringUtils.substringAfterLast(file.getOriginalName(), ".");
		return StringUtils.isNotBlank(extName) && safeInlineExts.contains(extName.toLowerCase(Locale.ROOT));
	}

}
