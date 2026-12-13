// 导出筛选条件与去重口径 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.Date;
import java.util.List;

/** 描述统一导出数据源的筛选条件、去重模式与明细展开模式。 */
@Data
public class AnswerExportCriteria {

	private String projectId;

	private String classId;

	private String sessionId;

	private Integer attemptNo;

	private Date startTime;

	private Date endTime;

	private String gradeStatus;

	private String createByName;

	private Double minScore;

	private Double maxScore;

	private Boolean includeAnonymous;

	private List<String> ids;

	private DedupMode dedupMode = DedupMode.ALL;

	private DetailMode detailMode = DetailMode.ANSWER_WITH_SCORE;

	public enum DedupMode {
		ALL, BEST_SCORE, LATEST
	}

	public enum DetailMode {
		ANSWER_ONLY, ANSWER_WITH_SCORE, SPLIT_COLUMNS
	}

}
