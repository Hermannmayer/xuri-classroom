package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.FileFolderRequest;
import cn.surveyking.server.domain.dto.FolderDeleteResult;
import cn.surveyking.server.domain.dto.FileFolderView;

import java.util.List;

/** 文件柜目录：只服务当前登录用户自己的目录，越权一律 403 */
public interface FileFolderService {

	/** 当前用户的全部目录，按 depth、sortCode、name 排序；path 是 id 链，前端按 parentId 组树 */
	List<FileFolderView> tree();

	/** 新建目录；parentId 为空或 "0" 建在根下，depth 上限 8 */
	FileFolderView create(FileFolderRequest request);

	/** 按班级取目录 id，没有就在「班级资料」下建一个；班级改名后调用会把目录名同步过来，建不了父目录时返回 null */
	String ensureClassFolder(String deptId, String className);

	/** 只改 name 与 sortCode，缺省字段保持原值；换父目录走 move */
	FileFolderView update(FileFolderRequest request);

	/** 连同整棵子树挂到 newParentId 下：一条 UPDATE 改完子树的 path 与 depth */
	void move(String id, String newParentId);

	/** 软删；有未删除的子目录时拒绝，不级联 */
	FolderDeleteResult delete(String id);

}
