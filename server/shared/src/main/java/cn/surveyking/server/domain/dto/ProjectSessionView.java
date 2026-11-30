package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.List;

/** 场次视图：管理面板表格的一行；startAt / endAt 为 yyyy-MM-dd HH:mm:ss，空表示不限 */
@Data
public class ProjectSessionView {

	private String id;

	private String projectId;

	private String name;

	private String token;

	private String startAt;

	private String endAt;

	private Integer status;

	private List<String> classIds;

	private Boolean isDefault;

	private Long answerCount;

}
