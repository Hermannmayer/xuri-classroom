package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.List;


@Data
public class PublicQuestionRequest {

	private String id;

	private String answerId;

	private String questionId;

	private List<String> questionIds;

	private Boolean preview;

}
