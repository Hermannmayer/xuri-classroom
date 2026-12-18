package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.FieldPermissionType;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.AnswerQuery;
import cn.surveyking.server.domain.dto.AnswerRequest;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.ProjectQuery;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.PublicStatisticsView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.service.AnswerService;
import cn.surveyking.server.service.ClassResourceService;
import lombok.RequiredArgsConstructor;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

import jakarta.validation.ValidationException;
import java.math.BigDecimal;
import java.util.Collections;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import static org.apache.commons.lang3.StringUtils.isBlank;
import static org.apache.commons.lang3.StringUtils.isNotBlank;

@Component
@RequiredArgsConstructor
public class ProjectAnswerValidator {

	private final AnswerService answerService;

	private final AnswerLookup answerLookup;

	private final AnswerLimitGuard answerLimitGuard;

	private final ProjectStatisticsService projectStatisticsService;

	private final ClassResourceService classResourceService;

	private final MessageSource messageSource;

	/** 根据问卷设置校验问卷 */
	public void validateProject(ProjectView project) {
		validateProject(project, false);
	}

	/** 根据问卷设置校验问卷，isNewAttempt=true 时强制校验次数上限 */
	public void validateProject(ProjectView project, boolean isNewAttempt) {
		if (project == null) {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound);
		}

		classResourceService.assertStudentCanAnswer(project);

		ProjectSetting setting = project.getSetting();
		String projectId = project.getId();
		if (setting.getStatus() == 0) {
			throw new ErrorCodeException(ErrorCode.SurveySuspend);
		}

		Long maxAnswers = setting.getAnswerSetting().getMaxAnswers();

		if (maxAnswers != null) {
			AnswerQuery answerQuery = new AnswerQuery();
			answerQuery.setProjectId(project.getId());
			long totalAnswers = answerService.count(answerQuery);
			if (totalAnswers >= maxAnswers) {
				throw new ErrorCodeException(ErrorCode.ExceededMaxAnswers);
			}
		}

		Long endTime = setting.getAnswerSetting().getEndTime();
		if (endTime != null) {
			if (new Date().getTime() > endTime) {
				throw new ErrorCodeException(ErrorCode.ExceededEndTime);
			}
		}

		if (setting.getAnswerSetting().getLoginLimit() != null
				&& Boolean.TRUE.equals(setting.getAnswerSetting().getLoginRequired())) {
			answerLimitGuard.validateLoginLimit(projectId, setting, isNewAttempt);
		}

		if (setting.getAnswerSetting().getCookieLimit() != null) {
			answerLimitGuard.validateCookieLimit(projectId, setting, isNewAttempt);
		}

		if (setting.getAnswerSetting().getIpLimit() != null) {
			answerLimitGuard.validateIpLimit(projectId, setting, isNewAttempt);
		}

