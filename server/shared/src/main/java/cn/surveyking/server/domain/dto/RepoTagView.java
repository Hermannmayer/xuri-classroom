package cn.surveyking.server.domain.dto;

import lombok.Data;

/** 标签字典的一行：给「标签管理」页用 */
@Data
public class RepoTagView {

	private String id;

	private String repoId;

	/** 所属题库名；repoId 为空时为「全局通用」 */
	private String repoName;

	private String name;

	/** 标签分组/大类 */
	private String groupName;

	/** approved 已确认 / pending 待确认（AI 新建） */
	private String status;

	private String source;

	/** 被合并到的标签名；有值表示这个标签已废弃 */
	private String mergedToName;

	private Integer useCount;
}
