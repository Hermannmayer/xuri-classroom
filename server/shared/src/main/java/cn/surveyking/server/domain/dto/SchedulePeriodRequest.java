// 作息节次模板保存请求 DTO。
package cn.surveyking.server.domain.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class SchedulePeriodRequest {

	private String id;

	@NotNull(message = "节次序号不能为空")
	private Integer periodNo;

	@NotBlank(message = "节次名称不能为空")
	private String name;

	@NotBlank(message = "开始时间不能为空")
	private String startTime;

	@NotBlank(message = "结束时间不能为空")
	private String endTime;

	private Integer sortCode;

}
