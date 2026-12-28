// PDF 底图可视化叠印套打导出引擎（基于 Apache PDFBox 3.0.8）：
// - 通过 PDFormXObject 复用底图与单次加载中文字体子集，避免大批量合并导出 OOM；
// - 统一基于 CropBox 与页面旋转角归一化坐标，支持多手写签名题（如姓名/住址/电话全手写）与长文本自动折行缩字；
// - 支持单份 PDF、多份合并打印 PDF、按人拆分 ZIP 以及一键试打预览。
package cn.surveyking.server.core.export;

import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.SurveySchema.QuestionType;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.multipdf.LayerUtility;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.graphics.form.PDFormXObject;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.util.Matrix;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import javax.imageio.ImageIO;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

public final class AnswerPdfOverlayExporter {

	private static final Logger log = LoggerFactory.getLogger(AnswerPdfOverlayExporter.class);

	public static final int MAX_TEMPLATE_PAGES = 20;

	public static final float PREVIEW_DPI = 150f;

	private static final float MIN_FONT_SIZE = 7f;

	private static final float DEFAULT_FONT_SIZE = 11f;

	private AnswerPdfOverlayExporter() {
	}

	public record TemplateInspectResult(int pageCount, List<Float> widths, List<Float> heights) {
	}

	/** 校验上传的 PDF 底图：拒绝加密/受保护文档与超页数文档，返回归一化后的页数与宽高。 */
	public static TemplateInspectResult inspectTemplate(byte[] pdfBytes) throws IOException {
		if (pdfBytes == null || pdfBytes.length < 16) {
			throw new IllegalArgumentException("上传的 PDF 文件内容为空或已损坏");
		}
		try (PDDocument doc = Loader.loadPDF(pdfBytes)) {
			if (doc.isEncrypted()) {
				throw new IllegalArgumentException("该 PDF 已加密或受权限保护，请取消密码保护后重新导出上传");
			}
			int count = doc.getNumberOfPages();
			if (count <= 0) {
				throw new IllegalArgumentException("PDF 文件不包含任何有效页面");
			}
			if (count > MAX_TEMPLATE_PAGES) {
				throw new IllegalArgumentException("PDF 底图最多支持 " + MAX_TEMPLATE_PAGES + " 页，当前为 " + count + " 页");
			}
			List<Float> widths = new ArrayList<>(count);
			List<Float> heights = new ArrayList<>(count);
			for (int i = 0; i < count; i++) {
				PDPage page = doc.getPage(i);
				PDRectangle visual = visualBox(page);
				widths.add(visual.getWidth());
				heights.add(visual.getHeight());
			}
			return new TemplateInspectResult(count, widths, heights);
		}
		catch (IllegalArgumentException ex) {
			throw ex;
		}
		catch (Exception ex) {
			throw new IllegalArgumentException("无法解析 PDF 文件，请确认由 Word/WPS 正常导出：" + ex.getMessage());
		}
	}

	/** 将 PDF 底图指定页渲染为 150 DPI 预览 PNG（前端无需 pdf.js）。 */
	public static byte[] renderPagePreviewPng(byte[] pdfBytes, int pageIndex) throws IOException {
		try (PDDocument doc = Loader.loadPDF(pdfBytes)) {
			if (doc.isEncrypted()) {
				throw new IllegalArgumentException("该 PDF 已加密，无法预览");
			}
			if (pageIndex < 0 || pageIndex >= doc.getNumberOfPages()) {
				throw new IllegalArgumentException("页码超出范围：" + pageIndex);
			}
			PDFRenderer renderer = new PDFRenderer(doc);
			BufferedImage image = renderer.renderImageWithDPI(pageIndex, PREVIEW_DPI);
			ByteArrayOutputStream out = new ByteArrayOutputStream(128 * 1024);
			ImageIO.write(image, "png", out);
			return out.toByteArray();
		}
	}

