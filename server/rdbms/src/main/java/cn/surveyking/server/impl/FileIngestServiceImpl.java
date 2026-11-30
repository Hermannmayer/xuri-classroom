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

import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** 存量纳管：按 marker 分页扫存储平台，把还没有 t_file 行的对象登记进来，排除非业务目录 */
@Service
@RequiredArgsConstructor
@Slf4j
public class FileIngestServiceImpl implements FileIngestService {

	private static final int PAGE_SIZE = 500;

	private static final List<String> EXCLUDED_PREFIXES = List.of("update/", "export/", "logs/", "backup/",
			"temp/");

	private final StorageService storageService;

	private final StorageProperties storageProperties;

	private final FileMapper fileMapper;

	@Override
	public FileIngestResult ingest(String platform, String prefix) {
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
			register(targetPlatform, candidates, result);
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

	private void register(String platform, List<StorageObject> candidates, FileIngestResult result) {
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
			fileMapper.insert(buildFile(platform, object));
			result.setCreated(result.getCreated() + 1);
		}
	}

	private File buildFile(String platform, StorageObject object) {
		String key = object.getKey();
		String fileName = key.substring(key.lastIndexOf('/') + 1);
		File file = new File();
		file.setId(NanoIdUtils.randomNanoId());
		file.setOriginalName(fileName);
		file.setFileName(fileName);
		file.setFilePath(key);
		file.setStoragePlatform(platform);
		file.setFileSize(object.getSize());
		file.setStorageType(StorageTypeEnum.FILE_CABINET.getType());
		file.setOrigin("imported");
		file.setVisibility(0);
		file.setShared(0);
		file.setCreateAt(new Date());
		file.setCreateBy(SecurityContextUtils.getUserId());
		return file;
	}

	private boolean isExcluded(String key) {
		String normalized = key.startsWith("/") ? key.substring(1) : key;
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
