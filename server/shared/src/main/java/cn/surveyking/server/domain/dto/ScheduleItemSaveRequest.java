// 单节排课或调课保存请求 DTO。
package cn.surveyking.server.domain.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.util.Date;

@Data
public class ScheduleItemSaveRequest {

	private String id;

	@NotBlank(message = "所属课表不能为空")
	private String scheduleId;

	@NotBlank(message = "课程不能为空")
	private String courseId;

	private String teacherId;

	private String lessonTitle;

	@NotBlank(message = "上课日期不能为空")
	private String lessonDate;

	private Integer periodNo;

	@NotNull(message = "上课开始时间不能为空")
	private Date startAt;

	@NotNull(message = "下课结束时间不能为空")
	private Date endAt;

	private String location;

	private ScheduleItemConfig config;

}