	/** 将多份答卷叠印到同一目标 PDF（复用 PDFormXObject 底图与单次中文字体子集，彻底避免大批量 OOM）。 */
	public static byte[] exportMergedPdf(
			byte[] templatePdfBytes,
			ProjectSetting.PdfOverlayTemplate template,
			ProjectView project,
			List<AnswerView> answers,
			Function<String, byte[]> fileLoader) throws IOException {
		if (templatePdfBytes == null || templatePdfBytes.length == 0) {
			throw new IllegalArgumentException("未找到 PDF 底图文件");
		}
		if (answers == null || answers.isEmpty()) {
			throw new IllegalArgumentException("当前范围没有可导出的答卷");
		}
		Map<String, SurveySchema> questionMap = collectQuestionMap(project == null ? null : project.getSurvey());
		List<ProjectSetting.OverlayField> fields = template == null || template.getFields() == null
				? Collections.emptyList()
				: template.getFields();

		try (PDDocument srcDoc = Loader.loadPDF(templatePdfBytes);
				PDDocument outDoc = new PDDocument()) {
			if (srcDoc.isEncrypted()) {
				throw new IllegalArgumentException("PDF 底图已加密，无法执行套打导出");
			}
			int tplPages = srcDoc.getNumberOfPages();
			if (tplPages <= 0) {
				throw new IllegalArgumentException("PDF 底图无有效页面");
			}

			PDType0Font font = loadChineseFont(outDoc);
			LayerUtility layerUtility = new LayerUtility(outDoc);
			PDFormXObject[] pageForms = new PDFormXObject[tplPages];
			PDRectangle[] visualBoxes = new PDRectangle[tplPages];
			int[] rotations = new int[tplPages];
			PDRectangle[] cropBoxes = new PDRectangle[tplPages];

			for (int p = 0; p < tplPages; p++) {
				PDPage srcPage = srcDoc.getPage(p);
				pageForms[p] = layerUtility.importPageAsForm(srcDoc, p);
				rotations[p] = normalizeRotation(srcPage.getRotation());
				cropBoxes[p] = srcPage.getCropBox();
				visualBoxes[p] = visualBox(srcPage);
			}

			int seq = 0;
			for (AnswerView answer : answers) {
				seq++;
				for (int p = 0; p < tplPages; p++) {
					PDRectangle vBox = visualBoxes[p];
					PDPage outPage = new PDPage(new PDRectangle(vBox.getWidth(), vBox.getHeight()));
					outDoc.addPage(outPage);
					try (PDPageContentStream cs = new PDPageContentStream(outDoc, outPage,
							PDPageContentStream.AppendMode.OVERWRITE, true, true)) {
						drawTemplateFormUpright(cs, pageForms[p], cropBoxes[p], rotations[p]);
						for (ProjectSetting.OverlayField field : fields) {
							int fPage = field.getPageIndex() == null ? 0 : field.getPageIndex();
							if (fPage != p) {
								continue;
							}
							drawOverlayField(outDoc, cs, font, vBox.getWidth(), vBox.getHeight(),
									field, answer, seq, questionMap, fileLoader);
						}
					}
				}
			}

			ByteArrayOutputStream out = new ByteArrayOutputStream(256 * 1024);
			outDoc.save(out);
			return out.toByteArray();
		}
	}

	/** 按人拆分导出为独立 PDF 并打包为 ZIP（文件名自动清洗并防重名覆盖）。 */
	public static void exportZip(
			byte[] templatePdfBytes,
			ProjectSetting.PdfOverlayTemplate template,
			ProjectView project,
			List<AnswerView> answers,
			Function<String, byte[]> fileLoader,
			OutputStream targetZipStream) throws IOException {
		Map<String, SurveySchema> questionMap = collectQuestionMap(project == null ? null : project.getSurvey());
		Set<String> usedNames = new HashSet<>();
		String pattern = template != null && hasText(template.getFileNamePattern())
				? template.getFileNamePattern().trim()
				: "{{answererName}}-" + (project != null && hasText(project.getName()) ? project.getName().trim() : "套打文档");

		try (ZipOutputStream zos = new ZipOutputStream(targetZipStream)) {
			int seq = 0;
			for (AnswerView answer : answers) {
				seq++;
				byte[] singlePdf = exportMergedPdf(templatePdfBytes, template, project, List.of(answer), fileLoader);
				String baseName = resolveEntryName(pattern, answer, seq, questionMap);
				String uniqueName = deduplicateName(baseName, usedNames) + ".pdf";
				zos.putNextEntry(new ZipEntry(uniqueName));
				zos.write(singlePdf);
				zos.closeEntry();
			}
			zos.finish();
		}
	}

