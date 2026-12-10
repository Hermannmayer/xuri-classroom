// 批量排课结果 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.List;

@Data
public class ScheduleBatchResultView {

	private int createdCount;

	private List<ScheduleConflictView> skippedConflicts = new ArrayList<>();

}
