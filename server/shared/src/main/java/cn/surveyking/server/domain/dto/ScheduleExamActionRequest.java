// 课次发卷任务操作请求 DTO（取消/重试）。
package cn.surveyking.server.domain.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class ScheduleExamActionRequest {

	@NotBlank(message = "发卷绑定ID不能为空")
	private String id;

}
