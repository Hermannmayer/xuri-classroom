package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.List;

/** 场次创建/修改请求；startAt / endAt 传 yyyy-MM-dd HH:mm:ss、yyyy-MM-dd HH:mm 或毫秒时间戳，空表示不限 */
@Data
public class ProjectSessionRequest {

	private String id;

	private String projectId;

	private String name;

	private String startAt;

	private String endAt;

	private Integer status;

	private List<String> classIds;

}
