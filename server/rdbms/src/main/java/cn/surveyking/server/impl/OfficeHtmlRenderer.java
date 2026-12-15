package cn.surveyking.server.impl;

import org.apache.commons.lang3.StringUtils;
import org.apache.poi.EncryptedDocumentException;
import org.apache.poi.hssf.usermodel.HSSFWorkbook;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/** 表格预览的服务端渲染：把 xlsx/xls/csv 拼成自包含 HTML 表格，单元格一律转义，行列数有硬上限 */
@Component
public class OfficeHtmlRenderer {

	private static final int MAX_ROWS = 200;

	private static final int MAX_COLS = 50;

	private static final String CSV_EXTENSION = "csv";

	private static final String LEGACY_EXCEL_EXTENSION = "xls";

	private static final Charset GB18030 = Charset.forName("GB18030");

	private static final String EMPTY_MESSAGE = "没有可显示的内容";

	private static final String PAGE_STYLE = "body{margin:0;padding:8px;font:13px/1.5 -apple-system,'Segoe UI',sans-serif;"
			+ "color:#1f2328;background:#fff}"
			+ "h2{margin:0 0 8px;font-size:14px;font-weight:600}"
			+ "table{border-collapse:collapse;font-size:12px}"
			+ "td{border:1px solid #d0d7de;padding:4px 8px;text-align:left;vertical-align:top;max-width:320px;"
			+ "overflow-wrap:anywhere;white-space:pre-wrap}"
			+ "tbody tr:first-child td{background:#f6f8fa;font-weight:600}"
			+ ".note{margin:8px 0 0;color:#57606a;font-size:12px}";

	/** 渲染入口：csv 按文本分列，xlsx/xls 按扩展名选 poi 的工作簿实现，只渲染第一个工作表 */
	public String render(String extension, InputStream stream) throws IOException {
		if (CSV_EXTENSION.equals(extension)) {
			return renderCsv(stream.readAllBytes());
		}
		try (Workbook workbook = openWorkbook(extension, stream)) {
			return renderWorkbook(workbook);
		}
		catch (EncryptedDocumentException e) {
			return message("该文件已加密，无法在线预览，请下载后查看");
		}
	}

	/** 旧格式 .xls 走 HSSFWorkbook，.xlsx 走 XSSFWorkbook；按扩展名分支，不做内容嗅探 */
	private Workbook openWorkbook(String extension, InputStream stream) throws IOException {
		if (LEGACY_EXCEL_EXTENSION.equals(extension)) {
			return new HSSFWorkbook(stream);
		}
		return new XSSFWorkbook(stream);
	}

	/** 生成一段中文提示页：文件过大、解析失败、空表等不该中断预览的场景都用它 */
	public String message(String text) {
		return document("预览提示", "<p class=\"note\">" + escape(text) + "</p>");
	}

	private String renderWorkbook(Workbook workbook) {
		if (workbook.getNumberOfSheets() < 1) {
			return message(EMPTY_MESSAGE);
		}
		Sheet sheet = workbook.getSheetAt(0);
		int lastRow = sheet.getLastRowNum();
		if (lastRow < 0) {
			return message(EMPTY_MESSAGE);
		}
		DataFormatter formatter = new DataFormatter();
		List<List<String>> rows = new ArrayList<>();
		int columnCount = 0;
		boolean columnsTruncated = false;
		int lastFilledRow = -1;
		int rowCount = Math.min(lastRow + 1, MAX_ROWS);
		for (int rowIndex = 0; rowIndex < rowCount; rowIndex++) {
			Row row = sheet.getRow(rowIndex);
			int cellCount = row == null ? 0 : row.getLastCellNum();
			if (cellCount > MAX_COLS) {
				columnsTruncated = true;
				cellCount = MAX_COLS;
			}
			List<String> cells = new ArrayList<>(Math.max(cellCount, 0));
			for (int cellIndex = 0; cellIndex < cellCount; cellIndex++) {
				cells.add(cellText(row.getCell(cellIndex), formatter));
			}
			if (cells.stream().anyMatch(StringUtils::isNotEmpty)) {
				lastFilledRow = rowIndex;
			}
			columnCount = Math.max(columnCount, cells.size());
			rows.add(cells);
		}
		if (lastFilledRow < 0) {
			return message(EMPTY_MESSAGE);
		}
		rows = rows.subList(0, lastFilledRow + 1);
		List<String> notes = new ArrayList<>();
		if (lastRow + 1 > MAX_ROWS) {
			notes.add("共 " + (lastRow + 1) + " 行，只显示前 " + MAX_ROWS + " 行");
		}
		if (columnsTruncated) {
			notes.add("只显示前 " + MAX_COLS + " 列");
		}
		if (workbook.getNumberOfSheets() > 1) {
			notes.add("共 " + workbook.getNumberOfSheets() + " 个工作表，只显示第一个");
		}
		StringBuilder body = new StringBuilder();
		body.append("<h2>").append(escape(sheet.getSheetName())).append("</h2>");
		body.append(table(rows, columnCount));
		appendNote(body, notes);
		return document("表格预览", body.toString());
	}

