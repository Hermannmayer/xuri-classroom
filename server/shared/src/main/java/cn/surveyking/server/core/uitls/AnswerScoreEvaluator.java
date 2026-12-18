package cn.surveyking.server.core.uitls;

import cn.surveyking.server.domain.dto.SurveySchema;
import lombok.extern.slf4j.Slf4j;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;







@Slf4j
public class AnswerScoreEvaluator {


	private final SurveySchema schema;


	private final LinkedHashMap answer;


	private final Map<String, Double> manualOverrides;

	List<Evaluator> evaluatorList = new ArrayList<>();

	LinkedHashMap<String, Double> questionScore = new LinkedHashMap<>();

	public AnswerScoreEvaluator(SurveySchema schema, LinkedHashMap answer) {
		this(schema, answer, null);
	}

	/** 带人工批改覆盖分的构造 */
	public AnswerScoreEvaluator(SurveySchema schema, LinkedHashMap answer, Map<String, Double> manualOverrides) {
		this.schema = schema;
		this.answer = answer;
		this.manualOverrides = manualOverrides;
		evaluatorList.add(new OnlyOneEvaluator());
		evaluatorList.add(new SelectAllEvaluator());
		evaluatorList.add(new SelectCorrectEvaluator());
		evaluatorList.add(new SelectEvaluator());
	}

	/** 计算总分 */
	public Double eval() {
		return doEval(schema).doubleValue();
	}

	/** 获取问题的分值 */
	public LinkedHashMap<String, Double> getQuestionScore() {
		return this.questionScore;
	}

	private BigDecimal doEval(SurveySchema qSchema) {

		boolean hasManualOverride = manualOverrides != null && qSchema.getId() != null
				&& manualOverrides.get(qSchema.getId()) != null;
		double rawScore = (hasManualOverride || isManual(qSchema)) ? manualScore(qSchema)
				: evaluatorList.stream().filter(x -> x.support(qSchema)).findFirst().orElse(new DefaultEvaluator())
						.eval(qSchema);
		BigDecimal score = BigDecimal.valueOf(rawScore);
		if (SurveySchema.QuestionType.dataType().contains(qSchema.getType())) {
			questionScore.put(qSchema.getId(), score.doubleValue());
		}
		if (qSchema.getChildren() != null) {
			for (SurveySchema child : qSchema.getChildren()) {
				score = score.add(doEval(child));
			}
		}
		return score;
	}

	/** 是否人工评分题：只有 attribute.examAnswerMode = manual 的题允许老师给分 */
	public static boolean isManual(SurveySchema qSchema) {
		if (qSchema == null || qSchema.getAttribute() == null) {
			return false;
		}
		if (SurveySchema.ExamScoreMode.manual.equals(qSchema.getAttribute().getExamAnswerMode())) {
			return true;
		}



		if (qSchema.getAttribute().getExamAnswerMode() != null || qSchema.getAttribute().getExamScore() == null) {
			return false;
		}
		SurveySchema.QuestionType type = qSchema.getType();
		return SurveySchema.QuestionType.Textarea.equals(type) || SurveySchema.QuestionType.RichText.equals(type);
	}

	/** 人工分：没有批改记录时按 0 分算（等价于「待批改，暂不给分」） */
	private Double manualScore(SurveySchema qSchema) {
		if (manualOverrides == null) {
			return .0;
		}
		Double score = manualOverrides.get(qSchema.getId());
		return score == null ? .0 : score;
	}

	interface Evaluator {

		/** 返回 当前问题的分值；返回 当前问题的分值。 */
		Double eval(SurveySchema qSchema);

		/** 返回 是否能使用当前 evaluator 计算分值；返回 是否能使用当前 evaluator 计算分值。 */
		boolean support(SurveySchema qSchema);

	}

	class OnlyOneEvaluator implements Evaluator {

		/** 只有一个正确答案 */
		@Override
		public Double eval(SurveySchema qSchema) {
			String qId = qSchema.getId();
			Double qScore = qSchema.getAttribute().getExamScore();
			Object raw = answer.get(qId);
			if (!(raw instanceof Map) || qSchema.getChildren() == null) {
				return .0;
			}
			Map qValue = (Map) raw;
			for (SurveySchema option : qSchema.getChildren()) {
				if (option.getAttribute() != null && option.getAttribute().getExamCorrectAnswer() != null
						&& qValue.containsKey(option.getId()) && qValue.values().size() == 1) {
					return qScore;
				}
			}
			return .0;
		}

