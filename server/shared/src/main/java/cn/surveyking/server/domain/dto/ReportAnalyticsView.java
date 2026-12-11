package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 报表后端聚合统计结果（取代前端 pageSize=-1 全量拉取原始答卷）。
 */
@Data
public class ReportAnalyticsView {

	private Overview overview = new Overview();

	private ScoreStats scoreStats;

	private List<TypeSummaryRow> typeSummary = new ArrayList<>();

	private List<QuestionStatRow> itemStats = new ArrayList<>();

	private Map<String, List<TextBucket>> questionTexts = new LinkedHashMap<>();

	@Data
	public static class Overview {
		private int started;
		private int submitted;
		private int anonymous;
		private double completion;
		private Double averageDuration;
	}

	@Data
	public static class ScoreStats {
		private double totalScore;
		private int scored;
		private double mean;
		private double median;
		private double std;
		private double min;
		private double max;
		private int pass;
		private int excellent;
		private double passLine;
		private double excellentLine;
		private List<ScoreBucket> buckets = new ArrayList<>();
	}

	@Data
	public static class ScoreBucket {
		private String label;
		private double min;
		private double max;
		private int count;
	}

	@Data
	public static class TypeSummaryRow {
		private String type;
		private int questionCount;
		private int answered;
		private int scored;
		private int correct;
	}

	@Data
	public static class QuestionStatRow {
		private String id;
		private double max;
		private int total;
		private int answered;
		private int scored;
		private int wrong;
		private int blank;
		private Double rate;
		private Double avg;
		private Double discrimination;
	}

	@Data
	public static class TextBucket {
		private String label;
		private int count;
	}
}
