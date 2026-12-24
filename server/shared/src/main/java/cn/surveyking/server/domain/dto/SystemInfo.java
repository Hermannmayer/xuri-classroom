package cn.surveyking.server.domain.dto;

import lombok.Data;
import lombok.ToString;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;





@Data
public class SystemInfo {




	private String id;




	private String name;




	private String description;




	private String avatar;




	private String locale;




	private String version;

	private RegisterInfo registerInfo;

	private SystemSetting setting;

	private String publicKey;

	private Boolean aiEnabled;

	private Boolean updateCheckEnabled;

	private Boolean demoMode;

	private OAuthProviderAvailability oauthProviders;

	@Data
	public static class RegisterInfo {




		private Boolean registerEnabled;




		private List<String> roles = new ArrayList<>();




		private Boolean strongPasswordEnabled;







		private String deptId;

	}

	@Data
	public static class SystemSetting {




		private Boolean captchaEnabled;




		private String copyright;




		private String recordNum;

		private Boolean footerEnabled;

		private String footerTagline;

		private List<FooterLink> footerLinks;

		/** 允许显示底栏的场景集合：app(登录)、admin(后台)、answer(答题)、result(成绩单)；为空时默认全显示 */
		private List<String> footerScopes;

		/** 公安备案号（可选） */
		private String policeRecordNum;

		/** 底栏自定义补充说明（可选） */
		private String footerNote;

		@Data
		public static class FooterLink {

			private String label;

			private String url;

		}

		private String favicon;

		/** 品牌主色调（#RRGGBB，可选） */
		private String brandPrimaryColor;

		/** 登录页副标题 / 品牌标语（可选） */
		private String brandSlogan;

		/** 导出文件页脚是否显示（可选） */
		private Boolean exportFooterEnabled;

		/** 导出文件页脚文案（可选） */
		private String exportFooterText;

		/** 导出文件水印文案（可选） */
		private String exportWatermarkText;




		private String amapKey;




		private String amapSecurityJsCode;





		private Boolean copyProtected;




		private Boolean watermarkEnabled;




		private String watermarkMode;






		private String collaboratorAuthority;








		private String exportPassword;


		private Boolean exportPasswordEnabled;


		private Boolean updateCheckEnabled;


		private String updateGithubRepo;


		private String updateApiBase;

		private Boolean setupCompleted;


		private String updateManifestUrl;

		private String updateDownloadMirrors;


		private Integer updateCheckIntervalHours;

		private UpdateStatus updateStatus;







		private Boolean anonymousCleanupEnabled;


		private Integer anonymousRetentionDays;


		private Date anonymousLastCleanupAt;


		private Integer anonymousLastCleanupCount;









		private Boolean anonymousPurgeEnabled;





		private Integer anonymousPurgeDelayDays;







		private Integer answerPdfConcurrency;







		private Boolean pauseAnswerPdfDuringExam;

		/** 文件上传策略：按个人 / 老师 / 课程三档限制大小、类型与配额 */
		private FilePolicy filePolicy;

	}

	/** 文件策略：全局上限与三档规则，字段留空表示沿用全局 file-storage.* 默认值 */
	@Data
	public static class FilePolicy {

		/** 整站登录上传单文件上限（MB），空或 <=0 表示默认 2048 MB */
		private Long globalMaxFileSizeMb;

		/** 公开/匿名答题附件单文件上限（MB），空或 <=0 表示默认 20 MB */
		private Long publicMaxFileSizeMb;

		private FilePolicyRule personal;

		private FilePolicyRule teacher;

		private FilePolicyRule course;

		/** 图片上传压缩处理策略，留空沿用系统默认 */
		private ImagePolicy imagePolicy;

		@Data
		public static class ImagePolicy {

			private Boolean enabled;

			private Integer maxWidth;

			private Double quality;

			private Integer skipBelowKb;

			private Boolean keepOriginal;
		}

		@Data
		public static class FilePolicyRule {

			/** 单文件上限（MB），空或 <=0 表示沿用全局默认 */
			private Long maxFileSizeMb;

			/** 该档位总配额（MB），空或 <=0 表示不限制 */
			private Long quotaMb;

			/** 允许的扩展名，空表示沿用全局白名单 */
			private List<String> allowedTypes;
		}
	}

	@Data
	public static class UpdateStatus {

		private Long checkedAt;

		private String currentVersion;

		private String latestVersion;

		private Boolean hasUpdate;

		private Boolean enabled;

		private String error;

		private String channel;
	}

	@Data
	public static class AiSetting {

		private Boolean enabled;

		private String provider;

		private String displayName;

		private String baseUrl;

		private List<String> models;

		private Map<String, ModelMeta> modelMeta;

		private String defaultModel;

		private Map<String, String> sceneModels;

		@ToString.Exclude
		private String apiKey;





		@ToString.Exclude
		private String token;

		private String prompt;







		private Integer dailyTokenLimit;






		private Integer perUserDailyLimit;







		private Integer maxChatTurns;







		private Integer maxTurnChars;







		private Integer rateLimitPerMinute;

		/** 是否开放学员端 AI 错题讲解与本节伴学问答（默认关闭） */
		private Boolean studentAiEnabled;

		/** 单个学员每日 AI 调用次数上限（默认 20，范围 1..200） */
		private Integer studentDailyLimit;

		@Data
		public static class ModelMeta {

			private String displayName;

			private Integer contextWindow;

			private Integer maxOutputTokens;

			private List<String> inputTypes;
		}

	}

}
