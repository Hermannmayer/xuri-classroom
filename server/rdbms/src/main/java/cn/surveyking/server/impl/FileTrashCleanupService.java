package cn.surveyking.server.impl;

import cn.surveyking.server.core.lock.DistributedLock;
import cn.surveyking.server.service.FileFolderService;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.storage.StorageProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 回收站过期文件的每日定时清理 */
@Component
@RequiredArgsConstructor
@Slf4j
public class FileTrashCleanupService {

	private final FileService fileService;

	private final FileFolderService fileFolderService;

	private final StorageProperties storageProperties;

	private final DistributedLock distributedLock;

	/** 每天 04:17 彻底删除超过保留期的回收站文件与目录，默认保留 30 天 */
	@Scheduled(cron = "0 17 4 * * ?")
	public void purgeTrashDaily() {
		distributedLock.tryRunWithLock("surveyking:file:trash-cleanup", 0, () -> {
			int retentionDays = storageProperties.getTrashRetentionDays();
			try {
				int files = fileService.purgeExpiredTrash();
				if (files > 0) {
					log.info("[file-trash] 回收站过期清理 {} 个文件", files);
				}
			}
			catch (Exception e) {
				log.error("[file-trash] 回收站文件清理失败", e);
			}
			try {
				int folders = fileFolderService.purgeExpiredTrash(retentionDays);
				if (folders > 0) {
					log.info("[file-trash] 回收站过期清理 {} 个目录", folders);
				}
			}
			catch (Exception e) {
				log.error("[file-trash] 回收站目录清理失败", e);
			}
		});
	}

}
