package cn.surveyking.server.core.importer;

import cn.surveyking.server.domain.dto.SurveySchema;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 验证 TextQuestionParser 对常见题型标记、答案与异常文本的解析容错能力。 */
class TextQuestionParserTest {

	@Test
	void parsesRadioCheckboxJudgeFillBlankAndEssay() {
		String text = """
				【单选】1. Java 属于哪种类型？（5分）
				A. 面向对象
				B. 纯函数式
				答案：A

				【多选】2. 以下属于 HTTP 方法的是？（4分）
				A. GET
				B. POST
				C. PING
				答案：AB

				【判断】3. 地球绕太阳转。（2分）
				答案：对

				【填空】4. 中国的首都是___。（3分）
				答案：北京

				【简答】5. 简述面向对象三大特性。（10分）
				""";
		ImportPreview preview = new TextQuestionParser(text, false).parse();
		List<SurveySchema> questions = preview.getFlat();

		assertEquals(5, questions.size());
		assertEquals(SurveySchema.QuestionType.Radio, questions.get(0).getType());
		assertEquals(5.0, questions.get(0).getAttribute().getExamScore());
		assertEquals(SurveySchema.QuestionType.Checkbox, questions.get(1).getType());
		assertEquals(SurveySchema.QuestionType.Judge, questions.get(2).getType());
		assertTrue(questions.get(3).getType() == SurveySchema.QuestionType.FillBlank
				|| questions.get(3).getType() == SurveySchema.QuestionType.MultipleBlank);
		assertEquals(SurveySchema.QuestionType.Textarea, questions.get(4).getType());
	}

	@Test
	void handlesBlankAndUnstructuredTextGracefully() {
		ImportPreview empty = new TextQuestionParser("   \n\n  ", false).parse();
		assertTrue(empty.getFlat().isEmpty());
		assertFalse(TextQuestionParser.looksLikeTitle("A. 选项一"));
	}

}
