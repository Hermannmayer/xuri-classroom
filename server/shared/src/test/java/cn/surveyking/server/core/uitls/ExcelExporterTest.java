// 验证 ExcelExporter 的公式注入转义、数值类型保留与多批次追加行号递增。
package cn.surveyking.server.core.uitls;

import org.dhatim.fastexcel.reader.CellType;
import org.dhatim.fastexcel.reader.ReadableWorkbook;
import org.dhatim.fastexcel.reader.Row;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ExcelExporterTest {

	@Test
	void sanitizeFormulaPrefixesDangerousLeads() {
		assertEquals("'=1+1", ExcelExporter.sanitizeFormula("=1+1"));
		assertEquals("'+cmd", ExcelExporter.sanitizeFormula("+cmd"));
		assertEquals("'-2+3", ExcelExporter.sanitizeFormula("-2+3"));
		assertEquals("'@SUM", ExcelExporter.sanitizeFormula("@SUM"));
		assertEquals("'\t=1", ExcelExporter.sanitizeFormula("\t=1"));
		assertEquals("normal text", ExcelExporter.sanitizeFormula("normal text"));
	}

	@Test
	void createRowPreservesNumbersAndAppendsWithoutOverwrite() throws Exception {
		ExcelExporter exporter = new ExcelExporter();
		exporter.createSheet("Sheet1");
		exporter.createHeader(Arrays.asList("label", "intVal", "doubleVal"));
		exporter.createRow(buildRows(1, 5));
		exporter.createRow(buildRows(6, 5));

		ByteArrayInputStream in = exporter.export();
		List<Row> rows;
		try (ReadableWorkbook workbook = new ReadableWorkbook(in)) {
			rows = workbook.getFirstSheet().read();
		}

		assertEquals(11, rows.size());

		Row firstDataRow = rows.get(1);
		assertEquals("row-1", firstDataRow.getCellAsString(0).orElse(null));
		assertEquals(CellType.NUMBER, firstDataRow.getCell(1).getType());
		assertEquals(1, firstDataRow.getCellAsNumber(1).orElseThrow().intValue());
		assertEquals(CellType.NUMBER, firstDataRow.getCell(2).getType());
		assertEquals(1.5, firstDataRow.getCellAsNumber(2).orElseThrow().doubleValue());

		Row lastDataRow = rows.get(10);
		assertEquals("row-10", lastDataRow.getCellAsString(0).orElse(null));
		assertEquals(10, lastDataRow.getCellAsNumber(1).orElseThrow().intValue());
	}

	private static List<List<Object>> buildRows(int start, int count) {
		List<List<Object>> rows = new ArrayList<>();
		for (int i = 0; i < count; i++) {
			int num = start + i;
			rows.add(Arrays.asList("row-" + num, Integer.valueOf(num), Double.valueOf(num + 0.5)));
		}
		return rows;
	}

}
