// 通用大文件分片断点续传服务，合并后复用 FileService 统一入库并发布上传完成事件。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.NanoIdUtils;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.FileView;
import cn.surveyking.server.domain.dto.UploadFileRequest;
import cn.surveyking.server.service.FilePolicyService;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.storage.StorageProperties;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.FileSystemResource;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.util.FileSystemUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Properties;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
@Slf4j
public class FileChunkUploadService {

	private static final Pattern SAFE_UPLOAD_ID = Pattern.compile("^[A-Za-z0-9_-]{8,64}$");

	private static final Pattern SAFE_USER_SEG = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");

	private static final int MAX_CHUNKS = 2000;

	private static final long MAX_PART_BYTES = 32L * 1024 * 1024;

	private static final long MAX_TOTAL_BYTES = 5L * 1024 * 1024 * 1024;

	private static final long MAX_IN_MEMORY_BYTES = 50L * 1024 * 1024;

	private static final int MAX_ACTIVE_SESSIONS_PER_USER = 20;

	private static final int LOCK_STRIPES = 64;

	private static final String META_FILE = ".meta";

	private final Object[] completeLockStripes = createLockStripes();

	private static Object[] createLockStripes() {
		Object[] locks = new Object[LOCK_STRIPES];
		for (int i = 0; i < LOCK_STRIPES; i++) {
			locks[i] = new Object();
		}
		return locks;
	}

	private Object lockFor(String key) {
		return completeLockStripes[Math.floorMod(key.hashCode(), LOCK_STRIPES)];
	}

	private final FileService fileService;

	private final StorageProperties storageProperties;

	@Autowired(required = false)
	private FilePolicyService filePolicyService;

