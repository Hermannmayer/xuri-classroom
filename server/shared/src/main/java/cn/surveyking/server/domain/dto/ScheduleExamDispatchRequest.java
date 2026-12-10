// 课次立即或定时发卷请求 DTO。
package cn.surveyking.server.domain.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

import java.util.Date;

@Data
public class ScheduleExamDispatchRequest {

	@NotBlank(message = "课次ID不能为空")
	private String scheduleItemId;

	@NotBlank(message = "试卷ID不能为空")
	private String projectId;

	private String sessionName;

	@NotBlank(message = "发卷时机不能为空")
	private String dispatchMode;

	private String relativeAnchor;

	private Integer offsetMinutes;

	private Date triggerAt;

	private Date examStartAt;

	private Date examEndAt;

	private Boolean autoNotify;

}
