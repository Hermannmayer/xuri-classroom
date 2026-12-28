// AnswerPdfOverlayExporter 单元测试：校验底图解析、多手写签名题、合并防重字与按人拆分 ZIP 命名安全。
package cn.surveyking.server.core.export;

import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.SurveySchema;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.encryption.AccessPermission;
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.*;

class AnswerPdfOverlayExporterTest {

	@Test
	void inspectsPlainPdfAndRejectsEncryptedPdf() throws IOException {
		byte[] plain = createBlankPdf(2);
		AnswerPdfOverlayExporter.TemplateInspectResult res = AnswerPdfOverlayExporter.inspectTemplate(plain);
		assertEquals(2, res.pageCount());
		assertEquals(2, res.widths().size());

		byte[] png = AnswerPdfOverlayExporter.renderPagePreviewPng(plain, 0);
		assertTrue(png.length > 100);
		assertNotNull(ImageIO.read(new ByteArrayInputStream(png)));

		byte[] encrypted = createEncryptedPdf();
		assertThrows(IllegalArgumentException.class, () -> AnswerPdfOverlayExporter.inspectTemplate(encrypted));
	}

	@Test
	void exportsMergedPdfAndDeduplicatedZipWithMultipleSignatures() throws IOException {
		byte[] templatePdf = createBlankPdf(1);
		byte[] sigPng = createTinyPng();

		ProjectView project = new ProjectView();
		project.setName("安全承诺书");
		SurveySchema root = new SurveySchema();
		root.setType(SurveySchema.QuestionType.Survey);
		SurveySchema qName = question("q_name", "姓名", SurveySchema.QuestionType.FillBlank);
		SurveySchema qSig1 = question("q_sig1", "承诺人手写姓名", SurveySchema.QuestionType.Signature);
		SurveySchema qSig2 = question("q_sig2", "承诺人手写住址", SurveySchema.QuestionType.Signature);
		SurveySchema qSig3 = question("q_sig3", "承诺人手写电话", SurveySchema.QuestionType.Signature);
		root.setChildren(List.of(qName, qSig1, qSig2, qSig3));
		project.setSurvey(root);

		ProjectSetting.PdfOverlayTemplate tpl = new ProjectSetting.PdfOverlayTemplate();
		tpl.setFileNamePattern("{{姓名}}-承诺书");
		tpl.setFields(List.of(
				field("QUESTION", "q_name", 0.2, 0.70, 0.3, 0.04),
				field("QUESTION", "q_sig1", 0.2, 0.75, 0.25, 0.05),
				field("QUESTION", "q_sig2", 0.2, 0.81, 0.45, 0.05),
				field("QUESTION", "q_sig3", 0.2, 0.87, 0.30, 0.05),
				field("SYSTEM", "submitYear", 0.65, 0.92, 0.08, 0.03),
				field("SYSTEM", "submitMonth", 0.75, 0.92, 0.05, 0.03),
				field("SYSTEM", "submitDay", 0.82, 0.92, 0.05, 0.03)));

		AnswerView a1 = mockAnswer("张/三", "f1", "f2", "f3");
		AnswerView a2 = mockAnswer("张/三", "f1", "missing_file", "f3");

		byte[] merged = AnswerPdfOverlayExporter.exportMergedPdf(
				templatePdf, tpl, project, List.of(a1, a2), id -> "missing_file".equals(id) ? null : sigPng);
		try (PDDocument mergedDoc = Loader.loadPDF(merged)) {
			assertEquals(2, mergedDoc.getNumberOfPages());
		}

		ByteArrayOutputStream zipBytes = new ByteArrayOutputStream();
		AnswerPdfOverlayExporter.exportZip(
				templatePdf, tpl, project, List.of(a1, a2), id -> sigPng, zipBytes);
		List<String> entries = new ArrayList<>();
		try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(zipBytes.toByteArray()))) {
			ZipEntry entry;
			while ((entry = zis.getNextEntry()) != null) {
				entries.add(entry.getName());
			}
		}
		assertEquals(2, entries.size());
		assertEquals("张_三-承诺书.pdf", entries.get(0));
		assertEquals("张_三-承诺书_1.pdf", entries.get(1));
	}

	private static SurveySchema question(String id, String title, SurveySchema.QuestionType type) {
		SurveySchema q = new SurveySchema();
		q.setId(id);
		q.setTitle(title);
		q.setType(type);
		return q;
	}

	private static ProjectSetting.OverlayField field(String srcType, String srcKey, double x, double y, double w, double h) {
		ProjectSetting.OverlayField f = new ProjectSetting.OverlayField();
		f.setSourceType(srcType);
		f.setSourceKey(srcKey);
		f.setPageIndex(0);
		f.setXPct(x);
		f.setYPct(y);
		f.setWPct(w);
		f.setHPct(h);
		f.setFontSize(11f);
		f.setAlign("left");
		return f;
	}

	private static AnswerView mockAnswer(String name, String f1, String f2, String f3) {
		AnswerView a = new AnswerView();
		a.setCreateAt(new Date());
		a.setCreateByName(name);
		LinkedHashMap<String, Object> ans = new LinkedHashMap<>();
		ans.put("q_name", Map.of("q_name", name));
		ans.put("q_sig1", Map.of("q_sig1", List.of(f1)));
		ans.put("q_sig2", Map.of("q_sig2", List.of(f2)));
		ans.put("q_sig3", Map.of("q_sig3", List.of(f3)));
		a.setAnswer(ans);
		return a;
	}

	private static byte[] createBlankPdf(int pages) throws IOException {
		try (PDDocument doc = new PDDocument()) {
			for (int i = 0; i < pages; i++) {
				doc.addPage(new PDPage(PDRectangle.A4));
			}
			ByteArrayOutputStream out = new ByteArrayOutputStream();
			doc.save(out);
			return out.toByteArray();
		}
	}

	private static byte[] createEncryptedPdf() throws IOException {
		try (PDDocument doc = new PDDocument()) {
			doc.addPage(new PDPage(PDRectangle.A4));
			doc.protect(new StandardProtectionPolicy("owner", "user", new AccessPermission()));
			ByteArrayOutputStream out = new ByteArrayOutputStream();
			doc.save(out);
			return out.toByteArray();
		}
	}

	private static byte[] createTinyPng() throws IOException {
		BufferedImage img = new BufferedImage(40, 20, BufferedImage.TYPE_INT_ARGB);
		Graphics2D g = img.createGraphics();
		g.setColor(Color.BLACK);
		g.drawLine(2, 10, 38, 10);
		g.dispose();
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		ImageIO.write(img, "png", out);
		return out.toByteArray();
	}

}