		@Override
		public boolean support(SurveySchema qSchema) {
			if (qSchema.getAttribute() == null) {
				return false;
			}
			return SurveySchema.ExamScoreMode.onlyOne.equals(resolveAnswerMode(qSchema))
					&& qSchema.getAttribute().getExamScore() != null && answer.get(qSchema.getId()) != null;
		}

	}

	class SelectAllEvaluator implements Evaluator {

		/** 全部答对才得分 */
		@Override
		public Double eval(SurveySchema qSchema) {
			String qId = qSchema.getId();
			Double qScore = qSchema.getAttribute().getExamScore();
			Object raw = answer.get(qId);
			if (!(raw instanceof Map) || qSchema.getChildren() == null) {
				return .0;
			}
			Map qValue = (Map) raw;
			for (SurveySchema option : qSchema.getChildren()) {
				String correct = option.getAttribute() == null ? null : option.getAttribute().getExamCorrectAnswer();
				if (correct == null && qValue.containsKey(option.getId())) {
					return .0;
				}

				if (correct != null && !qValue.containsKey(option.getId())) {
					return .0;
				}

				Object optionValue = qValue.get(option.getId());
				if (correct != null
						&& !optionValueMatchCorrectAnswer(qSchema, option.getId(), optionValue)) {
					return .0;
				}
			}
			return qScore;
		}

		@Override
		public boolean support(SurveySchema qSchema) {
			if (qSchema.getAttribute() == null) {
				return false;
			}
			return SurveySchema.ExamScoreMode.selectAll.equals(resolveAnswerMode(qSchema))
					&& qSchema.getAttribute().getExamScore() != null && answer.get(qSchema.getId()) != null;
		}

	}

	class SelectCorrectEvaluator implements Evaluator {

		/** 按正确答案计分，选择题答错不得分、填空题按正确答案算分 */
		@Override
		public Double eval(SurveySchema qSchema) {
			String qId = qSchema.getId();
			Object raw = answer.get(qId);
			if (!(raw instanceof Map) || qSchema.getChildren() == null) {
				return .0;
			}
			Map qValue = (Map) raw;
			BigDecimal sum = BigDecimal.ZERO;
			int correctOptionCount = 0;
			int matchedCorrectCount = 0;
			boolean anyOptionScoreSet = false;
			for (SurveySchema option : qSchema.getChildren()) {
				String correct = option.getAttribute() == null ? null : option.getAttribute().getExamCorrectAnswer();
				if (correct != null) {
					correctOptionCount++;
				}
				if (option.getAttribute() != null && option.getAttribute().getExamScore() != null) {
					anyOptionScoreSet = true;
				}
				if (!isBlank(qSchema) && correct == null && qValue.containsKey(option.getId())) {
					return .0;
				}

				Object optionValue = qValue.get(option.getId());
				if (optionValueMatchCorrectAnswer(qSchema, option.getId(), optionValue)) {
					if (correct != null || isBlank(qSchema)) {
						matchedCorrectCount++;
					}
					Double optScore = option.getAttribute() == null ? null : option.getAttribute().getExamScore();
					if (optScore != null) {
						sum = sum.add(BigDecimal.valueOf(optScore));
					}
				}
			}
			if (!anyOptionScoreSet && matchedCorrectCount > 0 && correctOptionCount > 0) {
				Double qScore = qSchema.getAttribute().getExamScore();
				if (qScore != null) {
					return BigDecimal.valueOf(qScore)
						.multiply(BigDecimal.valueOf(matchedCorrectCount))
						.divide(BigDecimal.valueOf(correctOptionCount), 2, RoundingMode.HALF_UP)
						.doubleValue();
				}
			}
			return sum.doubleValue();
		}

		@Override
		public boolean support(SurveySchema qSchema) {
			if (qSchema.getAttribute() == null) {
				return false;
			}
			return SurveySchema.ExamScoreMode.selectCorrect.equals(resolveAnswerMode(qSchema))
					&& qSchema.getAttribute().getExamScore() != null && answer.get(qSchema.getId()) != null;
		}

	}

	class SelectEvaluator implements Evaluator {

		/** 按选中的答案算分 */
		@Override
		public Double eval(SurveySchema qSchema) {
			String qId = qSchema.getId();
			Object raw = answer.get(qId);
			if (!(raw instanceof Map) || qSchema.getChildren() == null) {
				return .0;
			}
			Map qValue = (Map) raw;
			BigDecimal sum = BigDecimal.ZERO;
			for (SurveySchema option : qSchema.getChildren()) {
				String correct = option.getAttribute() == null ? null : option.getAttribute().getExamCorrectAnswer();
				if (!isBlank(qSchema) && correct == null) {
					continue;
				}
				Object optionValue = qValue.get(option.getId());
				if (optionValueMatchCorrectAnswer(qSchema, option.getId(), optionValue)) {
					Double score = option.getAttribute() == null ? null : option.getAttribute().getExamScore();
					if (score == null) {
						log.warn("问卷{}问题{}选项{}未设置分值", schema.getId(), qSchema.getId(), option.getId());
					}
					else {
						sum = sum.add(BigDecimal.valueOf(score));
					}
				}
			}
			return sum.doubleValue();
		}

