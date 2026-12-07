package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.RepoTagOrganizeView;

/** AI 标签整理：生成方案与按方案同步到题目 */
public interface RepoTagOrganizeService {

	/**
	 * 生成整理方案（只读，不写库）；repoId 为空表示全站。
	 * 走后台任务：模型整理上百个标签要一分多钟，同步等待会让页面卡死，
	 * 也不可能在超时/限流时给出可读的错误。
	 */
	String propose(String repoId);

	/** 按方案同步到题目：合并、删除、重打标签；返回受影响的题目数 */
	int apply(RepoTagOrganizeView plan);
}
