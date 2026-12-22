package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.core.uitls.NanoIdUtils;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.FileIngestResult;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.service.FileIngestService;
import cn.surveyking.server.storage.StorageObject;
import cn.surveyking.server.storage.StorageProperties;
import cn.surveyking.server.storage.StorageService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Service;

import java.net.URLConnection;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

/** 存量纳管：按 marker 分页扫存储平台，把还没有 t_file 行的对象登记进来，排除非业务目录 */
@Service
@RequiredArgsConstructor
@Slf4j
public class FileIngestServiceImpl implements FileIngestService {

	private static final int PAGE_SIZE = 500;

	private static final List<String> EXCLUDED_PREFIXES = List.of("update/", "updates/", "export/", "logs/",
			"backup/", "backups/", "temp/", "hls/", "_tmp/");

	private static final Set<String> FORBIDDEN_EXTS = Set.of("exe", "bat", "cmd", "sh", "jsp", "jspx", "php",
			"asp", "aspx", "jar", "war", "class");

	private static final long REMOTE_SYNC_COOLDOWN_MS = 60_000L;

	private final ExecutorService ingestExecutor = new ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS,
			new LinkedBlockingQueue<>(4), r -> {
				Thread t = new Thread(r, "file-ingest-worker");
				t.setDaemon(true);
				return t;
			}, new ThreadPoolExecutor.DiscardPolicy());

	private final AtomicLong lastSyncAt = new AtomicLong(0L);

	private final AtomicBoolean syncing = new AtomicBoolean(false);

	private final StorageService storageService;

	private final StorageProperties storageProperties;

	private final FileMapper fileMapper;

	@Override
	public FileIngestResult ingest(String platform, String prefix) {
		if (!syncing.compareAndSet(false, true)) {
			throw new IllegalStateException("存量文件纳管正在执行中，请稍后再试");
		}
		try {
			return ingestInternal(platform, prefix, SecurityContextUtils.getUserId());
		}
		finally {
			syncing.set(false);
		}
	}

	private FileIngestResult ingestInternal(String platform, String prefix, String operatorUserId) {
		String targetPlatform = StringUtils.isBlank(platform) ? storageService.defaultPlatform() : platform.trim();
		if (!storageService.supportsListing(targetPlatform)) {
			throw new IllegalArgumentException("存储平台不支持列举，无法纳管：" + targetPlatform);
		}
		String targetPrefix = normalizePrefix(prefix);
		int limit = Math.max(1, storageProperties.getMaxIngestObjects());
		FileIngestResult result = new FileIngestResult();
		result.setPlatform(targetPlatform);
		result.setPrefix(targetPrefix);
		Set<String> seen = new LinkedHashSet<>();
		String marker = null;
		while (result.getScanned() < limit) {
			List<StorageObject> batch = storageService.listObjects(targetPlatform, targetPrefix, marker, PAGE_SIZE);
			if (batch == null || batch.isEmpty()) {
				return finish(result, targetPlatform, targetPrefix);
			}
			List<StorageObject> candidates = new ArrayList<>(batch.size());
			for (StorageObject object : batch) {
				if (object == null || StringUtils.isBlank(object.getKey()) || isExcluded(object.getKey())) {
					continue;
				}
				if (seen.add(object.getKey())) {
					candidates.add(object);
				}
			}
			result.setScanned(result.getScanned() + batch.size());
			register(targetPlatform, candidates, result, operatorUserId);
			String next = batch.get(batch.size() - 1).getKey();
			if (StringUtils.isBlank(next) || next.equals(marker)) {
				result.setTruncated(true);
				return finish(result, targetPlatform, targetPrefix);
			}
			marker = next;
			if (batch.size() < PAGE_SIZE) {
				return finish(result, targetPlatform, targetPrefix);
			}
		}
		result.setTruncated(true);
		return finish(result, targetPlatform, targetPrefix);
	}

	private void register(String platform, List<StorageObject> candidates, FileIngestResult result,
			String operatorUserId) {
		if (candidates.isEmpty()) {
			return;
		}
		List<String> keys = new ArrayList<>(candidates.size());
		for (StorageObject object : candidates) {
			keys.add(object.getKey());
		}
		Set<String> existing = new LinkedHashSet<>(fileMapper.selectExistingPaths(platform, keys));
		for (StorageObject object : candidates) {
			if (existing.contains(object.getKey())) {
				result.setSkipped(result.getSkipped() + 1);
				continue;
			}
			fileMapper.insert(buildFile(platform, object, operatorUserId));
			result.setCreated(result.getCreated() + 1);
		}
	}

	@Override
	public void syncRemoteIfNeeded(boolean force) {
		if (!SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
			return;
		}
		String platform = storageService.defaultPlatform();
		if (StringUtils.isBlank(platform) || !storageService.supportsListing(platform)
				|| platform.toLowerCase(Locale.ROOT).startsWith("local")) {
			return;
		}
		long now = System.currentTimeMillis();
		long prev = lastSyncAt.get();
		if (!force && (now - prev < REMOTE_SYNC_COOLDOWN_MS)) {
			return;
		}
		if (!syncing.compareAndSet(false, true)) {
			return;
		}
		lastSyncAt.set(now);
		final String operatorUserId = SecurityContextUtils.getUserId();
		ingestExecutor.execute(() -> {
			try {
				ingestInternal(platform, null, operatorUserId);
			}
			catch (RuntimeException ex) {
				log.warn("[file-ingest] 后台无感挂载 OSS 文件失败 platform={}", platform, ex);
			}
			finally {
				syncing.set(false);
			}
		});
	}

	private File buildFile(String platform, StorageObject object, String operatorUserId) {
		String key = object.getKey();
		String fileName = key.substring(key.lastIndexOf('/') + 1);
		File file = new File();
		file.setId(NanoIdUtils.randomNanoId());
		file.setOriginalName(fileName);
		file.setFileName(fileName);
		file.setFilePath(key);
		file.setStoragePlatform(platform);
		file.setFileSize(object.getSize());
		file.setMimeType(guessMimeType(fileName));
		file.setStorageType(StorageTypeEnum.FILE_CABINET.getType());
		file.setOrigin("imported");
		file.setVisibility(0);
		file.setShared(0);
		file.setCreateAt(new Date());
		file.setCreateBy(operatorUserId);
		return file;
	}

	private static String guessMimeType(String fileName) {
		String guessed = URLConnection.guessContentTypeFromName(fileName);
		if (StringUtils.isNotBlank(guessed)) {
			return guessed;
		}
		String lower = fileName.toLowerCase(Locale.ROOT);
		if (lower.endsWith(".mp4")) return "video/mp4";
		if (lower.endsWith(".mov")) return "video/quicktime";
		if (lower.endsWith(".mkv")) return "video/x-matroska";
		if (lower.endsWith(".webm")) return "video/webm";
		if (lower.endsWith(".webp")) return "image/webp";
		if (lower.endsWith(".pdf")) return "application/pdf";
		if (lower.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
		if (lower.endsWith(".pptx")) return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
		if (lower.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
		return "application/octet-stream";
	}

	private boolean isExcluded(String key) {
		String normalized = key.startsWith("/") ? key.substring(1) : key;
		if (normalized.contains("..")) {
			return true;
		}
		int dot = normalized.lastIndexOf('.');
		if (dot > normalized.lastIndexOf('/') && dot < normalized.length() - 1) {
			String ext = normalized.substring(dot + 1).toLowerCase(Locale.ROOT);
			if (FORBIDDEN_EXTS.contains(ext)) {
				return true;
			}
		}
		for (String excluded : EXCLUDED_PREFIXES) {
			if (normalized.startsWith(excluded)) {
				return true;
			}
		}
		return false;
	}

	private String normalizePrefix(String prefix) {
		if (StringUtils.isBlank(prefix)) {
			return null;
		}
		String value = prefix.trim().replace('\\', '/');
		while (value.startsWith("/")) {
			value = value.substring(1);
		}
		return value.isEmpty() ? null : value;
	}

	private FileIngestResult finish(FileIngestResult result, String platform, String prefix) {
		log.info("[file-ingest] 平台={} 前缀={} 扫描={} 新增={} 跳过={} 截断={}", platform, prefix,
				result.getScanned(), result.getCreated(), result.getSkipped(), result.isTruncated());
		return result;
	}

}
