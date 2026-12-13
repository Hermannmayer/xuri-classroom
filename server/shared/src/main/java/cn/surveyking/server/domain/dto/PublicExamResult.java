package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.LinkedHashMap;
import java.util.List;





@Data
public class PublicExamResult {

	private String name;






	private String answererName;

	private SurveySchema schema;




	private Double examScore;




	private AnswerMetaInfo metaInfo;




	private AnswerExamInfo examInfo;




	private LinkedHashMap answer;




	private Integer rank;

	private Boolean exerciseMode;




	/** 有作答内容的文件资料题：不计分，单独下发，不参与逐题计分与拍平口径 */
	private List<FileQuestion> fileQuestions;

	/** 成绩单里的文件资料题：上传 / 文本 / 选项三种作答方式共用一套结构 */
	@Data
	public static class FileQuestion {

		private String id;

		private String title;

		private String fileTitle;

		private String answerMode;

		private String text;

		private List<String> fileIds;

		private List<FileOption> options;

	}

	/** 文件题的选项：selected 表示学员是否选中 */
	@Data
	public static class FileOption {

		private String value;

		private String label;

		private Boolean selected;

	}

}