	/** 一键试打预览：优先使用真实首条答卷；若尚无答卷，自动构造示例文本与手写签名预览图。 */
	public static byte[] renderSamplePreviewPdf(
			byte[] templatePdfBytes,
			ProjectSetting.PdfOverlayTemplate template,
			ProjectView project,
			AnswerView firstRealAnswer,
			Function<String, byte[]> fileLoader) throws IOException {
		if (firstRealAnswer != null) {
			return exportMergedPdf(templatePdfBytes, template, project, List.of(firstRealAnswer), fileLoader);
		}
		AnswerView mock = new AnswerView();
		mock.setCreateAt(new Date());
		mock.setCreateByName("示例用户");
		LinkedHashMap<String, Object> mockAnswers = new LinkedHashMap<>();
		Map<String, SurveySchema> qMap = collectQuestionMap(project == null ? null : project.getSurvey());
		byte[] mockSigPng = buildMockSignaturePng();
		for (Map.Entry<String, SurveySchema> entry : qMap.entrySet()) {
			SurveySchema q = entry.getValue();
			String title = SchemaHelper.trimHtmlTag(q.getTitle());
			if (q.getType() == QuestionType.Signature) {
				mockAnswers.put(entry.getKey(), Map.of(entry.getKey(), List.of("__mock_sig__")));
			}
			else if (title != null && title.contains("电话")) {
				mockAnswers.put(entry.getKey(), Map.of(entry.getKey(), "13800138000"));
			}
			else if (title != null && (title.contains("住址") || title.contains("地址"))) {
				mockAnswers.put(entry.getKey(), Map.of(entry.getKey(), "示例市示例区示例街道 88 号院 2 号楼 501 室"));
			}
			else if (title != null && title.contains("姓名")) {
				mockAnswers.put(entry.getKey(), Map.of(entry.getKey(), "张三"));
			}
			else {
				mockAnswers.put(entry.getKey(), Map.of(entry.getKey(), "示例内容"));
			}
		}
		mock.setAnswer(mockAnswers);
		Function<String, byte[]> previewLoader = id -> "__mock_sig__".equals(id) ? mockSigPng : fileLoader.apply(id);
		return exportMergedPdf(templatePdfBytes, template, project, List.of(mock), previewLoader);
	}

	private static void drawTemplateFormUpright(
			PDPageContentStream cs, PDFormXObject form, PDRectangle cropBox, int rotation) throws IOException {
		cs.saveGraphicsState();
		float cw = cropBox.getWidth();
		float ch = cropBox.getHeight();
		float llx = cropBox.getLowerLeftX();
		float lly = cropBox.getLowerLeftY();
		switch (rotation) {
			case 90 -> {
				cs.transform(new Matrix(0, -1, 1, 0, 0, cw));
				if (llx != 0 || lly != 0) {
					cs.transform(Matrix.getTranslateInstance(-llx, -lly));
				}
			}
			case 180 -> {
				cs.transform(new Matrix(-1, 0, 0, -1, cw, ch));
				if (llx != 0 || lly != 0) {
					cs.transform(Matrix.getTranslateInstance(-llx, -lly));
				}
			}
			case 270 -> {
				cs.transform(new Matrix(0, 1, -1, 0, ch, 0));
				if (llx != 0 || lly != 0) {
					cs.transform(Matrix.getTranslateInstance(-llx, -lly));
				}
			}
			default -> {
				if (llx != 0 || lly != 0) {
					cs.transform(Matrix.getTranslateInstance(-llx, -lly));
				}
			}
		}
		cs.drawForm(form);
		cs.restoreGraphicsState();
	}

