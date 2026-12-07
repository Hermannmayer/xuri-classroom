package cn.surveyking.server.domain.dto;

import lombok.Data;









@Data
public class AiRepoAuditRequest {


	private String repoId;


	private String chapter;


	private java.util.List<String> templateIds;


	private Integer limit;


	private Boolean includeDuplicates;


	private Boolean includeAnalysis;


	/** 跳过已经填好的题：补解析时跳过已有解析的题目，查重不受影响 */
	private Boolean skipFilled;

}
