package cn.surveyking.server.core.uitls;

import cn.surveyking.server.domain.dto.SurveySchema;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 验证客观题自动判分、多模式给分、人工题识别与批改覆盖分计算不变量。 */
class AnswerScoreEvaluatorTest {

	@Test
	void radioDefaultOnlyOneScoresFullOrZero() {
		SurveySchema q = question("q1", SurveySchema.QuestionType.Radio, 5.0, null, null,
				option("o1", "correct"), option("o2", null));
		SurveySchema root = root(q);

		assertEquals(5.0, new AnswerScoreEvaluator(root, answer("q1", Map.of("o1", true))).eval());
		assertEquals(0.0, new AnswerScoreEvaluator(root, answer("q1", Map.of("o2", true))).eval());
		assertEquals(0.0, new AnswerScoreEvaluator(root, answer("q1", Map.of("o1", true, "o2", true))).eval());
		assertEquals(0.0, new AnswerScoreEvaluator(root, answer("q1", Map.of())).eval());
	}

	@Test
	void checkboxSelectAllRequiresExactMatch() {
		SurveySchema q = question("q1", SurveySchema.QuestionType.Checkbox, 6.0, SurveySchema.ExamScoreMode.selectAll,
				null, option("a", "ok"), option("b", "ok"), option("c", null));
		SurveySchema root = root(q);

		assertEquals(6.0, new AnswerScoreEvaluator(root, answer("q1", Map.of("a", true, "b", true))).eval());
		assertEquals(0.0, new AnswerScoreEvaluator(root, answer("q1", Map.of("a", true))).eval());
		assertEquals(0.0,
				new AnswerScoreEvaluator(root, answer("q1", Map.of("a", true, "b", true, "c", true))).eval());
	}

	@Test
	void checkboxSelectCorrectGivesPartialScoreAndZerosOnWrongOption() {
		SurveySchema q = question("q1", SurveySchema.QuestionType.Checkbox, 6.0,
				SurveySchema.ExamScoreMode.selectCorrect, null, option("a", "ok"), option("b", "ok"),
				option("c", "ok"), option("d", null));
		SurveySchema root = root(q);

		assertEquals(2.0, new AnswerScoreEvaluator(root, answer("q1", Map.of("a", true))).eval());
		assertEquals(4.0, new AnswerScoreEvaluator(root, answer("q1", Map.of("a", true, "b", true))).eval());
		assertEquals(6.0,
				new AnswerScoreEvaluator(root, answer("q1", Map.of("a", true, "b", true, "c", true))).eval());
		assertEquals(0.0,
				new AnswerScoreEvaluator(root, answer("q1", Map.of("a", true, "d", true))).eval());
	}

	@Test
	void fillBlankMatchesCompleteSameAndContainAndMultiLineAlternatives() {
		SurveySchema exact = question("q1", SurveySchema.QuestionType.FillBlank, 4.0,
				SurveySchema.ExamScoreMode.selectAll, SurveySchema.ExamMatchRule.completeSame,
				option("b1", "Beijing\n北京"));
		assertEquals(4.0, new AnswerScoreEvaluator(root(exact), answer("q1", Map.of("b1", "  beijing  "))).eval());
		assertEquals(4.0, new AnswerScoreEvaluator(root(exact), answer("q1", Map.of("b1", "北京"))).eval());
		assertEquals(0.0, new AnswerScoreEvaluator(root(exact), answer("q1", Map.of("b1", "北京市"))).eval());

		SurveySchema contain = question("q2", SurveySchema.QuestionType.MultipleBlank, 6.0,
				SurveySchema.ExamScoreMode.selectCorrect, SurveySchema.ExamMatchRule.contain,
				option("b1", "Java"), option("b2", "Spring"));
		assertEquals(3.0,
				new AnswerScoreEvaluator(root(contain), answer("q2", Map.of("b1", "学习 java 编程", "b2", "Python")))
					.eval());
		assertEquals(6.0,
				new AnswerScoreEvaluator(root(contain), answer("q2", Map.of("b1", "Java25", "b2", "spring boot")))
					.eval());
	}

