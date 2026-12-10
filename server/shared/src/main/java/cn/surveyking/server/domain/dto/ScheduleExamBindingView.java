// 课次绑定发卷任务视图 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.Date;

@Data
public class ScheduleExamBindingView {

	private String id;

	private String scheduleItemId;

	private String projectId;

	private String projectName;

	private String sessionName;

	private String sessionId;

	private String classResourceId;

	private String dispatchMode;

	private String relativeAnchor;

	private Integer offsetMinutes;

	private Date triggerAt;

	private Date examStartAt;

	private Date examEndAt;

	private String dispatchStatus;

	private String errorMsg;

	private Date dispatchedAt;

	private Integer submittedCount;

	private Integer totalStudents;

}
