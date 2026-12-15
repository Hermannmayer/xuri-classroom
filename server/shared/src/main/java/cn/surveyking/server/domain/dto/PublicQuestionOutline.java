package cn.surveyking.server.domain.dto;

import lombok.Data;


@Data
public class PublicQuestionOutline {

	private String id;

	/** 所属父题组 ID（顶层节点为 null），供前端继承题组显隐 */
	private String parentId;

	/** 节点自身显隐规则（JSON 字符串），供结构节点与逐题加载求值 */
	private String visibleRule;

	private SurveySchema.QuestionType type;

	private Integer number;

	private Boolean required;

	/** 结构题（说明/题组/文件资料）的标题；数据题不下发，避免题干提前泄漏 */
	private String title;

	/** 说明题正文（富文本 HTML）；其它题型为 null */
	private String content;

	/** 文件资料题的附件（其它题型为 null），省得前端再为每道题多跑一次请求 */
	private java.util.List<String> fileIds;

	private String fileTitle;

	private String fileDisplay;

	/** 文件题的作答方式与配套配置，供匿名作答页直接渲染 */
	private String answerMode;

	private Boolean multiple;

	private java.util.List<SurveySchema.DataSource> dataSource;

	private Integer maxFileCount;

	private Double maxFileSize;

	private Integer rows;

}
