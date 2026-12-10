// 学员课次关联考试状态视图 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.Date;

@Data
public class StudentLessonExamView {

	private String projectId;

	private String projectName;

	private String sessionId;

	private String classId;

	private String dispatchStatus;

	private Date examStartAt;

	private Date examEndAt;

	private String examStatus;

	private Integer attemptCount;

	private Double bestScore;

	private String latestAnswerId;

}
