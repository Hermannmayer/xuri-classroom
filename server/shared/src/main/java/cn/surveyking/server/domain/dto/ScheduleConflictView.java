// 排课时间冲突详情 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.Date;

@Data
public class ScheduleConflictView {

	private String type;

	private String conflictItemId;

	private String lessonDate;

	private Date startAt;

	private Date endAt;

	private String courseName;

	private String className;

	private String teacherName;

	private String message;

}
