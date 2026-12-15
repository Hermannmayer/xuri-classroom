package cn.surveyking.server.domain.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.Data;


@Data
@JsonIgnoreProperties(ignoreUnknown = true)
public class ClassResourceSetting {


	private Integer extraAttempts;


	private Boolean answerAnalysis;


	private Boolean practiceEnabled;

	/** 来源：MANUAL=班级手动分配，SCHEDULE=课表联动 */
	private String source;

	/** 课表题库开放模式：LESSON_DAY | FROM_LESSON_DAY | SCHEDULE */
	private String scheduleAccessMode;

	/** 最近关联的课次ID */
	private String scheduleItemId;

	/** 班级资源列表展示用课次摘要 */
	private String scheduleTitle;

	/** 关联课次日期（yyyy-MM-dd） */
	private String lessonDate;

}
