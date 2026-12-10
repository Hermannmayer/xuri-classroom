// 单节排课保存结果 DTO，附带发卷联动提示数。
package cn.surveyking.server.domain.dto;

import lombok.Data;

@Data
public class ScheduleItemSaveResultView {

	private ScheduleItemView item;

	private int rescheduledExamCount;

	private int dispatchedExamWarningCount;

}