	public ChunkInitResponse init(ChunkInitRequest request) {
		String userId = requireCurrentUserId();
		if (request == null || StringUtils.isBlank(request.getFileName())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "文件名不能为空");
		}
		if (request.getTotalChunks() == null || request.getTotalChunks() < 1 || request.getTotalChunks() > MAX_CHUNKS) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "分片数量不合法");
		}
		if (request.getFileSize() == null || request.getFileSize() <= 0 || request.getFileSize() > MAX_TOTAL_BYTES) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "文件大小超出允许范围（最大 5120 MB）");
		}
		if (filePolicyService != null) {
			Object maxMbObj = filePolicyService.effectivePolicyForCurrentUser(request.getScene()).get("maxFileSizeMb");
			if (maxMbObj instanceof Number maxMbNum && maxMbNum.longValue() > 0) {
				long maxMb = maxMbNum.longValue();
				long maxBytes = maxMb * 1024L * 1024L;
				if (request.getFileSize() > maxBytes) {
					throw new ErrorCodeException(ErrorCode.FileSizeExceeded,
							"文件超过单文件大小上限（当前上限 " + maxMb + " MB），可在「系统设置 → 存储与上传限制」中调整");
				}
			}
		}
		String ext = extractExtension(request.getFileName());
		if (StringUtils.isNotBlank(ext) && FORBIDDEN_EXTENSIONS.contains(ext)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "不允许上传该文件类型: " + ext);
		}
		String uploadId = sanitizeOrGenerateId(request.getFingerprint());
		Path dir = resolveUploadDir(userId, uploadId);
		try {
			if (!Files.exists(dir)) {
				long activeCount = countActiveSessions(userId);
				if (activeCount >= MAX_ACTIVE_SESSIONS_PER_USER) {
					throw new ErrorCodeException(ErrorCode.ValidationError, "当前并发分片上传任务过多，请稍后再试");
				}
			}
			Files.createDirectories(dir);
			writeMetaIfAbsent(dir, userId, request.getTotalChunks(), request.getFileSize());
			verifyMetaOwner(dir, userId);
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
		String userId = requireCurrentUserId();
		if (chunkIndex < 0 || chunkIndex >= MAX_CHUNKS || file == null || file.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "分片参数不合法");
		}
		if (file.getSize() > MAX_PART_BYTES) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "单个分片大小超出限制");
		}
		Path dir = resolveUploadDir(userId, uploadId);
		Path tmpPart = dir.resolve(chunkIndex + ".part.tmp").normalize();
		Path part = dir.resolve(chunkIndex + ".part").normalize();
		if (!tmpPart.startsWith(dir) || !part.startsWith(dir)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "非法分片路径");
		}
		try {
			if (!Files.isDirectory(dir)) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "上传会话不存在或已过期");
			}
			Properties meta = loadAndVerifyMeta(dir, userId);
			int metaTotalChunks = parseIntProp(meta.getProperty("totalChunks"), MAX_CHUNKS);
			if (chunkIndex >= metaTotalChunks) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "分片索引超出初始化范围");
			}
			long declaredSize = parseLongProp(meta.getProperty("fileSize"), MAX_TOTAL_BYTES);
			long maxAllowedCumulative = Math.min(MAX_TOTAL_BYTES, declaredSize + MAX_PART_BYTES);
			if (estimateUploadedBytes(dir) + file.getSize() > maxAllowedCumulative) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "累计上传分片大小超出声明限制");
			}
			try (InputStream in = file.getInputStream()) {
				Files.copy(in, tmpPart, StandardCopyOption.REPLACE_EXISTING);
			}
			try {
				Files.move(tmpPart, part, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
			}
			catch (AtomicMoveNotSupportedException ex) {
				Files.move(tmpPart, part, StandardCopyOption.REPLACE_EXISTING);
			}
		}
		catch (IOException e) {
			try {
				Files.deleteIfExists(tmpPart);
			}
			catch (IOException ignored) {
			}
			throw new ErrorCodeException(ErrorCode.FileUploadError, "保存分片失败");
		}
	}

	public FileView complete(ChunkCompleteRequest request) {
		String userId = requireCurrentUserId();
		if (request == null || StringUtils.isBlank(request.getUploadId())
				|| StringUtils.isBlank(request.getFileName()) || request.getTotalChunks() == null
				|| request.getTotalChunks() < 1 || request.getTotalChunks() > MAX_CHUNKS) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "合并参数不完整");
		}
		String lockKey = userId + ":" + request.getUploadId();
		synchronized (lockFor(lockKey)) {
			return doComplete(userId, request);
		}
	}

	/** 主动取消并清理当前用户的分片会话临时目录。 */
	public void abort(String uploadId) {
		String userId = requireCurrentUserId();
		Path dir = resolveUploadDir(userId, uploadId);
		if (!Files.isDirectory(dir)) {
			return;
		}
		String lockKey = userId + ":" + uploadId;
		synchronized (lockFor(lockKey)) {
			try {
				verifyMetaOwner(dir, userId);
				FileSystemUtils.deleteRecursively(dir);
			}
			catch (IOException e) {
				log.warn("[chunk-abort] 清理分片目录失败 uploadId={}", uploadId, e);
			}
		}
	}

	private FileView doComplete(String userId, ChunkCompleteRequest request) {
		Path dir = resolveUploadDir(userId, request.getUploadId());
		if (!Files.isDirectory(dir)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "上传会话不存在或已过期");
		}
		Path merged = dir.resolve("merged.bin").normalize();
		boolean succeeded = false;
		try {
			Properties meta = loadAndVerifyMeta(dir, userId);
			int metaTotalChunks = parseIntProp(meta.getProperty("totalChunks"), -1);
			if (metaTotalChunks > 0 && !Objects.equals(request.getTotalChunks(), metaTotalChunks)) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "分片总数与初始化不一致");
			}
			long totalBytes = 0L;
			try (OutputStream out = new BufferedOutputStream(Files.newOutputStream(merged))) {
				for (int i = 0; i < request.getTotalChunks(); i++) {
					Path part = dir.resolve(i + ".part").normalize();
					if (!Files.exists(part)) {
						throw new ErrorCodeException(ErrorCode.ValidationError, "缺少分片 " + i);
					}
					totalBytes += Files.size(part);
					if (totalBytes > MAX_TOTAL_BYTES) {
						throw new ErrorCodeException(ErrorCode.ValidationError, "合并文件大小超出限制");
					}
					Files.copy(part, out);
				}
			}
			String safeContentType = guessSafeContentType(request.getFileName(), request.getContentType());
			MultipartFile multipart = new TempPathMultipartFile("file", request.getFileName(),
					safeContentType, merged);
			UploadFileRequest uploadReq = new UploadFileRequest();
			uploadReq.setFile(multipart);
			uploadReq.setFileType(StorageTypeEnum.FILE_CABINET.getType());
			uploadReq.setFolderId(request.getFolderId());
			uploadReq.setOwnerType(request.getOwnerType());
			uploadReq.setOwnerId(request.getOwnerId());
			uploadReq.setQuestionId(request.getQuestionId());
			uploadReq.setProjectId(request.getProjectId());
			uploadReq.setPublicRead(request.getPublicRead());
			uploadReq.setPublicUpload(false);
			uploadReq.setAllowAvatarPublicRead(false);
			uploadReq.setOptions(request.getOptions());
			FileView result = fileService.upload(uploadReq);
			succeeded = true;
			return result;
		}
		catch (IOException e) {
			throw new ErrorCodeException(ErrorCode.FileUploadError, "合并分片失败");
		}
		finally {
			try {
				if (succeeded) {
					FileSystemUtils.deleteRecursively(dir);
				}
				else {
					Files.deleteIfExists(merged);
				}
			}
			catch (IOException ignored) {
			}
		}
	}

	/** 每小时清理超过 12 小时未合并的废弃分片目录 */
	@Scheduled(cron = "0 15 * * * ?")
	public void cleanupExpiredChunks() {
		Path root = resolveChunkRoot();
		if (!Files.isDirectory(root)) {
			return;
		}
		Instant cutoff = Instant.now().minus(12, ChronoUnit.HOURS);
		try (Stream<Path> userDirs = Files.list(root)) {
			userDirs.filter(Files::isDirectory).forEach(userDir -> {
				try (Stream<Path> sessions = Files.list(userDir)) {
					sessions.filter(Files::isDirectory).forEach(sessionDir -> {
						try {
							Instant modified = Files.getLastModifiedTime(sessionDir).toInstant();
							if (modified.isBefore(cutoff)) {
								FileSystemUtils.deleteRecursively(sessionDir);
							}
						}
						catch (IOException ignored) {
						}
					});
				}
				catch (IOException ignored) {
				}
			});
		}
		catch (IOException ex) {
			log.warn("[chunk-gc] 清理过期分片目录失败", ex);
		}
	}

	private String requireCurrentUserId() {
		String userId = SecurityContextUtils.getUserId();
		if (StringUtils.isBlank(userId)) {
			throw new AccessDeniedException("未登录用户无法执行分片上传");
		}
		String cleaned = userId.replaceAll("[^A-Za-z0-9_-]", "_");
		if (!SAFE_USER_SEG.matcher(cleaned).matches()) {
			throw new AccessDeniedException("用户标识异常");
		}
		return cleaned;
	}

	private void writeMetaIfAbsent(Path dir, String userId, int totalChunks, Long fileSize) throws IOException {
		Path metaPath = dir.resolve(META_FILE);
		if (Files.exists(metaPath)) {
			return;
		}
		Properties props = new Properties();
		props.setProperty("owner", userId);
		props.setProperty("totalChunks", String.valueOf(totalChunks));
		if (fileSize != null) {
			props.setProperty("fileSize", String.valueOf(fileSize));
		}
		try (OutputStream out = Files.newOutputStream(metaPath)) {
			props.store(out, "xuri chunk upload session");
		}
	}

	private static final java.util.Set<String> FORBIDDEN_EXTENSIONS = java.util.Set.of(
			"exe", "bat", "cmd", "sh", "jsp", "jspx", "php", "asp", "aspx", "jar", "war", "class");

	private void verifyMetaOwner(Path dir, String userId) throws IOException {
		loadAndVerifyMeta(dir, userId);
	}

	private Properties loadAndVerifyMeta(Path dir, String userId) throws IOException {
		Path metaPath = dir.resolve(META_FILE);
		if (!Files.exists(metaPath)) {
			throw new AccessDeniedException("分片会话元数据缺失，请重新初始化上传");
		}
		Properties props = new Properties();
		try (InputStream in = Files.newInputStream(metaPath)) {
			props.load(new java.io.InputStreamReader(in, StandardCharsets.UTF_8));
		}
		if (!Objects.equals(userId, props.getProperty("owner"))) {
			throw new AccessDeniedException("无权限访问该分片上传会话");
		}
		return props;
	}

	private long countActiveSessions(String userId) throws IOException {
		Path userDir = resolveChunkRoot().resolve(userId).normalize();
		if (!Files.isDirectory(userDir)) {
			return 0L;
		}
		Instant activeCutoff = Instant.now().minus(2, ChronoUnit.HOURS);
		try (Stream<Path> s = Files.list(userDir)) {
			return s.filter(Files::isDirectory).filter(p -> {
				try {
					return Files.getLastModifiedTime(p).toInstant().isAfter(activeCutoff);
				}
				catch (IOException ignored) {
					return false;
				}
			}).count();
		}
	}

	private long estimateUploadedBytes(Path dir) throws IOException {
		long sum = 0L;
		try (Stream<Path> s = Files.list(dir)) {
			for (Path p : s.toList()) {
				if (p.getFileName().toString().endsWith(".part") && Files.isRegularFile(p)) {
					sum += Files.size(p);
				}
			}
		}
		return sum;
	}

	private static int parseIntProp(String raw, int fallback) {
		try {
			return raw == null ? fallback : Integer.parseInt(raw.trim());
		}
		catch (NumberFormatException ignored) {
			return fallback;
		}
	}

	private static long parseLongProp(String raw, long fallback) {
		try {
			return raw == null ? fallback : Long.parseLong(raw.trim());
		}
		catch (NumberFormatException ignored) {
			return fallback;
		}
	}

	private static String extractExtension(String fileName) {
		if (StringUtils.isBlank(fileName)) {
			return "";
		}
		int idx = fileName.lastIndexOf('.');
		if (idx < 0 || idx == fileName.length() - 1) {
			return "";
		}
		return fileName.substring(idx + 1).toLowerCase(java.util.Locale.ROOT);
	}

	private static String guessSafeContentType(String fileName, String clientType) {
		String guessed = java.net.URLConnection.guessContentTypeFromName(fileName);
		if (StringUtils.isNotBlank(guessed)) {
			return guessed;
		}
		String ext = extractExtension(fileName);
		return switch (ext) {
			case "mp4" -> "video/mp4";
			case "mov" -> "video/quicktime";
			case "mkv" -> "video/x-matroska";
			case "webm" -> "video/webm";
			case "mp3" -> "audio/mpeg";
			case "wav" -> "audio/wav";
			case "webp" -> "image/webp";
			case "pdf" -> "application/pdf";
			case "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
			case "pptx" -> "application/vnd.openxmlformats-officedocument.presentationml.presentation";
			case "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
			default -> StringUtils.defaultIfBlank(clientType, "application/octet-stream");
		};
	}

	private Path resolveChunkRoot() {
		String localRoot = storageProperties != null && storageProperties.getLocal() != null
				? storageProperties.getLocal().getRootPath()
				: null;
		if (StringUtils.isNotBlank(localRoot)) {
			return Path.of(localRoot, "temp", "chunks").toAbsolutePath().normalize();
		}
		return Path.of(System.getProperty("java.io.tmpdir"), "xuri-file-chunks").toAbsolutePath().normalize();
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

	private Path resolveUploadDir(String userId, String uploadId) {
		if (uploadId == null || !SAFE_UPLOAD_ID.matcher(uploadId).matches()) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "上传会话ID不合法");
		}
		Path root = resolveChunkRoot();
		Path userDir = root.resolve(userId).normalize();
		Path dir = userDir.resolve(uploadId).normalize();
		if (!userDir.startsWith(root) || !dir.startsWith(userDir)) {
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
			if (getSize() > MAX_IN_MEMORY_BYTES) {
				throw new UnsupportedOperationException("文件过大，禁止一次性读入内存，请使用 getInputStream()");
			}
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
		private String scene;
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
