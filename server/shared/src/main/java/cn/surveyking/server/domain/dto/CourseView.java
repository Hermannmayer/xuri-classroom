// 课程目录列表与详情视图 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.Date;

@Data
public class CourseView {

	private String id;

	private String name;

	private String code;

	private String category;

	private String description;

	private Integer totalHours;

	private String orgDeptId;

	private String orgDeptName;

	private Boolean shared;

	private String defaultRepoId;

	private String defaultRepoName;

	private String folderId;

	private Integer status;

	private Date createAt;

	private String createBy;

	private Boolean manageable;

}
