package cn.surveyking.server.domain.dto;

import cn.surveyking.server.core.constant.AnswerFreqEnum;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.constant.ProjectPartnerTypeEnum;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.io.Serializable;
import java.util.LinkedHashMap;
import java.util.List;





@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ProjectSetting {




	@Builder.Default
	private Integer status = 0;

	private ProjectModeEnum mode;

	@Builder.Default
	AnswerSetting answerSetting = new AnswerSetting();

	@Builder.Default
	SubmittedSetting submittedSetting = new SubmittedSetting();

	@Builder.Default
	ExamSetting examSetting = new ExamSetting();

	/** PDF 底图可视化套打模板配置（用于原格式承诺书/申请表/多手写签名套打导出） */
	private PdfOverlayTemplate pdfOverlayTemplate;

	@Data
	public static class PdfOverlayTemplate implements Serializable {

		private String fileId;

		private String fileName;

		private Integer pageCount;

		/** 是否在公开问卷填写页顶部展示原始 PDF 供填写人阅读确认（默认 true） */
		private Boolean showInSurveyHeader = Boolean.TRUE;

		/** 按人拆分 ZIP 时的文件命名模板，如 "{{answererName}}-承诺书" */
		private String fileNamePattern;

		private List<OverlayField> fields;

	}

	@Data
	public static class OverlayField implements Serializable {

		private String id;

		/** QUESTION（问卷题目）或 SYSTEM（系统字段：submitYear/submitMonth/submitDay/submitDate/submitDateCn/answererName/seq） */
		private String sourceType;

		/** 题目 id 或系统字段 key */
		private String sourceKey;

		private String label;

		private Integer pageIndex;

		@JsonProperty("xPct")
		private Double xPct;

		@JsonProperty("yPct")
		private Double yPct;

		@JsonProperty("wPct")
		private Double wPct;

		@JsonProperty("hPct")
		private Double hPct;

		private Float fontSize;

		/** LEFT / CENTER / RIGHT */
		private String align;

	}

	@Data
	public static class AnswerSetting {




		private String password;

		private Boolean clearPassword;




		private Boolean progressBar;







		private Boolean answererNameRequired;




		private Boolean loginRequired;




		private Boolean questionNumber = true;




		private Boolean autoSave;

		private LinkedHashMap initialValues;




		private Long maxAnswers;




		private Long endTime;




		private Boolean wechatOnly;




		private Boolean wechatUserInfo;




		private UniqueLimitSetting ipLimit;




		private UniqueLimitSetting cookieLimit;




		private UniqueLimitSetting loginLimit;




		private Boolean onePageOneQuestion;

		private Boolean autoNextAfterAnswer;

		private Boolean answerSheetVisible;






		private Integer whitelistType;




		private UniqueLimitSetting whitelistLimit;




		private TriggerType triggerType = TriggerType.onBlur;




		private Boolean copyEnabled = true;




		private String defaultLocale;

	}

	public enum TriggerType {




		onInput,



		onBlur,



		onSubmit

	}

	@Data
	public static class SubmittedSetting {




		private String contentHtml;




		private Boolean enableUpdate;




		private String redirectUrl;




		private List<PublicQuery> publicQuery;




		private Boolean answerAnalysis;




		private Boolean transcriptVisible;




		private Boolean rankVisible;

	}

	@Data
	public static class UniqueLimitSetting {




		private Integer limitNum;




		private AnswerFreqEnum limitFreq;

		public UniqueLimitSetting() {
		}

		public UniqueLimitSetting(Integer limitNum, AnswerFreqEnum limitFreq) {
			this.limitNum = limitNum;
			this.limitFreq = limitFreq;
		}

	}




	@Data
	public static class LinkWithInitialValuesSetting {




		private String id;

		private LinkedHashMap initialValues;

	}

	@Data
	public static class ExamSetting {




		private Boolean scoringEnabled;




		private Long startTime;




		private Long endTime;




		private Integer minSubmitMinutes;




		private Integer maxSubmitMinutes;




		private Boolean rankingEnabled;




		private Boolean exerciseMode;




		private Boolean passMode;




		private Integer passModePerSeconds;




		private Boolean randomOrder;




		private List<RandomSurveyCondition> randomSurvey;




		private Boolean randomSurveyWrong;




		private Integer maxSwitchScreenTimes;




		private Boolean favoriteEnabled = true;

	}




	@Data
	public static class PublicQuery {




		private String id;




		private String title;




		private Boolean enabled;




		private String description;




		private String password;




		private String conditionQuestion;




		private LinkedHashMap<String, Integer> fieldPermission;




		private Boolean enableUpdate;




		private List<String> linkValidityPeriod;

	}




	@Data
	public static class RandomSurveyCondition implements Serializable {

		private String id;




		private String repoId;




		private Integer questionsNum;




		private Double examScore;




		private List<String> tags;




		private List<String> types;

	}

}
