// 课程创建与更新请求 DTO。
package cn.surveyking.server.domain.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class CourseRequest {

	private String id;

	@NotBlank(message = "课程名称不能为空")
	private String name;

	private String code;

	private String category;

	private String description;

	private Integer totalHours;

	private String orgDeptId;

	private Boolean shared;

	private String defaultRepoId;

	private String folderId;

	private Integer status;

}
