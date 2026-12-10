// 学员周课表课次卡片视图 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

@Data
public class StudentScheduleItemView {

	private String id;

	private String classId;

	private String className;

	private String courseId;

	private String courseName;

	private String teacherName;

	private String lessonTitle;

	private String lessonDate;

	private Integer dayOfWeek;

	private Date startAt;

	private Date endAt;

	private String location;

	private String status;

	private Integer materialCount;

	private List<String> repoIds = new ArrayList<>();

	private List<StudentLessonExamView> exams = new ArrayList<>();

}
