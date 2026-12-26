// 文件存储统计、场景配额汇总与回收站恢复/彻底删除辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.StorageStatView;
import cn.surveyking.server.domain.dto.SystemInfo;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.service.FilePolicyService;
import cn.surveyking.server.storage.StorageProperties;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;

import java.util.Collection;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Consumer;
import java.util.function.Function;

@Slf4j
final class FileTrashAndStatHelper {

	private FileTrashAndStatHelper() {
	}

	static StorageStatView storageStat(FileMapper fileMapper, StorageProperties storageProperties,
			FilePolicyService filePolicyService, String originCourse) {
		StorageStatView view = new StorageStatView();
		List<Map<String, Object>> totals = fileMapper.selectMaps(
				Wrappers.<File>query().select("count(*) as c", "coalesce(sum(file_size),0) as b").eq("is_deleted", 0));
		if (!totals.isEmpty()) {
			Map<String, Object> row = totals.get(0);
			view.setFileCount(numberOf(row.get("c")));
			view.setTotalBytes(numberOf(row.get("b")));
		}
		for (Map<String, Object> row : fileMapper.selectMaps(Wrappers.<File>query()
			.select("origin as k", "count(*) as c", "coalesce(sum(file_size),0) as b")
			.eq("is_deleted", 0)
			.groupBy("origin")
			.orderByDesc("b"))) {
			StorageStatView.Row item = new StorageStatView.Row();
			item.setKey(stringOf(row.get("k")));
			item.setName(originLabel(stringOf(row.get("k"))));
			item.setCount(numberOf(row.get("c")));
			item.setBytes(numberOf(row.get("b")));
			view.getByOrigin().add(item);
		}
		for (Map<String, Object> row : folderStatRows(fileMapper)) {
			StorageStatView.Row item = new StorageStatView.Row();
			item.setKey(stringOf(row.get("k")));
			item.setName(stringOf(row.get("n")));
			item.setCount(numberOf(row.get("c")));
			item.setBytes(numberOf(row.get("b")));
			view.getByFolder().add(item);
		}
		fillTrashStat(fileMapper, storageProperties, view);
		fillSceneStat(fileMapper, filePolicyService, originCourse, view);
		return view;
	}

	private static void fillTrashStat(FileMapper fileMapper, StorageProperties storageProperties, StorageStatView view) {
		Map<String, Object> trash = fileMapper.selectTrashTotal();
		if (trash != null) {
			view.setTrashCount(numberOf(trash.get("c")));
			view.setTrashBytes(numberOf(trash.get("b")));
		}
		view.setTrashRetentionDays(storageProperties.getTrashRetentionDays());
	}

	private static void fillSceneStat(FileMapper fileMapper, FilePolicyService filePolicyService, String originCourse,
			StorageStatView view) {
		String userId = SecurityContextUtils.getUserId();
		long selfUsed = StringUtils.isBlank(userId) ? 0L
				: Optional.ofNullable(fileMapper.selectTotalSizeByCreateBy(userId)).orElse(0L);
		view.getByScene().add(sceneRow(filePolicyService, FilePolicyService.SCENE_PERSONAL, "个人", selfUsed));
		view.getByScene().add(sceneRow(filePolicyService, FilePolicyService.SCENE_TEACHER, "老师", selfUsed));
		view.getByScene().add(sceneRow(filePolicyService, FilePolicyService.SCENE_COURSE, "课程",
				Optional.ofNullable(fileMapper.selectTotalSizeByOrigin(originCourse)).orElse(0L)));
	}

	private static StorageStatView.SceneRow sceneRow(FilePolicyService filePolicyService, String scene, String name,
			long usedBytes) {
		StorageStatView.SceneRow row = new StorageStatView.SceneRow();
		row.setKey(scene);
		row.setName(name);
		row.setUsedBytes(usedBytes);
		SystemInfo.FilePolicy.FilePolicyRule rule = filePolicyService.effectiveRule(scene);
		row.setMaxFileSizeMb(rule.getMaxFileSizeMb());
		Long quotaMb = rule.getQuotaMb();
		row.setQuotaBytes(quotaMb == null || quotaMb <= 0 ? 0L : quotaMb * 1024L * 1024L);
		return row;
	}

	private static List<Map<String, Object>> folderStatRows(FileMapper fileMapper) {
		return fileMapper.selectMaps(Wrappers.<File>query()
			.select("folder_id as k", "(select d.name from t_file_folder d where d.id = t_file.folder_id) as n",
					"count(*) as c", "coalesce(sum(file_size),0) as b")
			.eq("is_deleted", 0)
			.isNotNull("folder_id")
			.ne("folder_id", "")
			.groupBy("folder_id")
			.orderByDesc("b")
			.last("limit 20"));
	}