	private String renderCsv(byte[] bytes) {
		List<List<String>> parsedRows = parseCsv(decode(bytes), MAX_ROWS + 1);
		boolean rowsTruncated = parsedRows.size() > MAX_ROWS;
		List<List<String>> rows = new ArrayList<>();
		boolean columnsTruncated = false;
		int columnCount = 0;
		for (int index = 0; index < Math.min(parsedRows.size(), MAX_ROWS); index++) {
			List<String> values = parsedRows.get(index);
			if (values.size() > MAX_COLS) {
				columnsTruncated = true;
			}
			List<String> cells = new ArrayList<>();
			for (int cellIndex = 0; cellIndex < Math.min(values.size(), MAX_COLS); cellIndex++) {
				cells.add(values.get(cellIndex).trim());
			}
			columnCount = Math.max(columnCount, cells.size());
			rows.add(cells);
		}
		if (rows.isEmpty()) {
			return message(EMPTY_MESSAGE);
		}
		List<String> notes = new ArrayList<>();
		if (rowsTruncated) {
			notes.add("只显示前 " + MAX_ROWS + " 行");
		}
		if (columnsTruncated) {
			notes.add("只显示前 " + MAX_COLS + " 列");
		}
		StringBuilder body = new StringBuilder();
		body.append(table(rows, columnCount));
		appendNote(body, notes);
		return document("表格预览", body.toString());
	}

	/** RFC 4180 兼容 CSV 解析：正确处理双引号包裹的逗号、转义双引号（""）及引号内换行 */
	private List<List<String>> parseCsv(String content, int maxRows) {
		List<List<String>> rows = new ArrayList<>();
		if (content == null || content.isEmpty() || maxRows <= 0) {
			return rows;
		}
		List<String> currentRow = new ArrayList<>();
		StringBuilder field = new StringBuilder();
		boolean inQuotes = false;
		boolean fieldStarted = false;
		int len = content.length();
		for (int i = 0; i < len && rows.size() < maxRows; i++) {
			char ch = content.charAt(i);
			if (inQuotes) {
				if (ch == '"') {
					if (i + 1 < len && content.charAt(i + 1) == '"') {
						field.append('"');
						i++;
					}
					else {
						inQuotes = false;
					}
				}
				else {
					field.append(ch);
				}
			}
			else {
				if (ch == '"' && !fieldStarted) {
					inQuotes = true;
					fieldStarted = true;
				}
				else if (ch == ',') {
					currentRow.add(field.toString());
					field.setLength(0);
					fieldStarted = false;
				}
				else if (ch == '\r' || ch == '\n') {
					if (ch == '\r' && i + 1 < len && content.charAt(i + 1) == '\n') {
						i++;
					}
					currentRow.add(field.toString());
					field.setLength(0);
					fieldStarted = false;
					rows.add(currentRow);
					currentRow = new ArrayList<>();
				}
				else {
					field.append(ch);
					fieldStarted = true;
				}
			}
		}
		if (rows.size() < maxRows && (fieldStarted || !currentRow.isEmpty())) {
			currentRow.add(field.toString());
			rows.add(currentRow);
		}
		return rows;
	}

	/** 公式单元格优先取缓存的计算结果，缓存为空时退回公式原文，保证单元格不会只剩空白 */
	private String cellText(Cell cell, DataFormatter formatter) {
		if (cell == null) {
			return "";
		}
		String text = formatter.formatCellValue(cell);
		if (StringUtils.isBlank(text) && cell.getCellType() == CellType.FORMULA) {
			text = cell.getCellFormula();
		}
		return normalize(text);
	}

	private String normalize(String value) {
		if (value == null) {
			return "";
		}
		return value.replace("\r", " ").replace("\n", " ").trim();
	}

	private String table(List<List<String>> rows, int columnCount) {
		StringBuilder html = new StringBuilder("<table><tbody>");
		for (List<String> cells : rows) {
			html.append("<tr>");
			for (int index = 0; index < columnCount; index++) {
				String value = index < cells.size() ? cells.get(index) : "";
				html.append("<td>").append(escape(value)).append("</td>");
			}
			html.append("</tr>");
		}
		return html.append("</tbody></table>").toString();
	}

	private void appendNote(StringBuilder body, List<String> notes) {
		if (notes.isEmpty()) {
			return;
		}
		body.append("<p class=\"note\">").append(escape(String.join("；", notes))).append("</p>");
	}

	private String document(String title, String body) {
		return "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>" + escape(title) + "</title><style>"
				+ PAGE_STYLE + "</style></head><body>" + body + "</body></html>";
	}

	private String escape(String value) {
		if (StringUtils.isEmpty(value)) {
			return "";
		}
		StringBuilder result = new StringBuilder(value.length() + 16);
		for (int index = 0; index < value.length(); index++) {
			char ch = value.charAt(index);
			switch (ch) {
				case '&' -> result.append("&amp;");
				case '<' -> result.append("&lt;");
				case '>' -> result.append("&gt;");
				case '"' -> result.append("&quot;");
				case '\'' -> result.append("&#39;");
				default -> result.append(ch);
			}
		}
		return result.toString();
	}

	/** csv 按 BOM / 严格 UTF-8 / GB18030 的顺序解码，与导入解析的判定口径一致 */
	private String decode(byte[] bytes) {
		if (bytes.length >= 3 && (bytes[0] & 0xFF) == 0xEF && (bytes[1] & 0xFF) == 0xBB && (bytes[2] & 0xFF) == 0xBF) {
			return new String(bytes, 3, bytes.length - 3, StandardCharsets.UTF_8);
		}
		String utf8 = decodeStrict(bytes, StandardCharsets.UTF_8);
		return utf8 != null ? utf8 : new String(bytes, GB18030);
	}

	private String decodeStrict(byte[] bytes, Charset charset) {
		try {
			return charset.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
					.onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
		}
		catch (CharacterCodingException e) {
			return null;
		}
	}

}
