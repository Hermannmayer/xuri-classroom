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

	/**
	 * 班级独有试卷设置覆写（v3.1.8）：
	 * 与 ProjectSetting 结构同构，所有字段默认为 null（表示继承试卷全局设置）；
	 * 仅非 null 字段在学员打开/作答/查分时按班级动态覆写，绝不修改全局 t_project.setting。
	 */
	private ProjectSettingOverride projectSettingOverride;

	@Data
	@JsonIgnoreProperties(ignoreUnknown = true)
	public static class ProjectSettingOverride {

		private AnswerOverride answerSetting;

		private ExamOverride examSetting;

		private SubmittedOverride submittedSetting;

	}

	@Data
	@JsonIgnoreProperties(ignoreUnknown = true)
	public static class AnswerOverride {

		private Boolean onePageOneQuestion;

		private Boolean autoNextAfterAnswer;

		private Boolean answerSheetVisible;

		private Boolean progressBar;

		private Boolean questionNumber;

		private Boolean autoSave;

		private Boolean copyEnabled;

		private Boolean loginRequired;

		private Boolean answererNameRequired;

		private Boolean wechatOnly;

		private Boolean wechatUserInfo;

		private String password;

		private Boolean clearPassword;

		private Long maxAnswers;

		private String defaultLocale;

		private ProjectSetting.UniqueLimitSetting loginLimit;

		private ProjectSetting.UniqueLimitSetting ipLimit;

		private ProjectSetting.UniqueLimitSetting cookieLimit;

	}

	@Data
	@JsonIgnoreProperties(ignoreUnknown = true)
	public static class ExamOverride {

		private Boolean scoringEnabled;

		private Boolean exerciseMode;

		private Boolean passMode;

		private Integer passModePerSeconds;

		private Boolean randomOrder;

		private Integer minSubmitMinutes;

		private Integer maxSubmitMinutes;

		private Integer maxSwitchScreenTimes;

		private Boolean rankingEnabled;

		private Boolean favoriteEnabled;

	}

	@Data
	@JsonIgnoreProperties(ignoreUnknown = true)
	public static class SubmittedOverride {

		private Boolean answerAnalysis;

		private Boolean transcriptVisible;

		private Boolean rankVisible;

		private Boolean enableUpdate;

		private String redirectUrl;

	}

}