		@Override
		public boolean support(SurveySchema qSchema) {
			if (qSchema.getAttribute() == null) {
				return false;
			}
			return SurveySchema.ExamScoreMode.select.equals(resolveAnswerMode(qSchema))
					&& qSchema.getAttribute().getExamScore() != null && answer.get(qSchema.getId()) != null;
		}

	}

	class DefaultEvaluator implements Evaluator {

		@Override
		public Double eval(SurveySchema qSchema) {
			return 0.0;
		}

		@Override
		public boolean support(SurveySchema qSchema) {
			return true;
		}

	}

	/** 返回 该选项答案是否匹配正确答案；返回 该选项答案是否匹配正确答案 */
	private boolean optionValueMatchCorrectAnswer(SurveySchema qSchema, String optionId, Object optionValue) {
		if (optionValue == null) {
			return false;
		}

		if (!isBlank(qSchema)) {
			if (Boolean.FALSE.equals(optionValue)) {
				return false;
			}
			if (optionValue instanceof String s && s.isBlank()) {
				return false;
			}
			return true;
		}
		SurveySchema.ExamMatchRule matchRule = qSchema.getAttribute().getExamMatchRule();
		if (matchRule == null) {
			matchRule = SurveySchema.ExamMatchRule.completeSame;
		}
		SurveySchema optionSchema = qSchema.getChildren().stream().filter(x -> x.getId().equals(optionId)).findFirst()
				.orElse(null);
		if (optionSchema == null || optionSchema.getAttribute() == null) {
			return false;
		}
		String correctAnswer = optionSchema.getAttribute().getExamCorrectAnswer();
		if (correctAnswer == null) {
			log.warn("问卷{}问题{}选项{}未设置正确答案", schema.getId(), qSchema.getId(), optionSchema.getId());
			return false;
		}

		String actual = optionValue.toString().replace("\r\n", "\n").replace("\r", "\n").trim();
		String actualLower = actual.toLowerCase(Locale.ROOT);
		for (String rawItem : correctAnswer.replace("\r\n", "\n").replace("\r", "\n").split("\n")) {
			String item = rawItem.trim();
			if (item.isEmpty()) {
				continue;
			}
			if (SurveySchema.ExamMatchRule.completeSame.equals(matchRule) && item.equalsIgnoreCase(actual)) {
				return true;
			}
			if (SurveySchema.ExamMatchRule.contain.equals(matchRule)
					&& actualLower.contains(item.toLowerCase(Locale.ROOT))) {
				return true;
			}
		}
		return false;
	}

	/** 未显式配置 examAnswerMode 时按题型兜底，避免新题或历史题静默判 0 分 */
	private SurveySchema.ExamScoreMode resolveAnswerMode(SurveySchema qSchema) {
		if (qSchema == null || qSchema.getAttribute() == null) {
			return null;
		}
		SurveySchema.ExamScoreMode mode = qSchema.getAttribute().getExamAnswerMode();
		if (mode != null) {
			return mode;
		}
		SurveySchema.QuestionType type = qSchema.getType();
		if (SurveySchema.QuestionType.Radio.equals(type) || SurveySchema.QuestionType.Judge.equals(type)
				|| SurveySchema.QuestionType.Select.equals(type)) {
			return SurveySchema.ExamScoreMode.onlyOne;
		}
		if (SurveySchema.QuestionType.Checkbox.equals(type) || SurveySchema.QuestionType.FillBlank.equals(type)
				|| SurveySchema.QuestionType.MultipleBlank.equals(type)
				|| SurveySchema.QuestionType.HorzBlank.equals(type)) {
			return SurveySchema.ExamScoreMode.selectAll;
		}
		return null;
	}

	/** 选择题selectCorrect选择了错误的，整题不会得分；填空题selectCorrect只计算正确的分数；返回 是否是填空题 */
	private boolean isBlank(SurveySchema qSchema) {
		if (SurveySchema.QuestionType.Radio.equals(qSchema.getType())
				|| SurveySchema.QuestionType.Checkbox.equals(qSchema.getType())
				|| SurveySchema.QuestionType.Select.equals(qSchema.getType())
				|| SurveySchema.QuestionType.Judge.equals(qSchema.getType())) {
			return false;
		}
		return true;
	}

}