	private static void drawOverlayField(
			PDDocument outDoc,
			PDPageContentStream cs,
			PDType0Font font,
			float pageW,
			float pageH,
			ProjectSetting.OverlayField field,
			AnswerView answer,
			int seq,
			Map<String, SurveySchema> questionMap,
			Function<String, byte[]> fileLoader) throws IOException {
		if (field == null || !hasText(field.getSourceKey())) {
			return;
		}
		float xPct = clamp01(field.getXPct(), 0.1f);
		float yPct = clamp01(field.getYPct(), 0.1f);
		float wPct = clamp01(field.getWPct(), 0.25f);
		float hPct = clamp01(field.getHPct(), 0.04f);

		float boxX = pageW * xPct;
		float boxW = Math.max(12f, pageW * wPct);
		float boxH = Math.max(10f, pageH * hPct);
		float boxY = pageH * (1f - yPct - hPct);

		String sourceType = hasText(field.getSourceType()) ? field.getSourceType().trim().toUpperCase() : "QUESTION";
		if ("SYSTEM".equals(sourceType)) {
			String text = resolveSystemValue(field.getSourceKey(), answer, seq);
			if (hasText(text)) {
				drawTextInBox(cs, font, text, boxX, boxY, boxW, boxH, field.getFontSize(), field.getAlign());
			}
			return;
		}

		SurveySchema question = questionMap.get(field.getSourceKey());
		if (question == null) {
			return;
		}
		Object rawVal = answer.getAnswer() == null ? null : answer.getAnswer().get(field.getSourceKey());
		if (rawVal == null) {
			return;
		}

		// 支持任意数量的手写签名题（单签名或 3 个以上全手写栏位均独立贴图）
		if (question.getType() == QuestionType.Signature) {
			String fileId = extractFirstFileId(rawVal);
			if (!hasText(fileId) || fileLoader == null) {
				return;
			}
			byte[] imgBytes = null;
			try {
				imgBytes = fileLoader.apply(fileId);
			}
			catch (Exception ex) {
				log.warn("加载套打签名图片失败（已跳过）: fileId={}, err={}", fileId, ex.getMessage());
			}
			if (imgBytes == null || imgBytes.length == 0) {
				return;
			}
			try {
				PDImageXObject pdImg = PDImageXObject.createFromByteArray(outDoc, imgBytes, fileId);
				float imgW = Math.max(1f, pdImg.getWidth());
				float imgH = Math.max(1f, pdImg.getHeight());
				float scale = Math.min(boxW / imgW, boxH / imgH);
				float drawW = imgW * scale;
				float drawH = imgH * scale;
				float drawX = boxX + (boxW - drawW) / 2f;
				float drawY = boxY + (boxH - drawH) / 2f;
				cs.drawImage(pdImg, drawX, drawY, drawW, drawH);
			}
			catch (Exception ex) {
				log.warn("绘制套打签名图片失败（已跳过）: fileId={}, err={}", fileId, ex.getMessage());
			}
			return;
		}

		String text = extractPlainAnswerText(question, rawVal);
		if (hasText(text)) {
			drawTextInBox(cs, font, text, boxX, boxY, boxW, boxH, field.getFontSize(), field.getAlign());
		}
	}

	private static void drawTextInBox(
			PDPageContentStream cs,
			PDType0Font font,
			String rawText,
			float boxX,
			float boxY,
			float boxW,
			float boxH,
			Float configuredSize,
			String align) throws IOException {
		String sanitized = sanitizeForPdfFont(font, rawText.replace("\r\n", "\n").replace('\r', '\n').trim());
		if (sanitized.isEmpty()) {
			return;
		}
		float fontSize = configuredSize != null && configuredSize >= MIN_FONT_SIZE && configuredSize <= 48f
				? configuredSize
				: DEFAULT_FONT_SIZE;
		float lineHeight = fontSize * 1.25f;
		int maxLines = Math.max(1, (int) Math.floor(boxH / lineHeight));

		List<String> lines = wrapLines(font, sanitized, fontSize, boxW);
		// 单行框或超出行数时自动微缩字号（下限 7pt），尽量避免冲出框外或被截断
		while (lines.size() > maxLines && fontSize > MIN_FONT_SIZE) {
			fontSize = Math.max(MIN_FONT_SIZE, fontSize - 0.8f);
			lineHeight = fontSize * 1.25f;
			maxLines = Math.max(1, (int) Math.floor(boxH / lineHeight));
			lines = wrapLines(font, sanitized, fontSize, boxW);
		}
		if (lines.size() > maxLines) {
			lines = new ArrayList<>(lines.subList(0, maxLines));
		}

		float totalTextH = lines.size() * lineHeight;
		float startTopY = boxY + boxH - Math.max(0f, (boxH - totalTextH) / 2f);
		cs.setNonStrokingColor(Color.BLACK);
		for (int i = 0; i < lines.size(); i++) {
			String line = lines.get(i);
			float textW = safeStringWidth(font, line, fontSize);
			float tx = boxX;
			if ("center".equalsIgnoreCase(align)) {
				tx = boxX + Math.max(0f, (boxW - textW) / 2f);
			}
			else if ("right".equalsIgnoreCase(align)) {
				tx = boxX + Math.max(0f, boxW - textW);
			}
			float baselineY = startTopY - fontSize * 0.88f - i * lineHeight;
			cs.beginText();
			cs.setFont(font, fontSize);
			cs.newLineAtOffset(tx, baselineY);
			cs.showText(line);
			cs.endText();
		}
	}