	static long numberOf(Object raw) {
		if (raw instanceof Number number) {
			return number.longValue();
		}
		try {
			return raw == null ? 0L : Long.parseLong(String.valueOf(raw));
		}
		catch (NumberFormatException ex) {
			return 0L;
		}
	}

	static String stringOf(Object raw) {
		return raw == null ? null : String.valueOf(raw);
	}

	static String originLabel(String origin) {
		return switch (origin == null ? "" : origin) {
			case "answer" -> "答卷附件";
			case "personal" -> "个人文件";
			case "question" -> "题目图片";
			case "project" -> "试卷与题库";
			case "logo" -> "站点与品牌";
			case "imported" -> "导入或纳管";
			case "managed" -> "导入或纳管";
			case "export" -> "导出产物";
			case "legacy" -> "历史遗留";
			case "system" -> "系统生成";
			default -> "其他";
		};
	}

	static void restore(String fileId, FileMapper fileMapper, Consumer<File> assertTrashAccess) {
		if (StringUtils.isBlank(fileId)) {
			return;
		}
		File trashed = fileMapper.selectTrashedById(fileId);
		if (trashed == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		assertTrashAccess.accept(trashed);
		fileMapper.restoreTrashed(fileId);
	}

	static Map<String, Integer> restoreAll(Collection<String> fileIds,
			Function<Collection<String>, List<String>> batchTrashIds, Consumer<String> restoreOne) {
		int restored = 0;
		int failed = 0;
		for (String fileId : batchTrashIds.apply(fileIds)) {
			try {
				restoreOne.accept(fileId);
				restored += 1;
			}
			catch (RuntimeException e) {
				failed += 1;
			}
		}
		Map<String, Integer> result = new LinkedHashMap<>();
		result.put("restored", restored);
		result.put("failed", failed);
		return result;
	}

	static void purgeFromTrash(String fileId, FileMapper fileMapper, Consumer<File> assertTrashAccess,
			Consumer<File> assertNoActiveRefs, Consumer<File> purgeRow) {
		if (StringUtils.isBlank(fileId)) {
			return;
		}
		File trashed = fileMapper.selectTrashedById(fileId);
		if (trashed == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		assertTrashAccess.accept(trashed);
		assertNoActiveRefs.accept(trashed);
		purgeRow.accept(trashed);
	}

	static Map<String, Integer> purgeAllFromTrash(Collection<String> fileIds,
			Function<Collection<String>, List<String>> batchTrashIds, Consumer<String> purgeOne) {
		int deleted = 0;
		int failed = 0;
		for (String fileId : batchTrashIds.apply(fileIds)) {
			try {
				purgeOne.accept(fileId);
				deleted += 1;
			}
			catch (RuntimeException e) {
				failed += 1;
			}
		}
		Map<String, Integer> result = new LinkedHashMap<>();
		result.put("deleted", deleted);
		result.put("failed", failed);
		return result;
	}

	static int purgeExpiredTrash(FileMapper fileMapper, StorageProperties storageProperties, int maxTrashRounds,
			int trashBatch, Consumer<File> assertNoActiveRefs, Consumer<File> purgeRow) {
		int retentionDays = storageProperties.getTrashRetentionDays();
		if (retentionDays <= 0) {
			return 0;
		}
		Date cutoff = new Date(System.currentTimeMillis() - retentionDays * 24L * 60L * 60L * 1000L);
		int removed = 0;
		for (int round = 0; round < maxTrashRounds; round += 1) {
			List<File> batch = fileMapper.selectExpiredTrash(cutoff, trashBatch);
			if (batch.isEmpty()) {
				break;
			}
			int roundRemoved = 0;
			for (File file : batch) {
				try {
					assertNoActiveRefs.accept(file);
				}
				catch (RuntimeException e) {
					log.debug("回收站过期文件仍被引用，跳过清理 fileId={}: {}", file.getId(), e.getMessage());
					continue;
				}
				purgeRow.accept(file);
				removed += 1;
				roundRemoved += 1;
			}
			if (batch.size() < trashBatch || roundRemoved == 0) {
				break;
			}
		}
		if (removed > 0) {
			log.info("回收站过期清理：{} 个文件", removed);
		}
		return removed;
	}

}
