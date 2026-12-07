package cn.surveyking.server.service;

/** 文件分类：把每个文件按来源落到预设的系统目录，目录由系统维护、用户只读 */
public interface FileCatalogService {

	/** 系统分类的根目录 id（owner_type='system'） */
	String systemOwnerId();

	/** 按来源取（必要时创建）对应的系统目录 id；origin 为空时落到「其它」 */
	String folderIdFor(String origin);

	/** 某场考试的资料目录（试卷与题库/考试名）或答卷附件目录（考试附件/考试名），按需创建 */
	String projectFolderId(String origin, String projectId, String projectName);

	/** 「班级资料」根目录 id，班级文件夹都挂在它下面 */
	String classRootId();

	/** 预置的系统分类：返回 目录id -> 显示名 */
	java.util.LinkedHashMap<String, String> catalog();

	/** 清掉一场考试的业务目录缓存（目录被删/改名/移动后必须调用） */
	void evictProjectFolder(String origin, String projectId);

	/** 清空全部业务目录缓存，目录树被批量改动时用 */
	void evictAllProjectFolders();

}
