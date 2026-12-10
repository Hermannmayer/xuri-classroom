// 课表可选试卷视图 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

@Data
public class ScheduleSelectableExamView {

	private String id;

	private String name;

	private Integer status;

	private Boolean recommended;

}
