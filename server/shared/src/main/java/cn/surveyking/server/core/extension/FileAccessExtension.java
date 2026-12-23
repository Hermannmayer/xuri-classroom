package cn.surveyking.server.core.extension;

/** 文件只读访问权限扩展点，供扩展模块补充自定义文件与业务目录可见范围 */
public interface FileAccessExtension {

	boolean canReadFile(String userId, String fileId, String folderId);

	/** 判断指定用户是否可浏览对应业务目录（如 course）。 */
	default boolean canAccessBizFolder(String userId, String bizType, String bizId) {
		return false;
	}

}
