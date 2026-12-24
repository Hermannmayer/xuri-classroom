package cn.surveyking.server.core.uitls;

import cn.surveyking.server.domain.dto.SurveySchema;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 验证 RichTextSanitizer 剥离 XSS 危险内容并保留合法排版/公式与安全图片链接。 */
class RichTextSanitizerTest {

	@Test
	void stripsScriptsEventHandlersJavascriptLinksAndIframes() {
		String dirty = "<p onclick=\"alert(1)\">你好<script>alert(1)</script></p>"
				+ "<a href=\"javascript:alert(2)\">坏链</a>"
				+ "<img src=\"/api/public/preview/abc_123\" onerror=\"alert(3)\" alt=\"图\" />"
				+ "<img src=\"https://evil.example/track.png\" alt=\"外链\" />"
				+ "<iframe src=\"https://evil.example\"></iframe>";
		String clean = RichTextSanitizer.clean(dirty);

		assertFalse(clean.contains("<script"), clean);
		assertFalse(clean.contains("onclick"), clean);
		assertFalse(clean.contains("onerror"), clean);
		assertFalse(clean.contains("javascript:"), clean);
		assertFalse(clean.contains("<iframe"), clean);
		assertFalse(clean.contains("evil.example"), clean);
		assertTrue(clean.contains("你好"), clean);
		assertTrue(clean.contains("/api/public/preview/abc_123"), clean);
	}

	@Test
	void preservesSafeFormattingFormulaAndExternalNofollowLinks() {
		String html = "<p><strong>粗体</strong> <span data-formula=\"x^2\" class=\"formula\">x</span> "
				+ "<a href=\"https://example.com\">参考</a></p>";
		String clean = RichTextSanitizer.clean(html);

		assertTrue(clean.contains("<strong>粗体</strong>"), clean);
		assertTrue(clean.contains("data-formula=\"x^2\""), clean);
		assertTrue(clean.contains("class=\"formula\""), clean);
		assertTrue(clean.contains("href=\"https://example.com\""), clean);
		assertTrue(clean.contains("rel=\"nofollow\""), clean);
		assertNull(RichTextSanitizer.clean(null));
		assertEquals("", RichTextSanitizer.clean(""));
	}

	@Test
	void sanitizeSchemaRecursivelyCleansRichTitleContentDescriptionAndMatchingDataSource() {
		SurveySchema opt = new SurveySchema();
		opt.setId("o1");
		opt.setTitle("<b>A</b><script>bad()</script>");
		SurveySchema.Attribute optAttr = new SurveySchema.Attribute();
		optAttr.setRichTitle(true);
		opt.setAttribute(optAttr);

		SurveySchema.DataSource ds = new SurveySchema.DataSource();
		ds.setValue("o1");
		ds.setLabel("<b>A</b><img src=x onerror=alert(1)>");

		SurveySchema q = new SurveySchema();
		q.setId("q1");
		q.setTitle("普通标题<script>preserve()</script>");
		q.setDescription("<p>说明<script>x()</script></p>");
		SurveySchema.Attribute qAttr = new SurveySchema.Attribute();
		qAttr.setRichTitle(false);
		qAttr.setContent("<div>内容<iframe src=\"x\"></iframe></div>");
		q.setAttribute(qAttr);
		q.setChildren(List.of(opt));
		q.setDataSource(List.of(ds));

		RichTextSanitizer.sanitizeSchema(q);

		assertFalse(opt.getTitle().contains("<script"));
		assertTrue(opt.getTitle().contains("<b>A</b>"));
		assertFalse(ds.getLabel().contains("onerror"));
		assertFalse(q.getDescription().contains("<script"));
		assertFalse(q.getAttribute().getContent().contains("<iframe"));
		assertTrue(q.getTitle().contains("普通标题"), "非富文本标题不应被清空");
	}

}
