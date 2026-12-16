package cn.surveyking.server.core.extension;

/** 文件只读访问权限扩展点，供扩展模块补充自定义文件可见范围 */
public interface FileAccessExtension {

	boolean canReadFile(String userId, String fileId, String folderId);

}
