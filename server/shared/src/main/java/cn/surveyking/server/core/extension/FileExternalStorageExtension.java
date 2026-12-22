// 外部对象存储挂载与外链文件的通用扩展点（开源版默认无实现，仅使用基础参数避免耦合 rdbms 实体）。
package cn.surveyking.server.core.extension;

import java.util.Optional;

public interface FileExternalStorageExtension {

	/** 解析外部/挂载文件的临时直链下载地址（返回空则走默认存储流式下载）。 */
	default Optional<String> resolveDownloadUrl(String fileId, String origin, String storagePlatform, String filePath,
			int expireSeconds) {
		return Optional.empty();
	}

	/** 判断删除记录时是否跳过远端物理对象删除（只读挂载/外链返回 true）。 */
	default boolean shouldSkipPhysicalDelete(String fileId, String origin, String storagePlatform) {
		return false;
	}

	/** 判断目录是否为只读挂载目录（返回 true 时拦截所有写入/移动/重命名）。 */
	default boolean isReadOnlyFolder(String folderId, String bizType, String bizId) {
		return false;
	}

	/** 判断指定用户是否可在文件管理目录树中看到该挂载目录。 */
	default boolean canListMountFolder(String userId, String folderId, String bizType, String bizId) {
		return true;
	}

}
