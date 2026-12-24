package cn.surveyking.server.ai.core;

import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.domain.dto.SurveySchema;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 验证 AiContentGuard 对对话回复与出卷结果的合规校验及防幻觉拦截。 */
class AiContentGuardTest {

	@Test
	void checkChatReplyUnwrapsFenceRejectsPromptLeakAndTruncatesLongOutput() {
		assertEquals("你好", AiContentGuard.checkChatReply("```markdown\n你好\n```"));
		assertThrows(ErrorCodeException.class, () -> AiContentGuard.checkChatReply("  "));
		assertThrows(ErrorCodeException.class, () -> AiContentGuard.checkChatReply("```\n\n```"));
		assertThrows(ErrorCodeException.class,
				() -> AiContentGuard.checkChatReply("泄露 " + AiPageContext.BEGIN + " secret"));

		String longReply = AiContentGuard.checkChatReply("字".repeat(7000));
		assertTrue(longReply.contains("截断"));
		assertFalse(longReply.length() > 6100);
	}

	@Test
	void checkAcceptedValidatesStructureDuplicatesAndDataSourceConsistency() {
		SurveySchema valid = validRadio("q1", "单选", 5.0);
		AiContentGuard.checkAccepted(List.of(valid));

		assertThrows(ErrorCodeException.class, () -> AiContentGuard.checkAccepted(List.of()));
		assertThrows(ErrorCodeException.class,
				() -> AiContentGuard.checkAccepted(List.of(validRadio("q1", "题1", 5.0), validRadio("q1", "题2", 5.0))));

		SurveySchema mismatched = validRadio("q2", "题", 5.0);
		mismatched.setDataSource(List.of(dataSource("ghost", "幽灵")));
		assertThrows(ErrorCodeException.class, () -> AiContentGuard.checkAccepted(List.of(mismatched)));

		SurveySchema noCorrect = validRadio("q3", "无答案", 5.0);
		noCorrect.getChildren().forEach(o -> o.getAttribute().setExamCorrectAnswer(null));
		assertThrows(ErrorCodeException.class, () -> AiContentGuard.checkAccepted(List.of(noCorrect)));
	}

	private static SurveySchema validRadio(String id, String title, Double score) {
		SurveySchema o1 = SurveySchema.builder()
			.id(id + "_a")
			.title("A")
			.type(SurveySchema.QuestionType.Option)
			.attribute(SurveySchema.Attribute.builder().examCorrectAnswer("ok").build())
			.build();
		SurveySchema o2 = SurveySchema.builder()
			.id(id + "_b")
			.title("B")
			.type(SurveySchema.QuestionType.Option)
			.attribute(new SurveySchema.Attribute())
			.build();
		return SurveySchema.builder()
			.id(id)
			.title(title)
			.type(SurveySchema.QuestionType.Radio)
			.attribute(SurveySchema.Attribute.builder()
				.examScore(score)
				.examAnswerMode(SurveySchema.ExamScoreMode.onlyOne)
				.build())
			.children(List.of(o1, o2))
			.dataSource(List.of(dataSource(id + "_a", "A"), dataSource(id + "_b", "B")))
			.build();
	}

	private static SurveySchema.DataSource dataSource(String value, String label) {
		SurveySchema.DataSource ds = new SurveySchema.DataSource();
		ds.setValue(value);
		ds.setLabel(label);
		return ds;
	}

}
