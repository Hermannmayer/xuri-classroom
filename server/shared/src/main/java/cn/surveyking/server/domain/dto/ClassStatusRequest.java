package cn.surveyking.server.domain.dto;

import lombok.Data;

/** 班级停用 / 启用请求：deptId 与 id 二选一必填，disabled=true 表示停用 */
@Data
public class ClassStatusRequest {

	private String deptId;

	private String id;

	private Boolean disabled;

}