		if (setting.getAnswerSetting().getWhitelistLimit() != null) {
			answerLimitGuard.validateWhitelistLimit(projectId, setting, isNewAttempt);
		}
		validateExamSetting(project);
	}

	/** 答案校验 */
	public void validateAnswer(ProjectView project, AnswerRequest request) {
		boolean hasAutoSubmitPolicy = project != null && project.getSetting() != null
				&& project.getSetting().getExamSetting() != null
				&& ((project.getSetting().getExamSetting().getMaxSubmitMinutes() != null
						&& project.getSetting().getExamSetting().getMaxSubmitMinutes() > 0)
						|| project.getSetting().getExamSetting().getEndTime() != null
						|| (project.getSetting().getExamSetting().getMaxSwitchScreenTimes() != null
								&& project.getSetting().getExamSetting().getMaxSwitchScreenTimes() > 0));
		boolean skipRequiredForForceSubmit = Boolean.TRUE.equals(request.getForceSubmit()) && hasAutoSubmitPolicy;
		if (!Integer.valueOf(0).equals(request.getTempSave()) && !skipRequiredForForceSubmit
				&& project != null && project.getSurvey() != null) {
			validateUnconditionalRequired(project.getSurvey(), request.getAnswer());
		}
		if (project == null || project.getSurvey() == null || request == null || request.getAnswer() == null) {
			return;
		}
		List<SurveySchema> uniqueSchemaList = SchemaHelper.findSchemaListByAttribute(project.getSurvey(), "unique",
				true);
		SchemaHelper.TreeNode treeNode = SchemaHelper.SurveySchema2TreeNode(project.getSurvey());
		uniqueSchemaList.forEach(optionSchema -> {
			SchemaHelper.TreeNode optionNode = treeNode.getTreeNodeMap().get(optionSchema.getId());
			if (optionNode == null || optionNode.getParent() == null || optionNode.getParent().getData() == null) {
				return;
			}
			String questionId = optionNode.getParent().getData().getId();
			Object questionValue = request.getAnswer().get(questionId);
			if (!(questionValue instanceof Map<?, ?> valueMap)) {
				return;
			}
			Object optionVal = valueMap.get(optionSchema.getId());
			if (optionVal == null || (optionVal instanceof String s && isBlank(s))) {
				return;
			}
			boolean isNumber = optionSchema.getAttribute() != null
					&& SurveySchema.DataType.number == optionSchema.getAttribute().getDataType();
			String uniqueQuery = isNumber
					? String.format("\"%s\":%s", optionSchema.getId(), optionVal)
					: String.format("\"%s\":\"%s\"", optionSchema.getId(), optionVal);
			List<AnswerView> candidates = answerService.listByProjectAndLikeConditions(project.getId(),
					Collections.singletonList(uniqueQuery));
			boolean duplicateFound = candidates != null && candidates.stream().anyMatch(existing -> {
				if (existing == null || existing.getAnswer() == null) {
					return false;
				}
				if (isNotBlank(request.getId()) && request.getId().equals(existing.getId())) {
					return false;
				}
				Object existingQVal = existing.getAnswer().get(questionId);
				if (!(existingQVal instanceof Map<?, ?> existingMap)) {
					return false;
				}
				return optionValuesEqual(existingMap.get(optionSchema.getId()), optionVal, isNumber);
			});
			if (duplicateFound) {
				String uniqueText = optionSchema.getAttribute() == null ? null
						: optionSchema.getAttribute().getUniqueText();
				throw new ValidationException(isNotBlank(uniqueText) ? uniqueText : i18n("survey.answer.duplicate"));
			}
		});

		List<SurveySchema> hasQuotaSchemaList = SchemaHelper.findSchemaHasAttribute(project.getSurvey(), "quota");
		if (!hasQuotaSchemaList.isEmpty()) {
			ProjectQuery query = new ProjectQuery();
			query.setId(request.getProjectId());
			PublicStatisticsView statisticsView = projectStatisticsService.statProject(query);

			hasQuotaSchemaList.forEach(optionSchema -> {
				SchemaHelper.TreeNode optionNode = treeNode.getTreeNodeMap().get(optionSchema.getId());
				if (optionNode == null || optionNode.getParent() == null || optionNode.getParent().getData() == null) {
					return;
				}
				String questionId = optionNode.getParent().getData().getId();
				Object questionValue = request.getAnswer().get(questionId);
				if (!(questionValue instanceof Map<?, ?> valueMap)) {
					return;
				}
				boolean optionNotChecked = valueMap.get(optionSchema.getId()) == null;
				if (optionNotChecked) {
					return;
				}
				PublicStatisticsView.QuestionStatistics questionStatistics = statisticsView == null
						|| statisticsView.getQuestionStatistics() == null ? null
						: statisticsView.getQuestionStatistics().get(questionId);
				int optionSelectedCount = questionStatistics == null || questionStatistics.getOptionStatistics() == null
						? 0
						: questionStatistics.getOptionStatistics()
							.stream()
							.filter(x -> x != null && optionSchema.getId().equals(x.getOptionId()))
							.findFirst()
							.orElse(new PublicStatisticsView.OptionStatistics())
							.getCount();
				Integer quota = optionSchema.getAttribute() == null ? null : optionSchema.getAttribute().getQuota();
				if (quota != null && optionSelectedCount + 1 > quota) {
					throw new ValidationException(i18n("survey.option.limitExceeded"));
				}
			});
		}

	}

	private void validateExamSetting(ProjectView project) {
		ProjectSetting.ExamSetting examSetting = project.getSetting().getExamSetting();
		if (examSetting == null || !ProjectModeEnum.exam.equals(project.getMode())) {
			return;
		}

		if (examSetting.getStartTime() != null && new Date(examSetting.getStartTime()).compareTo(new Date()) > 0) {
			throw new ErrorCodeException(ErrorCode.ExamUnStarted);
		}

		if (examSetting.getEndTime() != null && new Date(examSetting.getEndTime()).compareTo(new Date()) < 0) {
			throw new ErrorCodeException(ErrorCode.ExamFinished);
		}
	}

	/** 公开查询修改答案，因为涉及到权限操作，需要将之前的答案和更新的答案做一个 merge 操作 */
	public void validateAndMergeAnswer(ProjectView project, AnswerRequest answer) {
		if (isBlank(answer.getQueryId()) || isBlank(answer.getId())) {
			throw new ErrorCodeException(ErrorCode.QueryResultUpdateError);
		}
		try {

			ProjectSetting.PublicQuery query = project.getSetting()
				.getSubmittedSetting()
				.getPublicQuery()
				.stream()
				.filter(x -> x.getId().equals(answer.getQueryId()))
				.findFirst()
				.orElseGet(() -> {
					ProjectSetting.PublicQuery publicQuery = new ProjectSetting.PublicQuery();
					publicQuery.setFieldPermission(new LinkedHashMap<>());
					return publicQuery;
				});
			LinkedHashMap<String, Integer> fieldPermission = query.getFieldPermission();
			if (fieldPermission == null || !fieldPermission.values().contains(FieldPermissionType.editable)) {
				throw new ErrorCodeException(ErrorCode.QueryResultUpdateError);
			}
			AnswerView latestAnswer = answerLookup.getAnswerForProject(project.getId(), answer.getId());
			LinkedHashMap<String, Object> existAnswer = latestAnswer == null || latestAnswer.getAnswer() == null
					? new LinkedHashMap<>() : latestAnswer.getAnswer();
			LinkedHashMap<String, Object> merged = new LinkedHashMap<>(existAnswer);
			if (answer.getAnswer() != null) {
				answer.getAnswer().forEach((key, value) -> {
					if (FieldPermissionType.editable.equals(fieldPermission.get(key))) {
						merged.put(key, value);
					}
				});
			}
			answer.setAnswer(merged);
		}
		catch (Exception e) {
			throw new ErrorCodeException(ErrorCode.QueryResultUpdateError);
		}
	}

	/** 提交阶段的「能不能作答」闸门 */
	public void validateAnswerGate(ProjectView project, boolean newAnswer) {

		classResourceService.assertStudentCanAnswer(project);
		if (project == null || project.getSetting() == null || project.getSetting().getAnswerSetting() == null) {
			return;
		}
		ProjectSetting.AnswerSetting answerSetting = project.getSetting().getAnswerSetting();

		if (Boolean.TRUE.equals(answerSetting.getLoginRequired()) && !SecurityContextUtils.isAuthenticated()) {
			throw new AccessDeniedException("该问卷需要登录后才能作答");
		}

		if (answerSetting.getPassword() != null
				&& !answerLimitGuard.isPasswordPassed(project.getId(), answerSetting.getPassword())) {
			throw new AccessDeniedException("该问卷需要密码，请先在答题页输入正确密码");
		}

		if (answerSetting.getWhitelistType() != null) {
			answerLimitGuard.validateWhitelistLimit(project.getId(), project.getSetting());
		}

		ProjectSetting.ExamSetting examSetting = project.getSetting().getExamSetting();
		Long startTime = examSetting == null ? null : examSetting.getStartTime();
		if (startTime != null && System.currentTimeMillis() < startTime) {
			throw new ErrorCodeException(ErrorCode.SurveySuspend);
		}

		// Cookie/IP 限次已在 validateProject() 中统一校验，避免同一请求内重复预占导致首次提交必败
	}

	private void validateUnconditionalRequired(SurveySchema schema, LinkedHashMap<String, Object> answer) {
		if (schema == null || schema.getChildren() == null) {
			return;
		}
		for (SurveySchema child : schema.getChildren()) {
			if (child == null) {
				continue;
			}
			SurveySchema.Attribute attr = child.getAttribute();
			if (attr != null && (isNotBlank(attr.getVisibleRule()) || isNotBlank(attr.getRequiredRule())
					|| isNotBlank(attr.getJumpRule()))) {
				continue;
			}
			SurveySchema.QuestionType type = child.getType();
			if (type == SurveySchema.QuestionType.Survey || type == SurveySchema.QuestionType.Pagination
					|| type == SurveySchema.QuestionType.QuestionSet) {
				validateUnconditionalRequired(child, answer);
				continue;
			}
			if (type == null || type == SurveySchema.QuestionType.Remark
					|| type == SurveySchema.QuestionType.SplitLine
					|| type == SurveySchema.QuestionType.RandomSurvey) {
				continue;
			}
			if (attr != null && Boolean.TRUE.equals(attr.getRequired())) {
				Object val = answer == null ? null : answer.get(child.getId());
				if (isAnswerValueEmpty(val)) {
					throw new ValidationException("存在未填写的必答题，请检查后再提交");
				}
			}
		}
	}

	private boolean isAnswerValueEmpty(Object val) {
		if (val == null) {
			return true;
		}
		if (val instanceof String s) {
			return isBlank(s);
		}
		if (val instanceof java.util.Collection<?> c) {
			for (Object item : c) {
				if (!isAnswerValueEmpty(item)) {
					return false;
				}
			}
			return true;
		}
		if (val instanceof Map<?, ?> m) {
			for (Object v : m.values()) {
				if (!isAnswerValueEmpty(v)) {
					return false;
				}
			}
			return true;
		}
		return false;
	}

	private boolean optionValuesEqual(Object a, Object b, boolean isNumber) {
		if (a == null || b == null) {
			return false;
		}
		if (isNumber) {
			try {
				return new BigDecimal(a.toString().trim()).compareTo(new BigDecimal(b.toString().trim())) == 0;
			}
			catch (NumberFormatException ignored) {
				return Objects.equals(a.toString(), b.toString());
			}
		}
		return Objects.equals(a.toString(), b.toString());
	}

	private String i18n(String key, Object... args) {
		return messageSource.getMessage(key, args, LocaleContextHolder.getLocale());
	}

}
