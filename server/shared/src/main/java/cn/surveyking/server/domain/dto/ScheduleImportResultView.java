// 课表 Excel 批量导入结果汇总 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.List;

@Data
public class ScheduleImportResultView {

	private int importedCount;

	private int skippedCount;

	private List<ScheduleImportRowError> errors = new ArrayList<>();

}
