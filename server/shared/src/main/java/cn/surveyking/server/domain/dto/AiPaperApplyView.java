package cn.surveyking.server.domain.dto;

import lombok.Data;






@Data
public class AiPaperApplyView {

	private String projectId;


	private Integer added;


	private Integer total;

	private Boolean mocked;

}
