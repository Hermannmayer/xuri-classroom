package cn.surveyking.server.service;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.domain.dto.FileQuery;
import cn.surveyking.server.domain.dto.FileShareView;
import cn.surveyking.server.domain.dto.FileView;
import cn.surveyking.server.domain.dto.StorageStatView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.UploadFileRequest;
import org.springframework.core.io.Resource;
import org.springframework.http.ResponseEntity;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;





public interface FileService {

	List<String> SUPPORT_IMAGE_LIST = Arrays.asList(AppConsts.SUPPORT_IMAGE_TYPE);

	FileView upload(UploadFileRequest request);

	List<FileView> listFiles(FileQuery query);

	/** 公开可读校验：只判权限，不打开文件流，供公开渲染接口使用 */
	void assertPublicReadable(String fileId);

	/** 把导出产物存档进文件库：私有、落在「导出产物」目录、引用到该项目 */
	FileView archiveExport(String originalName, java.io.InputStream content, long size, String projectId);

	/** 保存题库/试卷时，把「文件资料」题里的 fileIds 绑成引用并置为公开可读 */
	void syncFileQuestionRefs(String ownerType, String ownerId, SurveySchema survey);

	/** 当前用户能否读这个文件；不存在时抛 FileNotExists，无权限返回 false */
	boolean canRead(String fileId);

	/** 文件页列表：分页 + 目录 + 前缀搜索；scope=admin 需 file:manage */
	PaginationResponse<FileView> listPage(FileQuery query);

	/** 文件库选择：只列全站可读（visibility=1）的文件，keyword 按文件名包含匹配；供资料题与富文本复用已有文件 */
	PaginationResponse<FileView> pickerPage(FileQuery query);

	/** 把一批文件移动到指定目录；folderId 为空表示移出到根目录 */
	void moveToFolder(java.util.Collection<String> fileIds, String folderId);

	ResponseEntity<Resource> loadFile(FileQuery query);

	ResponseEntity<Resource> loadPublicFile(FileQuery query);

	ResponseEntity<Resource> loadUserFile(FileQuery query);

	void deleteFile(String id);

	/** 删除进回收站：保留物理对象与引用，配额照算，可还原 */
	void trash(String fileId);

	/** 管理员跨用户删除：需 file:manage，直接进回收站 */
	void trashAsManager(String fileId);

	/** 批量进回收站：只处理本人上传的文件，其余静默跳过；单批上限 max-list-ids */
	int trashAll(java.util.Collection<String> fileIds);

	/** 从回收站还原；软删行用原生 SQL 绕过逻辑删除 */
	void restore(String fileId);

	/** 把若干文件打成 zip（只打包调用者能读的，跳过不能读的） */
	org.springframework.core.io.Resource zipFiles(java.util.Collection<String> fileIds);

	/** 存储占用统计：总量、按来源、按目录前 20 */
	StorageStatView storageStat();

	/** 批量从回收站还原：语义同 restore，单个失败不影响其它；返回 restored / failed */
	java.util.Map<String, Integer> restoreAll(java.util.Collection<String> fileIds);

	/** 回收站内彻底删除：物理删对象、删引用、删行 */
	void purgeFromTrash(String fileId);

	/** 批量彻底删除回收站文件：语义同 purgeFromTrash，单个失败不影响其它；返回 deleted / failed */
	java.util.Map<String, Integer> purgeAllFromTrash(java.util.Collection<String> fileIds);

	/** 清理超过保留期的回收站文件；返回清理条数 */
	int purgeExpiredTrash();

	/** 生成匿名分享链接；days 为空或 <= 0 时走默认保留期 */
	FileShareView createShare(String fileId, Integer days, Integer maxDownloads);

	/** 查询文件当前有效的分享链接 */
	java.util.List<FileShareView> listShares(String fileId);

	/** 撤销分享，按分享记录 id */
	void revokeShare(String shareId);

	/** 按 token 读取分享文件；失效、撤销、超次数、过期一律 403 */
	ResponseEntity<Resource> loadSharedFile(String token);

	/** 删除项目/题库的全部文件引用；无其他引用时删除物理文件 */
	void deleteByOwner(String ownerType, String ownerId);

	/** 物理删除答卷时清掉它绑定的附件（手写签名、上传题图片） */
	void deleteByAnswers(java.util.Collection<String> answerIds);

	/** 物理删除项目时清掉该项目下的**全部**文件，包括已绑定答卷的附件 */
	void purgeProjectFiles(String projectId);

	/** 系统级删除单个文件：**不做归属校验**，仅供定时清理任务使用 */
	void purgeFile(String fileId);

	/** 保存 schema 时扫描 HTML 中的图片并登记引用 */
	void syncOwnerRefs(String ownerType, String ownerId, String html);

	/** 用完整 HTML 替换 owner 的引用，并删除变成孤儿的物理文件 */
	void replaceOwnerRefs(String ownerType, String ownerId, String html);

	void validateAndBindAnswerFiles(String projectId, String answerId, SurveySchema survey,
			LinkedHashMap<String, Object> answer, LinkedHashMap<String, Object> previousAnswer);

	/** 我上传过的文件（默认只返回未删除的），支持按关键字与类型过滤 */
	List<FileView> myUploads(FileQuery query);

	/** 交卷后把答卷附件归位到场次子目录（答卷/<试卷>/<场次>）；场次为空时落在试卷目录下 */
	void fileAnswerAttachmentsToSession(String answerId, String projectId, String sessionId);

	/** 是否支持该格式的图片上传 */
	default boolean isSupportImage(String fileName) {
		String extType = fileName.substring(fileName.lastIndexOf(".") + 1);
		return SUPPORT_IMAGE_LIST.contains(extType.toUpperCase());
	}

	ResponseEntity<Resource> downloadTemplate(String name);

}
