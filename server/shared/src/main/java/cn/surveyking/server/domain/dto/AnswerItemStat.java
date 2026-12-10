package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.math.BigDecimal;

@Data
public class AnswerItemStat {

	private String questionId;

	private String optionId;

	private Long cnt;

	private BigDecimal minVal;

	private BigDecimal maxVal;

	private BigDecimal sumVal;

	private BigDecimal avgVal;

}