	@Test
	void selectModeSumsOptionScoresForCorrectChoices() {
		SurveySchema optA = option("a", "ok");
		optA.getAttribute().setExamScore(2.5);
		SurveySchema optB = option("b", "ok");
		optB.getAttribute().setExamScore(1.5);
		SurveySchema optC = option("c", null);
		optC.getAttribute().setExamScore(9.0);
		SurveySchema q = question("q1", SurveySchema.QuestionType.Checkbox, 4.0, SurveySchema.ExamScoreMode.select,
				null, optA, optB, optC);

		assertEquals(2.5, new AnswerScoreEvaluator(root(q), answer("q1", Map.of("a", true, "c", true))).eval());
		assertEquals(4.0, new AnswerScoreEvaluator(root(q), answer("q1", Map.of("a", true, "b", true))).eval());
	}

	@Test
	void manualDetectionAndManualOverridesUpdateTotalAndPerQuestionScores() {
		SurveySchema essay = question("essay", SurveySchema.QuestionType.Textarea, 10.0, null, null);
		SurveySchema radio = question("r1", SurveySchema.QuestionType.Radio, 5.0, null, null,
				option("o1", "ok"), option("o2", null));
		SurveySchema explicitAuto = question("t1", SurveySchema.QuestionType.Textarea, 5.0,
				SurveySchema.ExamScoreMode.selectAll, null);
		assertTrue(AnswerScoreEvaluator.isManual(essay));
		assertFalse(AnswerScoreEvaluator.isManual(radio));
		assertFalse(AnswerScoreEvaluator.isManual(explicitAuto));

		SurveySchema root = root(essay, radio);
		LinkedHashMap<String, Object> ans = new LinkedHashMap<>();
		ans.put("r1", Map.of("o1", true));
		ans.put("essay", "考生作答");

		AnswerScoreEvaluator pending = new AnswerScoreEvaluator(root, ans);
		assertEquals(5.0, pending.eval());
		assertEquals(0.0, pending.getQuestionScore().get("essay"));

		AnswerScoreEvaluator graded = new AnswerScoreEvaluator(root, ans, Map.of("essay", 8.5, "r1", 3.0));
		assertEquals(11.5, graded.eval());
		assertEquals(8.5, graded.getQuestionScore().get("essay"));
		assertEquals(3.0, graded.getQuestionScore().get("r1"));
	}

	private static SurveySchema root(SurveySchema... children) {
		SurveySchema root = new SurveySchema();
		root.setId("root");
		root.setType(SurveySchema.QuestionType.Survey);
		root.setChildren(List.of(children));
		return root;
	}

	private static SurveySchema question(String id, SurveySchema.QuestionType type, Double score,
			SurveySchema.ExamScoreMode mode, SurveySchema.ExamMatchRule matchRule, SurveySchema... children) {
		SurveySchema q = new SurveySchema();
		q.setId(id);
		q.setType(type);
		SurveySchema.Attribute attr = new SurveySchema.Attribute();
		attr.setExamScore(score);
		attr.setExamAnswerMode(mode);
		attr.setExamMatchRule(matchRule);
		q.setAttribute(attr);
		if (children.length > 0) {
			q.setChildren(List.of(children));
		}
		return q;
	}

	private static SurveySchema option(String id, String correctAnswer) {
		SurveySchema o = new SurveySchema();
		o.setId(id);
		o.setType(SurveySchema.QuestionType.Option);
		SurveySchema.Attribute attr = new SurveySchema.Attribute();
		attr.setExamCorrectAnswer(correctAnswer);
		o.setAttribute(attr);
		return o;
	}

	private static LinkedHashMap<String, Object> answer(String qId, Object value) {
		LinkedHashMap<String, Object> map = new LinkedHashMap<>();
		map.put(qId, value);
		return map;
	}

}
