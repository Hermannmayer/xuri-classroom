// 课程目录分页查询参数 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;
import lombok.EqualsAndHashCode;

@Data
@EqualsAndHashCode(callSuper = true)
public class CourseQuery extends PageQuery {

	private String keyword;

	private String category;

	private Integer status;

	private Boolean selectableOnly;

}
