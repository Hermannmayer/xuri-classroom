// 学员单份试卷作答进度视图 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

@Data
public class StudentExamProgressView {

	private String projectId;

	private int attemptCount;

	private Double bestScore;

	private String latestAnswerId;

}
