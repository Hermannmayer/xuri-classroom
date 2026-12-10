// 课次周视图查询条件 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

@Data
public class ScheduleItemQuery {

	private String viewMode;

	private String classId;

	private String scheduleId;

	private String teacherId;

	private String startDate;

	private String endDate;

}
