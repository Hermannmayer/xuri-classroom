package cn.surveyking.server.service;

import java.util.List;

/** 题库标签字典：候选池、待确认审核、合并与规范化 */
public interface RepoTagService {

	/**
	 * 规范化标签名：去首尾与内部多余空白、全角转半角、统一小写用于比对。
	 * 用于「无菌 操作」与「无菌操作」算同一个标签。
	 */
	String normalize(String name);

	/** 全站候选池：已确认标签，按使用次数倒序；repoId 有值时优先该题库的标签 */
	List<String> candidateNames(String repoId, int limit, String keyword);

	/**
	 * 把 AI 给出的标签落入字典：
	 * 已存在的（同 normalized）直接返回原名并累加计数；不存在的按 pending 新建，
	 * 除非 allowNew 为 false（此时返回 null 表示不允许新增）。
	 */
	String registerFromAi(String repoId, String name, boolean allowNew, String userId);

	/** 标签管理页：按状态与关键字查标签，含使用次数 */
	List<cn.surveyking.server.domain.dto.RepoTagView> listView(String status, String keyword);

	/** 重命名：同步改题目上的标签与字典 */
	void renameTag(String id, String newName);

	/** 标记为已确认，之后才会进入候选池 */
	void approve(List<String> ids);

	/** 合并：把 fromId 的标签并到 toId，返回受影响的题目数 */
	int merge(String fromId, String toId);

	/** 按题库重建使用计数 */
	void refreshUseCount(String repoId);
}
