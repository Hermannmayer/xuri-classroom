// 课次明细列表与详情视图 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.Date;

@Data
public class ScheduleItemView {

	private String id;

	private String scheduleId;

	private String classId;

	private String className;

	private String courseId;

	private String courseName;

	private String courseCategory;

	private String teacherId;

	private String teacherName;

	private String lessonTitle;

	private String lessonDate;

	private Integer dayOfWeek;

	private Integer periodNo;

	private Date startAt;

	private Date endAt;

	private String location;

	private String status;

	private String scheduleStatus;

	private ScheduleItemConfig config;

	private Boolean canEdit;

	private Boolean canEditContent;

	private Boolean canDispatchExam;

	private Integer examCount;

	private Integer pendingExamCount;

}
