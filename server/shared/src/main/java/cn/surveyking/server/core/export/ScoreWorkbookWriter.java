// 基于 fastexcel 的流式 5-Sheet 专业成绩册与 UTF-8 BOM CSV 导出器。
package cn.surveyking.server.core.export;

import cn.surveyking.server.core.extension.spi.ExportDataMasker;
import cn.surveyking.server.core.extension.spi.ExportDecoratorSpi;
import cn.surveyking.server.core.uitls.ExcelExporter;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.domain.dto.AnswerExportCriteria;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.SurveySchema;
import org.dhatim.fastexcel.Workbook;
import org.dhatim.fastexcel.Worksheet;

import java.io.BufferedWriter;
import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 将答卷列表按可插拔 Sheet 列表写出为 Excel 成绩册或极速 CSV。 */
public final class ScoreWorkbookWriter {

	private static final String DATE_FMT = "yyyy-MM-dd HH:mm:ss";

	private ScoreWorkbookWriter() {
	}

	/** 按去重口径筛选答卷列表（ALL / BEST_SCORE / LATEST）。 */
	public static List<AnswerView> applyDedup(List<AnswerView> rows, AnswerExportCriteria.DedupMode mode) {
		if (rows == null || rows.isEmpty() || mode == null || mode == AnswerExportCriteria.DedupMode.ALL) {
			return rows == null ? List.of() : rows;
		}
		Map<String, AnswerView> picked = new LinkedHashMap<>();
		for (AnswerView row : rows) {
			String key = row.getCreateBy() != null && !row.getCreateBy().isBlank() ? row.getCreateBy()
					: "anon:" + row.getId();
			AnswerView prev = picked.get(key);
			if (prev == null) {
				picked.put(key, row);
				continue;
			}
			if (mode == AnswerExportCriteria.DedupMode.BEST_SCORE) {
				double s1 = row.getExamScore() == null ? -1 : row.getExamScore();
				double s2 = prev.getExamScore() == null ? -1 : prev.getExamScore();
				if (s1 > s2) {
					picked.put(key, row);
				}
			}
			else if (mode == AnswerExportCriteria.DedupMode.LATEST) {
				Date d1 = row.getCreateAt();
				Date d2 = prev.getCreateAt();
				if (d1 != null && (d2 == null || d1.after(d2))) {
					picked.put(key, row);
				}
			}
		}
		return new ArrayList<>(picked.values());
	}

	/** 写出包含成绩总表、分数段分布、答题明细、题目分析的多 Sheet 成绩册。 */
	public static void writeWorkbook(OutputStream out, ProjectView project, AnswerExportCriteria criteria,
			List<AnswerView> rawRows, ExportDecoratorSpi decorator, ExportDataMasker masker, String operatorId)
			throws IOException {
		AnswerExportCriteria eff = criteria == null ? new AnswerExportCriteria() : criteria;
		List<AnswerView> rows = applyDedup(rawRows, eff.getDedupMode());
		String projectId = project == null ? "" : project.getId();
		String projectName = project == null ? "成绩册" : project.getName();
		ExportDecoratorSpi.ExportContext exportCtx = new ExportDecoratorSpi.ExportContext(projectId, projectName,
				"excel", operatorId);
		ExportDataMasker.MaskContext maskCtx = new ExportDataMasker.MaskContext(projectId, "excel", operatorId);
		String creator = (decorator != null && decorator.creator(exportCtx) != null && !decorator.creator(exportCtx).isBlank())
				? decorator.creator(exportCtx)
				: "Xuri Classroom";
		try (Workbook wb = new Workbook(out, creator, "2.12")) {
			writeSummarySheet(wb, projectName, rows, decorator, exportCtx, masker, maskCtx);
			writeDistributionSheet(wb, project, rows);
			writeDetailSheet(wb, project, eff, rows, masker, maskCtx);
			writeQuestionAnalysisSheet(wb, project, rows);
			wb.finish();
		}
	}

