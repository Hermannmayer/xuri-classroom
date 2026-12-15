package cn.surveyking.server.impl;

import cn.surveyking.server.core.extension.event.BizAssetLifecycleEvent;
import cn.surveyking.server.service.FileCatalogService;
import cn.surveyking.server.service.FileService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** 监听业务实体生命周期事件，在事务提交后处理关联附件与目录清理，避免跨 Service 异常污染外层事务。 */
@Slf4j
@Component
@RequiredArgsConstructor
public class FileBizLifecycleListener {

	private final FileService fileService;

	private final FileCatalogService fileCatalogService;

	@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
	public void onBizAssetLifecycle(BizAssetLifecycleEvent event) {
		if (event == null || event.action() == null) {
			return;
		}
		try {
			switch (event.action()) {
				case RENAME_BIZ_FOLDER -> fileCatalogService.renameBizFolder(event.bizType(), event.bizId(), event.name());
				case DELETE_BY_OWNER -> fileService.deleteByOwner(event.bizType(), event.bizId());
				case TRASH_BIZ_FOLDER -> fileCatalogService.trashBizFolder(event.bizType(), event.bizId());
				case SYNC_OWNER_REFS -> {
					fileService.replaceOwnerRefs(event.bizType(), event.bizId(), event.rawPayload());
					fileService.syncFileQuestionRefs(event.bizType(), event.bizId(), event.schema());
				}
				case PURGE_PROJECT_FILES -> fileService.purgeProjectFiles(event.bizId());
				case TRASH_FILE_AS_MANAGER -> fileService.trashAsManager(event.bizId());
			}
		}
		catch (Exception e) {
			log.warn("处理业务资源生命周期事件失败 action={} bizType={} bizId={}", event.action(), event.bizType(), event.bizId(), e);
		}
	}

}
