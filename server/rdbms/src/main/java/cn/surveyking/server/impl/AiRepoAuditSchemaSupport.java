// AI 题库体检题目 Schema 读取、标签集合运算与文本格式化辅助工具。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.TemplateView;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

final class AiRepoAuditSchemaSupport {

	static final int MAX_OPTION_CHARS = 180;

	private AiRepoAuditSchemaSupport() {
	}

	static String typeLabel(SurveySchema.QuestionType type) {
		if (type == null) return "未标注题型";
		return switch (type) {
			case Radio -> "单选题";
			case Checkbox -> "多选题";
			case Judge -> "判断题";
			case Select -> "下拉选择题";
			case FillBlank -> "填空题";
			case MultipleBlank -> "多项填空题";
			case Textarea -> "简答题";
			case HorzBlank -> "横线题";
			default -> type.name();
		};
	}

	static String optionsText(SurveySchema schema) {
		if (CollectionUtils.isEmpty(schema.getChildren())) return null;
		List<String> items = new ArrayList<>();
		for (SurveySchema child : schema.getChildren()) {
			if (child == null) continue;
			String title = SchemaHelper.trimHtmlTag(child.getTitle());
			if (StringUtils.hasText(title)) items.add(title);
		}
		return items.isEmpty() ? null : AiRepoAuditHelper.truncate(String.join("、", items), MAX_OPTION_CHARS);
	}

	static String answerText(SurveySchema schema) {
		SurveySchema.Attribute attribute = schema.getAttribute();
		if (attribute != null && StringUtils.hasText(attribute.getExamCorrectAnswer())) {
			return AiRepoAuditHelper.truncate(attribute.getExamCorrectAnswer().trim(), MAX_OPTION_CHARS);
		}
		if (CollectionUtils.isEmpty(schema.getChildren())) return null;
		List<String> answers = new ArrayList<>();
		for (SurveySchema child : schema.getChildren()) {
			if (child == null || child.getAttribute() == null
					|| !StringUtils.hasText(child.getAttribute().getExamCorrectAnswer())) continue;
			String value = child.getAttribute().getExamCorrectAnswer().trim();
			String label = optionLabel(schema, value);
			answers.add(StringUtils.hasText(label) ? label : value);
		}
		return answers.isEmpty() ? null : AiRepoAuditHelper.truncate(String.join(" / ", answers), MAX_OPTION_CHARS);
	}

	static String optionLabel(SurveySchema schema, String optionId) {
		if (CollectionUtils.isEmpty(schema.getChildren())) return null;
		for (SurveySchema child : schema.getChildren()) {
			if (child != null && optionId.equals(child.getId())) {
				String title = SchemaHelper.trimHtmlTag(child.getTitle());
				return StringUtils.hasText(title) ? title : null;
			}
		}
		return null;
	}

	static boolean hasCorrectOption(SurveySchema schema) {
		if (CollectionUtils.isEmpty(schema.getChildren())) return false;
		for (SurveySchema child : schema.getChildren()) {
			if (child != null && child.getAttribute() != null
					&& StringUtils.hasText(child.getAttribute().getExamCorrectAnswer())) return true;
		}
		return false;
	}

	static boolean hasAttributeAnswer(SurveySchema schema) {
		return schema.getAttribute() != null && StringUtils.hasText(schema.getAttribute().getExamCorrectAnswer());
	}

	static boolean hasAnalysis(SurveySchema schema) {
		return schema != null && schema.getAttribute() != null
				&& StringUtils.hasText(SchemaHelper.trimHtmlTag(schema.getAttribute().getExamAnalysis()));
	}

	static String currentAnalysis(SurveySchema schema) {
		return schema == null || schema.getAttribute() == null ? null
				: AiRepoAuditHelper.trimToNull(schema.getAttribute().getExamAnalysis());
	}

	static String currentChapter(TemplateView view) {
		String value = AiRepoAuditHelper.trimToNull(view.getChapter());
		return value != null ? value : (view.getTemplate() == null ? null : AiRepoAuditHelper.trimToNull(view.getTemplate().getChapter()));
	}

	static String currentDifficulty(TemplateView view) {
		String value = AiRepoAuditHelper.trimToNull(view.getDifficulty());
		return value != null ? value : (view.getTemplate() == null ? null : AiRepoAuditHelper.trimToNull(view.getTemplate().getDifficulty()));
	}

	static String[] schemaTags(SurveySchema schema) {
		return schema == null || schema.getTags() == null ? null : schema.getTags().toArray(new String[0]);
	}

	static boolean isEmptyTag(String[] tag) {
		if (tag == null || tag.length == 0) return true;
		for (String item : tag) {
			if (StringUtils.hasText(item)) return false;
		}
		return true;
	}

	static List<String> tagList(String[] tag) {
		List<String> values = new ArrayList<>();
		if (tag == null) return values;
		for (String item : tag) {
			if (StringUtils.hasText(item)) values.add(item.trim());
		}
		return values;
	}

	static boolean sameTags(String[] current, List<String> next) {
		if (next == null) return true;
		Set<String> left = new LinkedHashSet<>(tagList(current));
		return left.equals(new LinkedHashSet<>(next));
	}

}
