package cn.surveyking.server.core.uitls;

import lombok.Data;
import lombok.experimental.Accessors;
import org.dhatim.fastexcel.Workbook;
import org.dhatim.fastexcel.Worksheet;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class ExcelExporter {

	private Workbook workbook;

	private Map<String, List<String>> columnsBySheet = new ConcurrentHashMap<>();

	private Map<String, Integer> rowIndexBySheet = new ConcurrentHashMap<>();

	private final ByteArrayOutputStream os = new ByteArrayOutputStream();

	private final OutputStream target;

	ThreadLocal<Worksheet> localSheet = new ThreadLocal<>();

	protected static ThreadLocal<Integer> localOpenid = new ThreadLocal<>();

	public ExcelExporter() {
		this.target = os;
		this.workbook = new Workbook(os, "survey", "1.0");
	}

	public ExcelExporter(OutputStream outputStream) {
		if (outputStream == null) {
			throw new IllegalArgumentException("outputStream 不能为 null");
		}
		this.target = outputStream;
		this.workbook = new Workbook(outputStream, "survey", "1.0");
	}

	public Worksheet createSheet(String sheetName) {
		Worksheet worksheet = workbook.newWorksheet(sheetName);
		worksheet.fitToWidth((short) 10);
		worksheet.setFitToPage(true);
		localSheet.set(worksheet);
		rowIndexBySheet.put(sheetName, 1);
		return worksheet;
	}

	public void createHeader(List<String> columns) {
		Worksheet sheet = localSheet.get();
		for (int i = 0; i < columns.size(); i++) {
			sheet.value(0, i, sanitizeFormula(columns.get(i)));
		}
	}

	public void createRow(List<List<Object>> rows) {
		Worksheet sheet = localSheet.get();
		String sheetName = sheet.getName();
		int rowNum = rowIndexBySheet.get(sheetName);
		for (int i = 0; i < rows.size(); i++) {
			List<Object> row = rows.get(i);
			for (int c = 0; c < row.size(); c++) {
				Object value = row.get(c);
				if (value instanceof Number) {
					sheet.value(rowNum, c, (Number) value);
				}
				else if (value instanceof String) {
					sheet.value(rowNum, c, sanitizeFormula((String) value));
				}
				else if (value != null) {
					sheet.value(rowNum, c, sanitizeFormula(value.toString()));
				}
			}
			rowNum++;
		}
		rowIndexBySheet.put(sheetName, rowNum);
	}

	/** 对可能被表格软件当作公式求值的文本前缀单引号，防止公式注入。 */
	public static String sanitizeFormula(String text) {
		if (text == null || text.isEmpty()) {
			return text;
		}
		char first = text.charAt(0);
		if (isFormulaPrefix(first)) {
			return "'" + text;
		}
		for (int i = 0; i < text.length(); i++) {
			char ch = text.charAt(i);
			if (ch == ' ' || ch == '\t' || ch == '\r' || ch == '\n') {
				continue;
			}
			if (isFormulaPrefix(ch)) {
				return "'" + text;
			}
			break;
		}
		return text;
	}

	private static boolean isFormulaPrefix(char ch) {
		return ch == '=' || ch == '+' || ch == '-' || ch == '@' || ch == '\t' || ch == '\r';
	}

	/** 收尾并返回字节 */
	public ByteArrayInputStream export() {
		if (this.target != this.os) {
			throw new IllegalStateException("本实例写的是外部流，请改用 exportToStream()；export() 只适用于无参构造");
		}
		try {
			this.workbook.finish();
		}
		catch (IOException e) {
			throw new IllegalStateException("导出 Excel 失败：" + e.getMessage(), e);
		}
		finally {
			localSheet.remove();
		}
		return new ByteArrayInputStream(this.os.toByteArray());
	}

	/** 收尾（把内容写进构造时给的流） */
	public void exportToStream() {
		try {
			this.workbook.finish();
		}
		catch (IOException e) {
			throw new IllegalStateException("导出 Excel 失败：" + e.getMessage(), e);
		}
		finally {
			localSheet.remove();
		}
	}

	@Data
	@Accessors(chain = true)
	public static class Builder {

		private String sheetName = "Sheet1";

		private List<String> columns;

		private List<List<Object>> rows;

		private OutputStream outputStream;

		public ExcelExporter build() {
			ExcelExporter excelExporter;
			if (this.outputStream != null) {
				excelExporter = new ExcelExporter(this.outputStream);
			}
			else {
				excelExporter = new ExcelExporter();
			}
			removeEmptyColumn(SchemaHelper.getOpenIdColumnName(), SchemaHelper.localOpenId);
			removeEmptyColumn(SchemaHelper.getWechatNicknameColumnName(), SchemaHelper.localWechatNickname);
			removeEmptyColumn(SchemaHelper.getWechatAvatarColumnName(), SchemaHelper.localWechatAvatar);
			excelExporter.createSheet(this.sheetName);
			excelExporter.createRow(this.rows);
			excelExporter.createHeader(this.columns);

			return excelExporter;
		}

		private void removeEmptyColumn(String columnName, ThreadLocal<Boolean> present) {
			int columnIndex = this.columns.indexOf(columnName);
			if (!Boolean.TRUE.equals(present.get()) && columnIndex != -1) {
				this.columns.remove(columnIndex);
				this.rows.forEach(row -> {
					if (row != null && columnIndex < row.size()) {
						row.remove(columnIndex);
					}
				});
			}
			present.remove();
		}

	}

}
