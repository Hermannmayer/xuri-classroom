// 排课冲突预检请求 DTO。
package cn.surveyking.server.domain.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.util.Date;

@Data
public class ScheduleConflictCheckRequest {

	private String excludeItemId;

	private String scheduleId;

	private String classId;

	private String teacherId;

	@NotNull(message = "开始时间不能为空")
	private Date startAt;

	@NotNull(message = "结束时间不能为空")
	private Date endAt;

	private Boolean allowTeacherOverlap;

}