	private static List<String> wrapLines(PDType0Font font, String text, float fontSize, float maxW) {
		List<String> result = new ArrayList<>();
		for (String para : text.split("\n", -1)) {
			if (para.isEmpty()) {
				result.add("");
				continue;
			}
			StringBuilder current = new StringBuilder();
			for (int i = 0; i < para.length(); i++) {
				char ch = para.charAt(i);
				String next = current.toString() + ch;
				if (current.length() > 0 && safeStringWidth(font, next, fontSize) > maxW) {
					result.add(current.toString());
					current = new StringBuilder();
					current.append(ch);
				}
				else {
					current.append(ch);
				}
			}
			if (current.length() > 0) {
				result.add(current.toString());
			}
		}
		return result;
	}

	private static float safeStringWidth(PDType0Font font, String text, float fontSize) {
		try {
			return font.getStringWidth(text) / 1000f * fontSize;
		}
		catch (Exception ex) {
			return text.length() * fontSize * 0.6f;
		}
	}

	private static String sanitizeForPdfFont(PDType0Font font, String text) {
		StringBuilder sb = new StringBuilder(text.length());
		for (int i = 0; i < text.length(); i++) {
			char ch = text.charAt(i);
			if (ch == '\n' || ch == ' ') {
				sb.append(ch);
				continue;
			}
			if (Character.isISOControl(ch)) {
				continue;
			}
			try {
				font.encode(String.valueOf(ch));
				sb.append(ch);
			}
			catch (Exception ignored) {
				// 跳过字体无法编码的生僻 Emoji，防止单字符导致整页失败
			}
		}
		return sb.toString();
	}

	private static String resolveSystemValue(String key, AnswerView answer, int seq) {
		Date dt = answer.getCreateAt() != null ? answer.getCreateAt() : new Date();
		return switch (key.trim()) {
			case "submitDate" -> new SimpleDateFormat("yyyy-MM-dd").format(dt);
			case "submitDateCn" -> new SimpleDateFormat("yyyy年MM月dd日").format(dt);
			case "submitYear" -> new SimpleDateFormat("yyyy").format(dt);
			case "submitMonth" -> new SimpleDateFormat("MM").format(dt);
			case "submitDay" -> new SimpleDateFormat("dd").format(dt);
			case "answererName" -> hasText(answer.getCreateByName()) ? answer.getCreateByName().trim() : "";
			case "seq" -> String.valueOf(seq);
			default -> "";
		};
	}

	private static String extractFirstFileId(Object rawVal) {
		if (rawVal instanceof String s && hasText(s)) {
			return s.trim();
		}
		if (rawVal instanceof Collection<?> col) {
			for (Object item : col) {
				String found = extractFirstFileId(item);
				if (hasText(found)) {
					return found;
				}
			}
		}
		if (rawVal instanceof Map<?, ?> map) {
			for (Object v : map.values()) {
				String found = extractFirstFileId(v);
				if (hasText(found)) {
					return found;
				}
			}
		}
		return null;
	}

	private static String extractPlainAnswerText(SurveySchema question, Object rawVal) {
		if (rawVal == null) {
			return "";
		}
		if (rawVal instanceof String s) {
			return s.trim();
		}
		if (rawVal instanceof Number || rawVal instanceof Boolean) {
			return String.valueOf(rawVal);
		}
		if (rawVal instanceof Collection<?> col) {
			List<String> parts = new ArrayList<>();
			for (Object item : col) {
				String t = extractPlainAnswerText(question, item);
				if (hasText(t)) {
					parts.add(t);
				}
			}
			return String.join("、", parts);
		}
		if (rawVal instanceof Map<?, ?> map) {
			Map<String, String> optionTitleMap = buildOptionTitleMap(question);
			List<String> parts = new ArrayList<>();
			for (Map.Entry<?, ?> entry : map.entrySet()) {
				String optKey = String.valueOf(entry.getKey());
				Object val = entry.getValue();
				if (val == null || Boolean.FALSE.equals(val)) {
					continue;
				}
				if (Boolean.TRUE.equals(val)) {
					String label = optionTitleMap.getOrDefault(optKey, optKey);
					if (hasText(label)) {
						parts.add(label);
					}
				}
				else if (val instanceof String s && hasText(s)) {
					parts.add(s.trim());
				}
				else if (val instanceof Number n) {
					parts.add(String.valueOf(n));
				}
				else {
					String nested = extractPlainAnswerText(question, val);
					if (hasText(nested)) {
						parts.add(nested);
					}
				}
			}
			return String.join(" ", parts);
		}
		return String.valueOf(rawVal);
	}