	/** 写出带 UTF-8 BOM 的极速 CSV。 */
	public static void writeCsv(OutputStream out, ProjectView project, AnswerExportCriteria criteria,
			List<AnswerView> rawRows) throws IOException {
		AnswerExportCriteria eff = criteria == null ? new AnswerExportCriteria() : criteria;
		List<AnswerView> rows = applyDedup(rawRows, eff.getDedupMode());
		List<SurveySchema> questions = project == null || project.getSurvey() == null ? List.of()
				: SchemaHelper.flatSurveySchema(project.getSurvey());
		out.write(new byte[] { (byte) 0xEF, (byte) 0xBB, (byte) 0xBF });
		SimpleDateFormat sdf = new SimpleDateFormat(DATE_FMT);
		try (BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(out, StandardCharsets.UTF_8))) {
			List<String> header = new ArrayList<>(List.of("序号", "姓名", "作答轮次", "总分", "答题用时(秒)", "提交时间"));
			for (SurveySchema q : questions) {
				header.add(csvCell(q.getTitle() == null ? q.getId() : q.getTitle()));
			}
			writer.write(String.join(",", header));
			writer.newLine();
			int idx = 1;
			for (AnswerView row : rows) {
				List<String> cols = new ArrayList<>();
				cols.add(String.valueOf(idx++));
				cols.add(csvCell(displayName(row)));
				cols.add(String.valueOf((row.getAttemptNo() == null ? 0 : row.getAttemptNo()) + 1));
				cols.add(row.getExamScore() == null ? "" : String.valueOf(row.getExamScore()));
				cols.add(String.valueOf(durationSeconds(row)));
				cols.add(row.getCreateAt() == null ? "" : sdf.format(row.getCreateAt()));
				Map<String, Object> answerMap = row.getAnswer();
				for (SurveySchema q : questions) {
					Object val = answerMap == null ? null : answerMap.get(q.getId());
					cols.add(csvCell(SchemaHelper.formatQuestionValue(q, val, row)));
				}
				writer.write(String.join(",", cols));
				writer.newLine();
			}
		}
	}

	private static void writeSummarySheet(Workbook wb, String projectName, List<AnswerView> rows,
			ExportDecoratorSpi decorator, ExportDecoratorSpi.ExportContext exportCtx, ExportDataMasker masker,
			ExportDataMasker.MaskContext maskCtx) throws IOException {
		Worksheet ws = wb.newWorksheet("成绩总表");
		ws.freezePane(0, 4);
		double sum = 0;
		int scored = 0;
		double max = Double.NEGATIVE_INFINITY;
		double min = Double.POSITIVE_INFINITY;
		for (AnswerView row : rows) {
			if (row.getExamScore() != null) {
				double s = row.getExamScore();
				sum += s;
				scored++;
				if (s > max) max = s;
				if (s < min) min = s;
			}
		}
		double avg = scored > 0 ? sum / scored : 0;
		ws.value(0, 0, safeText("考试名称：" + projectName));
		ws.value(1, 0, safeText("实考人数：" + rows.size() + "    平均分：" + String.format("%.2f", avg)
				+ (scored > 0 ? "    最高分：" + max + "    最低分：" + min : "")));
		String[] headers = { "排名", "姓名", "身份", "作答轮次", "状态", "总分", "答题用时(秒)", "提交时间" };
		for (int c = 0; c < headers.length; c++) {
			ws.value(3, c, headers[c]);
			ws.style(3, c).bold().fillColor("EEF2F6").set();
		}
		List<AnswerView> sorted = new ArrayList<>(rows);
		sorted.sort(Comparator.comparing((AnswerView r) -> r.getExamScore() == null ? -1.0 : r.getExamScore())
			.reversed());
		SimpleDateFormat sdf = new SimpleDateFormat(DATE_FMT);
		int r = 4;
		int pos = 0;
		int lastRank = 0;
		Double lastScore = null;
		for (AnswerView row : sorted) {
			pos++;
			Double currentScore = row.getExamScore();
			int displayRank;
			if (currentScore != null && lastScore != null && Double.compare(currentScore, lastScore) == 0) {
				displayRank = lastRank;
			}
			else {
				displayRank = pos;
				lastRank = displayRank;
				lastScore = currentScore;
			}
			Object rawName = displayName(row);
			if (masker != null) {
				rawName = masker.mask("name", rawName, maskCtx);
			}
			if (currentScore != null) {
				ws.value(r, 0, displayRank);
			}
			else {
				ws.value(r, 0, "—");
			}
			ws.value(r, 1, safeText(String.valueOf(rawName)));
			ws.value(r, 2, Boolean.TRUE.equals(row.getIsAnonymous()) ? "匿名" : "实名");
			ws.value(r, 3, "第 " + ((row.getAttemptNo() == null ? 0 : row.getAttemptNo()) + 1) + " 次");
			ws.value(r, 4, Integer.valueOf(1).equals(row.getTempSave()) ? "已交卷" : "暂存");
			if (row.getExamScore() != null) {
				ws.value(r, 5, row.getExamScore());
			}
			else {
				ws.value(r, 5, "");
			}
			ws.value(r, 6, durationSeconds(row));
			ws.value(r, 7, row.getCreateAt() == null ? "" : sdf.format(row.getCreateAt()));
			r++;
		}
		if (decorator != null) {
			ExportDecoratorSpi.ExportFooterSpec footer = decorator.footer(exportCtx);
			if (footer != null && footer.visible() && footer.text() != null && !footer.text().isBlank()) {
				ws.value(r + 2, 0, safeText(footer.text()));
			}
		}
		ws.flush();
	}

	private static void writeDistributionSheet(Workbook wb, ProjectView project, List<AnswerView> rows)
			throws IOException {
		Worksheet ws = wb.newWorksheet("分数段与班级对比");
		ws.freezePane(0, 1);
		ws.value(0, 0, "分数段");
		ws.value(0, 1, "人数");
		ws.value(0, 2, "占比(%)");
		double totalScore = resolveTotalScore(project, rows);
		double b60 = totalScore * 0.6;
		double b70 = totalScore * 0.7;
		double b80 = totalScore * 0.8;
		double b90 = totalScore * 0.9;
		int[] buckets = new int[5];
		int scored = 0;
		for (AnswerView row : rows) {
			if (row.getExamScore() == null) continue;
			scored++;
			double s = row.getExamScore();
			if (s < b60) buckets[0]++;
			else if (s < b70) buckets[1]++;
			else if (s < b80) buckets[2]++;
			else if (s < b90) buckets[3]++;
			else buckets[4]++;
		}
		String[] labels = {
			"[0, " + formatBound(b60) + ")",
			"[" + formatBound(b60) + ", " + formatBound(b70) + ")",
			"[" + formatBound(b70) + ", " + formatBound(b80) + ")",
			"[" + formatBound(b80) + ", " + formatBound(b90) + ")",
			"[" + formatBound(b90) + ", " + formatBound(totalScore) + "]"
		};
		for (int i = 0; i < labels.length; i++) {
			ws.value(i + 1, 0, labels[i]);
			ws.value(i + 1, 1, buckets[i]);
			ws.value(i + 1, 2, scored > 0 ? Math.round(buckets[i] * 10000.0 / scored) / 100.0 : 0.0);
		}
		ws.flush();
	}

	private static double resolveTotalScore(ProjectView project, List<AnswerView> rows) {
		double total = 0;
		if (project != null && project.getSurvey() != null) {
			for (SurveySchema q : SchemaHelper.flatSurveySchema(project.getSurvey())) {
				if (q != null && q.getAttribute() != null && q.getAttribute().getExamScore() != null
						&& q.getAttribute().getExamScore() > 0) {
					total += q.getAttribute().getExamScore();
				}
			}
		}
		if (total > 0) {
			return total;
		}
		double maxObserved = 0;
		if (rows != null) {
			for (AnswerView row : rows) {
				if (row.getExamScore() != null && row.getExamScore() > maxObserved) {
					maxObserved = row.getExamScore();
				}
			}
		}
		return maxObserved > 0 ? maxObserved : 100.0;
	}

	private static String formatBound(double value) {
		double rounded = Math.round(value * 10.0) / 10.0;
		if (rounded == Math.rint(rounded)) {
			return String.valueOf((long) rounded);
		}
		return String.valueOf(rounded);
	}

	private static void writeDetailSheet(Workbook wb, ProjectView project, AnswerExportCriteria criteria,
			List<AnswerView> rows, ExportDataMasker masker, ExportDataMasker.MaskContext maskCtx) throws IOException {
		Worksheet ws = wb.newWorksheet("答题明细");
		ws.freezePane(0, 1);
		List<SurveySchema> questions = project == null || project.getSurvey() == null ? List.of()
				: SchemaHelper.flatSurveySchema(project.getSurvey());
		int c = 0;
		ws.value(0, c++, "序号");
		ws.value(0, c++, "姓名");
		ws.value(0, c++, "作答轮次");
		ws.value(0, c++, "总分");
		for (SurveySchema q : questions) {
			ws.value(0, c++, safeText(q.getTitle() == null ? q.getId() : q.getTitle()));
			if (criteria.getDetailMode() == AnswerExportCriteria.DetailMode.SPLIT_COLUMNS) {
				ws.value(0, c++, safeText((q.getTitle() == null ? q.getId() : q.getTitle()) + "(得分)"));
			}
		}
		int r = 1;
		for (AnswerView row : rows) {
			c = 0;
			ws.value(r, c++, r);
			Object name = displayName(row);
			if (masker != null) name = masker.mask("name", name, maskCtx);
			ws.value(r, c++, safeText(String.valueOf(name)));
			ws.value(r, c++, (row.getAttemptNo() == null ? 0 : row.getAttemptNo()) + 1);
			if (row.getExamScore() != null) ws.value(r, c++, row.getExamScore());
			else ws.value(r, c++, "");
			Map<String, Object> answerMap = row.getAnswer();
			Map<String, Double> qScoreMap = row.getExamInfo() == null ? null : row.getExamInfo().getQuestionScore();
			for (SurveySchema q : questions) {
				String qid = q.getId();
				if (answerMap == null || !answerMap.containsKey(qid)) {
					ws.value(r, c++, "—");
					if (criteria.getDetailMode() == AnswerExportCriteria.DetailMode.SPLIT_COLUMNS) {
						ws.value(r, c++, "");
					}
					continue;
				}
				Object val = answerMap.get(qid);
				String formatted = SchemaHelper.formatQuestionValue(q, val, row);
				Double qs = qScoreMap == null ? null : qScoreMap.get(qid);
				if (criteria.getDetailMode() == AnswerExportCriteria.DetailMode.ANSWER_WITH_SCORE && qs != null) {
					ws.value(r, c++, safeText(formatted + " (" + qs + "分)"));
				}
				else {
					ws.value(r, c++, safeText(formatted));
				}
				if (criteria.getDetailMode() == AnswerExportCriteria.DetailMode.SPLIT_COLUMNS) {
					if (qs != null) ws.value(r, c++, qs);
					else ws.value(r, c++, "");
				}
			}
			r++;
			if (r % 500 == 0) {
				ws.flush();
			}
		}
		ws.flush();
	}

	private static void writeQuestionAnalysisSheet(Workbook wb, ProjectView project, List<AnswerView> rows)
			throws IOException {
		Worksheet ws = wb.newWorksheet("题目分析与高频错题");
		ws.freezePane(0, 1);
		String[] headers = { "题号", "题型", "题干摘要", "作答人数", "平均分" };
		for (int c = 0; c < headers.length; c++) {
			ws.value(0, c, headers[c]);
			ws.style(0, c).bold().fillColor("EEF2F6").set();
		}
		List<SurveySchema> questions = project == null || project.getSurvey() == null ? List.of()
				: SchemaHelper.flatSurveySchema(project.getSurvey());
		int r = 1;
		for (SurveySchema q : questions) {
			String qid = q.getId();
			int answered = 0;
			double scoreSum = 0;
			int scoreCnt = 0;
			for (AnswerView row : rows) {
				if (row.getAnswer() != null && row.getAnswer().containsKey(qid)) {
					answered++;
				}
				if (row.getExamInfo() != null && row.getExamInfo().getQuestionScore() != null
						&& row.getExamInfo().getQuestionScore().containsKey(qid)) {
					Double qs = row.getExamInfo().getQuestionScore().get(qid);
					if (qs != null) {
						scoreSum += qs;
						scoreCnt++;
					}
				}
			}
			String title = q.getTitle() == null ? qid : q.getTitle();
			if (title.length() > 80) title = title.substring(0, 80);
			ws.value(r, 0, r);
			ws.value(r, 1, q.getType() == null ? "" : q.getType().name());
			ws.value(r, 2, safeText(title));
			ws.value(r, 3, answered);
			ws.value(r, 4, scoreCnt > 0 ? Math.round(scoreSum * 100.0 / scoreCnt) / 100.0 : 0.0);
			r++;
		}
		ws.flush();
	}

	private static String displayName(AnswerView row) {
		if (row.getAnswererName() != null && !row.getAnswererName().isBlank()) {
			return row.getAnswererName().trim();
		}
		if (row.getCreateByName() != null && !row.getCreateByName().isBlank()) {
			return row.getCreateByName().trim();
		}
		return Boolean.TRUE.equals(row.getIsAnonymous()) ? "匿名" : "未命名";
	}

	private static long durationSeconds(AnswerView row) {
		if (row.getMetaInfo() == null || row.getMetaInfo().getAnswerInfo() == null) {
			return 0L;
		}
		Long start = row.getMetaInfo().getAnswerInfo().getStartTime();
		Long end = row.getMetaInfo().getAnswerInfo().getEndTime();
		if (start == null || end == null || end <= start) {
			return 0L;
		}
		return Math.round((end - start) / 1000.0);
	}

	private static String safeText(String text) {
		return ExcelExporter.sanitizeFormula(text == null ? "" : text);
	}

	private static String csvCell(String raw) {
		String s = safeText(raw).replace("\"", "\"\"");
		return "\"" + s + "\"";
	}

}
