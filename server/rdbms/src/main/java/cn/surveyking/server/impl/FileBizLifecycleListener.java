package cn.surveyking.server.impl;

import cn.surveyking.server.core.extension.event.BizAssetLifecycleEvent;
import cn.surveyking.server.service.FileCatalogService;
import cn.surveyking.server.service.FileService;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** 监听业务实体生命周期事件，同步处理关联附件与目录清理。 */
@Component
@RequiredArgsConstructor
public class FileBizLifecycleListener {

	private final FileService fileService;

	private final FileCatalogService fileCatalogService;

	@EventListener
	public void onBizAssetLifecycle(BizAssetLifecycleEvent event) {
		if (event == null || event.action() == null) {
			return;
		}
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

}
