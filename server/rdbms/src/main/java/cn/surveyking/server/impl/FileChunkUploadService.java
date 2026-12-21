// 通用大文件分片断点续传服务，合并后复用 FileService 统一入库并发布上传完成事件。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.NanoIdUtils;
import cn.surveyking.server.domain.dto.FileView;
import cn.surveyking.server.domain.dto.UploadFileRequest;
import cn.surveyking.server.service.FileService;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.core.io.FileSystemResource;
import org.springframework.stereotype.Service;
import org.springframework.util.FileSystemUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
@Slf4j
public class FileChunkUploadService {

	private static final Pattern SAFE_UPLOAD_ID = Pattern.compile("^[A-Za-z0-9_-]{8,64}$");

	private static final int MAX_CHUNKS = 2000;

	private static final Path CHUNK_ROOT = Path.of(System.getProperty("java.io.tmpdir"), "xuri-file-chunks");

	private final FileService fileService;

	public ChunkInitResponse init(ChunkInitRequest request) {
		if (request == null || StringUtils.isBlank(request.getFileName())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "文件名不能为空");
		}
		if (request.getTotalChunks() == null || request.getTotalChunks() < 1 || request.getTotalChunks() > MAX_CHUNKS) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "分片数量不合法");
		}
		String uploadId = sanitizeOrGenerateId(request.getFingerprint());
		Path dir = resolveUploadDir(uploadId);
		try {
			Files.createDirectories(dir);
		}
		catch (IOException e) {
			throw new ErrorCodeException(ErrorCode.FileUploadError, "初始化分片目录失败");
		}
		List<Integer> uploaded = new ArrayList<>();
		try (Stream<Path> stream = Files.list(dir)) {
			stream.forEach(p -> {
				String name = p.getFileName().toString();
				if (name.endsWith(".part")) {
					try {
						uploaded.add(Integer.parseInt(name.substring(0, name.length() - 5)));
					}
					catch (NumberFormatException ignored) {
					}
				}
			});
		}
		catch (IOException ignored) {
		}
		Collections.sort(uploaded);
		ChunkInitResponse resp = new ChunkInitResponse();
		resp.setUploadId(uploadId);
		resp.setUploadedChunks(uploaded);
		return resp;
	}

	public void uploadPart(String uploadId, int chunkIndex, MultipartFile file) {
		if (chunkIndex < 0 || chunkIndex >= MAX_CHUNKS || file == null || file.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "分片参数不合法");
		}
		Path dir = resolveUploadDir(uploadId);
		try {
			Files.createDirectories(dir);
			Path part = dir.resolve(chunkIndex + ".part").normalize();
			if (!part.startsWith(dir)) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "非法分片路径");
			}
			try (InputStream in = file.getInputStream()) {
				Files.copy(in, part, StandardCopyOption.REPLACE_EXISTING);
			}
		}
		catch (IOException e) {
			throw new ErrorCodeException(ErrorCode.FileUploadError, "保存分片失败");
		}
	}

	public FileView complete(ChunkCompleteRequest request) {
		if (request == null || StringUtils.isBlank(request.getUploadId())
				|| StringUtils.isBlank(request.getFileName()) || request.getTotalChunks() == null
				|| request.getTotalChunks() < 1) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "合并参数不完整");
		}
		Path dir = resolveUploadDir(request.getUploadId());
		Path merged = dir.resolve("merged.bin").normalize();
		try {
			try (OutputStream out = new BufferedOutputStream(Files.newOutputStream(merged))) {
				for (int i = 0; i < request.getTotalChunks(); i++) {
					Path part = dir.resolve(i + ".part").normalize();
					if (!Files.exists(part)) {
						throw new ErrorCodeException(ErrorCode.ValidationError, "缺少分片 " + i);
					}
					Files.copy(part, out);
				}
			}
			MultipartFile multipart = new TempPathMultipartFile("file", request.getFileName(),
					request.getContentType(), merged);
			UploadFileRequest uploadReq = new UploadFileRequest();
			uploadReq.setFile(multipart);
			uploadReq.setFolderId(request.getFolderId());
			uploadReq.setOwnerType(request.getOwnerType());
			uploadReq.setOwnerId(request.getOwnerId());
			uploadReq.setQuestionId(request.getQuestionId());
			uploadReq.setProjectId(request.getProjectId());
			uploadReq.setPublicRead(request.getPublicRead());
			uploadReq.setPublicUpload(false);
			uploadReq.setAllowAvatarPublicRead(false);
			uploadReq.setOptions(request.getOptions());
			return fileService.upload(uploadReq);
		}
		catch (IOException e) {
			throw new ErrorCodeException(ErrorCode.FileUploadError, "合并分片失败");
		}
		finally {
			try {
				FileSystemUtils.deleteRecursively(dir);
			}
			catch (IOException ignored) {
			}
		}
	}

	private String sanitizeOrGenerateId(String fingerprint) {
		if (StringUtils.isNotBlank(fingerprint)) {
			String cleaned = fingerprint.replaceAll("[^A-Za-z0-9_-]", "");
			if (cleaned.length() >= 8) {
				return cleaned.length() > 48 ? cleaned.substring(0, 48) : cleaned;
			}
		}
		return "chk_" + NanoIdUtils.randomNanoId(20);
	}

	private Path resolveUploadDir(String uploadId) {
		if (uploadId == null || !SAFE_UPLOAD_ID.matcher(uploadId).matches()) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "上传会话ID不合法");
		}
		Path root = CHUNK_ROOT.toAbsolutePath().normalize();
		Path dir = root.resolve(uploadId).normalize();
		if (!dir.startsWith(root)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "非法上传目录");
		}
		return dir;
	}

	private static class TempPathMultipartFile implements MultipartFile {

		private final String name;

		private final String originalFilename;

		private final String contentType;

		private final Path path;

		TempPathMultipartFile(String name, String originalFilename, String contentType, Path path) {
			this.name = name;
			this.originalFilename = originalFilename;
			this.contentType = contentType;
			this.path = path;
		}

		@Override
		public String getName() {
			return name;
		}

		@Override
		public String getOriginalFilename() {
			return originalFilename;
		}

		@Override
		public String getContentType() {
			return contentType;
		}

		@Override
		public boolean isEmpty() {
			try {
				return Files.size(path) == 0;
			}
			catch (IOException e) {
				return true;
			}
		}

		@Override
		public long getSize() {
			try {
				return Files.size(path);
			}
			catch (IOException e) {
				return 0L;
			}
		}

		@Override
		public byte[] getBytes() throws IOException {
			return Files.readAllBytes(path);
		}

		@Override
		public InputStream getInputStream() throws IOException {
			return Files.newInputStream(path);
		}

		@Override
		public org.springframework.core.io.Resource getResource() {
			return new FileSystemResource(path);
		}

		@Override
		public void transferTo(java.io.File dest) throws IOException {
			Files.copy(path, dest.toPath(), StandardCopyOption.REPLACE_EXISTING);
		}
	}

	@Data
	public static class ChunkInitRequest {
		private String fileName;
		private Long fileSize;
		private Integer totalChunks;
		private String fingerprint;
	}

	@Data
	public static class ChunkInitResponse {
		private String uploadId;
		private List<Integer> uploadedChunks;
	}

	@Data
	public static class ChunkCompleteRequest {
		private String uploadId;
		private String fileName;
		private String contentType;
		private Integer totalChunks;
		private String folderId;
		private String ownerType;
		private String ownerId;
		private String questionId;
		private String projectId;
		private Boolean publicRead;
		private Map<String, Object> options;
	}

}
