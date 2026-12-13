// 可插拔成绩册 Sheet 写入器接口。
package cn.surveyking.server.core.export;

import cn.surveyking.server.domain.dto.AnswerExportCriteria;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.ProjectView;
import org.dhatim.fastexcel.Workbook;

import java.io.IOException;
import java.util.List;

/** 由 ScoreWorkbookWriter 按顺序调用，向同一 Excel 工作簿追加一个 Sheet。 */
public interface ScoreSheetWriter {

	String sheetName();

	boolean supports(ProjectView project, AnswerExportCriteria criteria);

	void write(Workbook workbook, ProjectView project, AnswerExportCriteria criteria, List<AnswerView> rows)
			throws IOException;

}
