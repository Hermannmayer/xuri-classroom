package cn.surveyking.server.core.extension.event;

import cn.surveyking.server.domain.dto.SurveySchema;

/**
 * 业务实体（项目/题库/班级）变更时发布的附件与目录生命周期事件，
 * 用于切断业务 Service 与 FileService / FileCatalogService 之间的循环依赖。
 */
public record BizAssetLifecycleEvent(Action action, String bizType, String bizId, String name, String rawPayload,
		SurveySchema schema) {

	public enum Action {
		RENAME_BIZ_FOLDER,
		DELETE_BY_OWNER,
		TRASH_BIZ_FOLDER,
		SYNC_OWNER_REFS,
		PURGE_PROJECT_FILES,
		TRASH_FILE_AS_MANAGER
	}

	public static BizAssetLifecycleEvent renameBizFolder(String bizType, String bizId, String name) {
		return new BizAssetLifecycleEvent(Action.RENAME_BIZ_FOLDER, bizType, bizId, name, null, null);
	}

	public static BizAssetLifecycleEvent deleteByOwner(String bizType, String bizId) {
		return new BizAssetLifecycleEvent(Action.DELETE_BY_OWNER, bizType, bizId, null, null, null);
	}

	public static BizAssetLifecycleEvent trashBizFolder(String bizType, String bizId) {
		return new BizAssetLifecycleEvent(Action.TRASH_BIZ_FOLDER, bizType, bizId, null, null, null);
	}

	public static BizAssetLifecycleEvent syncOwnerRefs(String bizType, String bizId, String rawPayload,
			SurveySchema schema) {
		return new BizAssetLifecycleEvent(Action.SYNC_OWNER_REFS, bizType, bizId, null, rawPayload, schema);
	}

	public static BizAssetLifecycleEvent purgeProjectFiles(String projectId) {
		return new BizAssetLifecycleEvent(Action.PURGE_PROJECT_FILES, "project", projectId, null, null, null);
	}

	public static BizAssetLifecycleEvent trashFileAsManager(String fileId) {
		return new BizAssetLifecycleEvent(Action.TRASH_FILE_AS_MANAGER, "file", fileId, null, null, null);
	}

}
