// 课次停课或恢复状态请求 DTO。
package cn.surveyking.server.domain.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class ScheduleItemStatusRequest {

	@NotBlank(message = "课次ID不能为空")
	private String id;

	@NotBlank(message = "状态不能为空")
	private String status;

}
