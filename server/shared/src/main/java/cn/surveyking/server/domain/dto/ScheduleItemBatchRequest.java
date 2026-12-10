// 按周规律批量排课请求 DTO。
package cn.surveyking.server.domain.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import lombok.Data;

import java.util.List;

@Data
public class ScheduleItemBatchRequest {

	@NotBlank(message = "所属课表不能为空")
	private String scheduleId;

	@NotBlank(message = "课程不能为空")
	private String courseId;

	private String teacherId;

	private String lessonTitlePrefix;

	@NotBlank(message = "开始日期不能为空")
	private String startDate;

	@NotBlank(message = "结束日期不能为空")
	private String endDate;

	@NotEmpty(message = "请至少选择一天星期")
	private List<Integer> daysOfWeek;

	private Integer periodNo;

	@NotBlank(message = "开始时间不能为空")
	private String startTime;

	@NotBlank(message = "结束时间不能为空")
	private String endTime;

	private String location;

	private Boolean allowTeacherOverlap;

	private Boolean skipConflicts;

}
