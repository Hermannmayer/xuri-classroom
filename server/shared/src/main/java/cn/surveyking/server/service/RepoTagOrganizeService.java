package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.RepoTagOrganizeView;

/** AI 标签整理：生成方案与按方案同步到题目 */
public interface RepoTagOrganizeService {

	/** 生成整理方案（只读，不写库）；repoId 为空表示全站 */
	RepoTagOrganizeView propose(String repoId);

	/** 按方案同步到题目：合并、删除、重打标签；返回受影响的题目数 */
	int apply(RepoTagOrganizeView plan);
}
