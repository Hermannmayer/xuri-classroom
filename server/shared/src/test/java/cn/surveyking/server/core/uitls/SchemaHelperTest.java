package cn.surveyking.server.core.uitls;

import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.SurveySchema;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 校验 SchemaHelper 的扁平化、HTML 清洗、属性剥离、答案读写与导出值格式化核心逻辑。 */
class SchemaHelperTest {

	private static SurveySchema option(String id, String title, String correct) {
		SurveySchema.Attribute attr = SurveySchema.Attribute.builder().examCorrectAnswer(correct).build();
		return SurveySchema.builder().id(id).type(SurveySchema.QuestionType.Option).title(title).attribute(attr).build();
	}

	private static SurveySchema question(String id, SurveySchema.QuestionType type, String title, SurveySchema... opts) {
		return SurveySchema.builder().id(id).type(type).title(title).children(new ArrayList<>(List.of(opts))).build();
	}

	@Test
	@DisplayName("默认扁平化只返回有数据的题目，忽略说明/分割线与选项")
	void flatExcludesOptionsAndNonDataNodes() {
		SurveySchema schema = SurveySchema.builder()
			.id("p")
			.type(SurveySchema.QuestionType.Survey)
			.title("卷")
			.children(List.of(
					SurveySchema.builder().id("r1").type(SurveySchema.QuestionType.Remark).title("说明").build(),
					SurveySchema.builder().id("s1").type(SurveySchema.QuestionType.SplitLine).title("").build(),
					question("q1", SurveySchema.QuestionType.Radio, "题1", option("o1", "A", "ok"),
							option("o2", "B", null))))
			.build();
		assertEquals(1, SchemaHelper.flatSurveySchema(schema).size());
		assertEquals(3, SchemaHelper.flatSurveySchemaWitchOption(schema, true).size());
	}

	@Test
	@DisplayName("trimHtmlTag 移除 HTML 标签与多余空白")
	void trimHtmlTagStripsMarkup() {
		assertEquals("第一题 内容", SchemaHelper.trimHtmlTag("<p>第一题&nbsp;<strong>内容</strong></p>"));
		assertEquals("", SchemaHelper.trimHtmlTag(null));
	}

	@Test
	@DisplayName("ignoreAttributes 递归移除敏感正确答案属性")
	void ignoreAttributesRecursivelyClearsFields() {
		SurveySchema root = SurveySchema.builder()
			.id("p")
			.type(SurveySchema.QuestionType.Survey)
			.children(List.of(question("q1", SurveySchema.QuestionType.Radio, "题1", option("o1", "A", "ok"),
					option("o2", "B", null))))
			.build();
		SchemaHelper.ignoreAttributes(root, "examCorrectAnswer");
		assertNull(root.getChildren().get(0).getChildren().get(0).getAttribute().getExamCorrectAnswer());
	}

	@Test
	@DisplayName("setQuestionValue / getQuestionValue / formatQuestionValue 读写与格式化")
	void readWriteAndFormatQuestionValue() {
		LinkedHashMap<String, Object> ans = new LinkedHashMap<>();
		SchemaHelper.setQuestionValue(ans, "q1", "o1", true);
		assertEquals(Boolean.TRUE, SchemaHelper.getQuestionValue(ans, "q1", "o1"));
		assertNull(SchemaHelper.getQuestionValue(ans, "q1", "missing"));

		SurveySchema q = question("q1", SurveySchema.QuestionType.Radio, "单选", option("o1", "甲", "ok"),
				option("o2", "乙", null));
		AnswerView view = new AnswerView();
		view.setAnswer(ans);
		assertEquals("甲", SchemaHelper.formatQuestionValue(q, Map.of("o1", true), view));

		SurveySchema multi = question("q2", SurveySchema.QuestionType.Checkbox, "多选", option("a", "一", "ok"),
				option("b", "二", "ok"));
		String formatted = SchemaHelper.formatQuestionValue(multi, Map.of("a", true, "b", true), view);
		assertTrue(formatted.contains("一") && formatted.contains("二"), formatted);
		assertFalse(formatted.isBlank());
	}

	@Test
	@DisplayName("SurveySchema2TreeNode 能按 id 反查父子关系")
	void treeNodeMapsParentAndChildren() {
		SurveySchema root = SurveySchema.builder()
			.id("root")
			.type(SurveySchema.QuestionType.Survey)
			.children(List.of(question("q1", SurveySchema.QuestionType.Radio, "题1", option("o1", "A", null))))
			.build();
		SchemaHelper.TreeNode tree = SchemaHelper.SurveySchema2TreeNode(root);
		SchemaHelper.TreeNode optNode = tree.getTreeNodeMap().get("o1");
		assertEquals("q1", optNode.getParent().getData().getId());
	}

}
