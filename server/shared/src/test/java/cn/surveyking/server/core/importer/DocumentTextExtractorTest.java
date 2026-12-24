package cn.surveyking.server.core.importer;

import cn.surveyking.server.core.exception.ErrorCodeException;
import org.apache.poi.xslf.usermodel.XMLSlideShow;
import org.apache.poi.xslf.usermodel.XSLFSlide;
import org.apache.poi.xslf.usermodel.XSLFTextBox;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 验证 DocumentTextExtractor 对 DOCX/PPTX/TXT 的内存提取与损坏输入错误处理。 */
class DocumentTextExtractorTest {

	@Test
	void extractsTextFromPlainTextDocxAndPptx() throws Exception {
		MockMultipartFile txt = new MockMultipartFile("file", "q.txt", "text/plain",
				"1. 测试题".getBytes(StandardCharsets.UTF_8));
		assertTrue(DocumentTextExtractor.extract(txt).getText().contains("测试题"));
		assertEquals("docx", DocumentTextExtractor.extensionOf("Exam.DOCX"));
		assertEquals("Exam", DocumentTextExtractor.baseNameOf("Exam.DOCX"));

		ByteArrayOutputStream docxOut = new ByteArrayOutputStream();
		try (XWPFDocument doc = new XWPFDocument()) {
			doc.createParagraph().createRun().setText("第一题：什么是 TCP？");
			doc.write(docxOut);
		}
		MockMultipartFile docx = new MockMultipartFile("file", "paper.docx",
				"application/vnd.openxmlformats-officedocument.wordprocessingml.document", docxOut.toByteArray());
		assertTrue(DocumentTextExtractor.extract(docx).getText().contains("什么是 TCP"));

		ByteArrayOutputStream pptxOut = new ByteArrayOutputStream();
		try (XMLSlideShow ppt = new XMLSlideShow()) {
			XSLFSlide slide = ppt.createSlide();
			XSLFTextBox box = slide.createTextBox();
			box.setText("幻灯片知识点：OSI 七层模型");
			ppt.write(pptxOut);
		}
		MockMultipartFile pptx = new MockMultipartFile("file", "slides.pptx",
				"application/vnd.openxmlformats-officedocument.presentationml.presentation", pptxOut.toByteArray());
		assertTrue(DocumentTextExtractor.extract(pptx).getText().contains("OSI 七层模型"));
	}

	@Test
	void rejectsEmptyAndCorruptedOfficeFilesWithErrorCodeException() {
		assertThrows(ErrorCodeException.class, () -> DocumentTextExtractor
			.extract(new MockMultipartFile("file", "empty.docx", "application/octet-stream", new byte[0])));
		assertThrows(ErrorCodeException.class, () -> DocumentTextExtractor
			.extract(new MockMultipartFile("file", "bad.docx", "application/octet-stream",
					"not-a-zip".getBytes(StandardCharsets.UTF_8))));
		assertThrows(ErrorCodeException.class, () -> DocumentTextExtractor
			.extract(new MockMultipartFile("file", "bad.pdf", "application/pdf",
					"not-a-pdf".getBytes(StandardCharsets.UTF_8))));
	}

}
