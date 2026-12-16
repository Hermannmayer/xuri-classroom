package cn.surveyking.server.domain.dto;

import lombok.Data;

/** 复制试卷 / 问卷请求参数 */
@Data
public class ProjectCopyRequest {

	/** 原试卷/问卷 ID */
	private String sourceId;

	/** 新试卷/问卷名称（为空时默认「原名称（副本）」） */
	private String name;

	/** 目标分类（为空字符串时清空分类，为 null 时沿用原分类） */
	private String category;

	/** 目标文件夹 ID（为 null 时沿用原文件夹，为 "0" 或 "" 时放到根目录） */
	private String parentId;

	/** 是否复制考试/答题设置（默认 true；无论是否复制，新副本均强制设为未发布草稿状态） */
	private Boolean copySetting;

	/** 是否同时复制原试卷的班级/学员白名单授权（默认 false） */
	private Boolean copyPartners;

}