	private static Map<String, String> buildOptionTitleMap(SurveySchema question) {
		Map<String, String> map = new LinkedHashMap<>();
		if (question == null || question.getChildren() == null) {
			return map;
		}
		for (SurveySchema child : question.getChildren()) {
			if (child != null && hasText(child.getId())) {
				String label = SchemaHelper.trimHtmlTag(child.getTitle());
				if (hasText(label)) {
					map.put(child.getId(), label);
				}
			}
		}
		return map;
	}

	private static Map<String, SurveySchema> collectQuestionMap(SurveySchema root) {
		Map<String, SurveySchema> map = new LinkedHashMap<>();
		collectRecursive(root, map);
		return map;
	}

	private static void collectRecursive(SurveySchema node, Map<String, SurveySchema> out) {
		if (node == null) {
			return;
		}
		if (hasText(node.getId()) && node.getType() != null && QuestionType.dataType().contains(node.getType())) {
			out.put(node.getId(), node);
		}
		if (node.getChildren() != null) {
			for (SurveySchema child : node.getChildren()) {
				collectRecursive(child, out);
			}
		}
	}

	private static String resolveEntryName(
			String pattern, AnswerView answer, int seq, Map<String, SurveySchema> questionMap) {
		String name = pattern;
		name = name.replace("{{answererName}}", hasText(answer.getCreateByName()) ? answer.getCreateByName().trim() : "答卷" + seq);
		name = name.replace("{{seq}}", String.valueOf(seq));
		for (Map.Entry<String, SurveySchema> entry : questionMap.entrySet()) {
			String qTitle = SchemaHelper.trimHtmlTag(entry.getValue().getTitle());
			if (hasText(qTitle) && name.contains("{{" + qTitle + "}}")) {
				Object rawVal = answer.getAnswer() == null ? null : answer.getAnswer().get(entry.getKey());
				String val = entry.getValue().getType() == QuestionType.Signature
						? ""
						: extractPlainAnswerText(entry.getValue(), rawVal);
				name = name.replace("{{" + qTitle + "}}", hasText(val) ? val : "答卷" + seq);
			}
		}
		String cleaned = name.replaceAll("[\\\\/:*?\"<>|\\r\\n]+", "_").trim();
		if (cleaned.isEmpty()) {
			cleaned = "套打文档_" + seq;
		}
		return cleaned.length() > 80 ? cleaned.substring(0, 80) : cleaned;
	}

	private static String deduplicateName(String base, Set<String> used) {
		if (used.add(base)) {
			return base;
		}
		for (int i = 1; i < 10000; i++) {
			String candidate = base + "_" + i;
			if (used.add(candidate)) {
				return candidate;
			}
		}
		return base + "_" + System.nanoTime();
	}

	private static PDType0Font loadChineseFont(PDDocument doc) throws IOException {
		byte[] bytes = AnswerPdfExporter.fontBytes();
		if (bytes == null || bytes.length == 0) {
			throw new IllegalStateException("系统缺少内置中文字体资源，无法执行 PDF 套打");
		}
		return PDType0Font.load(doc, new ByteArrayInputStream(bytes), true);
	}

	private static PDRectangle visualBox(PDPage page) {
		PDRectangle crop = page.getCropBox();
		int rot = normalizeRotation(page.getRotation());
		if (rot == 90 || rot == 270) {
			return new PDRectangle(crop.getHeight(), crop.getWidth());
		}
		return new PDRectangle(crop.getWidth(), crop.getHeight());
	}

	private static int normalizeRotation(int rotation) {
		int r = rotation % 360;
		return r < 0 ? r + 360 : r;
	}

	private static float clamp01(Double v, float fallback) {
		if (v == null || v.isNaN() || v.isInfinite()) {
			return fallback;
		}
		return (float) Math.max(0.0, Math.min(1.0, v));
	}

	private static boolean hasText(String s) {
		return s != null && !s.trim().isEmpty();
	}

	private static byte[] buildMockSignaturePng() throws IOException {
		BufferedImage img = new BufferedImage(260, 90, BufferedImage.TYPE_INT_ARGB);
		Graphics2D g = img.createGraphics();
		g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
		g.setColor(new Color(20, 35, 70));
		g.setStroke(new BasicStroke(3.2f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
		g.drawPolyline(
				new int[] { 22, 48, 66, 95, 118, 152, 188, 226 },
				new int[] { 62, 28, 56, 22, 60, 34, 52, 42 },
				8);
		g.dispose();
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		ImageIO.write(img, "png", out);
		return out.toByteArray();
	}

}
