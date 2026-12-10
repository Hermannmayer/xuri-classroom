// 班级课表发布或归档请求 DTO。
package cn.surveyking.server.domain.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class ClassSchedulePublishRequest {

	@NotBlank(message = "课表ID不能为空")
	private String id;

	@NotBlank(message = "目标状态不能为空")
	private String status;

}
