// 作息节次模板视图 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

@Data
public class SchedulePeriodView {

	private String id;

	private Integer periodNo;

	private String name;

	private String startTime;

	private String endTime;

	private Integer sortCode;

}
