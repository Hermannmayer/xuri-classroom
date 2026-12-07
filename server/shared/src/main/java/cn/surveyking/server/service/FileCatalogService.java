package cn.surveyking.server.service;

/** 文件分类：系统抽屉只读、业务归档跟随业务对象、个人空间按人隔离 */
public interface FileCatalogService {

	/** 系统分类的根目录 id（owner_type='system'） */
	String systemOwnerId();

	/** 按来源取（必要时创建）对应的系统抽屉 id；origin 为空时落到「其它」 */
	String folderIdFor(String origin);

	/** 某场考试的资料目录（试卷与题库/考试名）或答卷附件目录（考试附件/考试名），按需创建 */
	String projectFolderId(String origin, String projectId, String projectName);

	/** 业务归档目录：bizType=repo/project/answer/class/course，挂在 parentFolderId 下，按 (bizType, bizId) 复用 */
	String bizFolderId(String bizType, String bizId, String parentFolderId, String folderName);

	/** 个人空间根目录「我的文件」，owner_type=user、owner_id=userId */
	String personalFolderId(String userId);

	/** 「班级资料」根目录 id，班级文件夹都挂在它下面 */
	String classRootId();

	/** 业务对象改名：把它的归档目录一起改名；目录不存在时静默返回 */
	void renameBizFolder(String bizType, String bizId, String folderName);

	/** 业务对象归档/取消归档：置 archived_at，树里显示为只读 */
	void archiveBizFolder(String bizType, String bizId, boolean archived);

	/** 业务对象彻底删除：把它的归档目录连同子树软删（进目录回收站） */
	void trashBizFolder(String bizType, String bizId);

	/** 预置的系统分类：返回 目录id -> 显示名 */
	java.util.LinkedHashMap<String, String> catalog();

	/** 清掉一场考试的业务目录缓存（目录被删/改名/移动后必须调用） */
	void evictProjectFolder(String origin, String projectId);

	/** 清空全部业务目录缓存，目录树被批量改动时用 */
	void evictAllProjectFolders();

}
