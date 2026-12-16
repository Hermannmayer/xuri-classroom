package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.RepoTagView;

import java.util.List;

/** 题库标签字典：支持「全局通用标签（repoId=null）+ 题库独立标签（repoId!=null）」双层管理 */
public interface RepoTagService {

	/** 规范化标签名：去首尾与内部多余空白、全角转半角、统一小写用于比对。 */
	String normalize(String name);

	/** 候选池：仅返回当前题库的已确认标签 + 全局通用已确认标签，避免跨题库污染 */
	List<String> candidateNames(String repoId, int limit, String keyword);

	/** 把 AI 给出的标签落入字典（优先复用当前题库或全局通用已确认标签） */
	String registerFromAi(String repoId, String name, boolean allowNew, String userId);

	/** 标签管理页：按状态、关键字、作用域、题库、分组与低频阈值查询 */
	List<RepoTagView> listView(String status, String keyword, String scope, String repoId, String groupName,
			Integer maxUseCount);

	/** 兼容旧调用 */
	default List<RepoTagView> listView(String status, String keyword) {
		return listView(status, keyword, "all", null, null, null);
	}

	/** 重命名：同步改作用域内题目上的标签与字典 */
	void renameTag(String id, String newName);

	/** 标记为已确认，之后才会进入候选池 */
	void approve(List<String> ids);

	/** 合并：把 fromId 的标签并到 toId（支持同题库合并或并入全局通用标签），返回受影响的题目数 */
	int merge(String fromId, String toId);

	/** 批量设置标签分组（groupName 为空则清除分组） */
	void setGroup(List<String> ids, String groupName);

	/** 将题库标签提升为全局通用标签（若全局已有同名则自动合并） */
	int promoteToGlobal(List<String> ids);

	/** 批量清理低频碎片标签（仅允许清理使用次数 ≤ 3 的标签，防止误删高频标准标签） */
	int batchDeleteLowFreq(List<String> ids, int maxUseCount);

	/** 零成本规则清理：重算使用计数并删除 0 题使用的僵尸标签 */
	int cleanupUnused(String scope, String repoId);

	/** 按题库重建使用计数 */
	void refreshUseCount(String repoId);

}
