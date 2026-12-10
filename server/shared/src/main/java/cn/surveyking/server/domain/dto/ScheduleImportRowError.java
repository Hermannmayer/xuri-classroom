// 课表 Excel 导入单行错误或跳过明细 DTO。
package cn.surveyking.server.domain.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ScheduleImportRowError {

	private int rowNo;

	private String message;

}
