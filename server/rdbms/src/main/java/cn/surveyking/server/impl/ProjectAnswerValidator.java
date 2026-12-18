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
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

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
		List<SurveySchema> uniqueSchemaList = SchemaHelper.findSchemaListByAttribute(project.getSurvey(), "unique",
				true);
		SchemaHelper.TreeNode treeNode = SchemaHelper.SurveySchema2TreeNode(project.getSurvey());
		uniqueSchemaList.forEach(optionSchema -> {

			String questionId = treeNode.getTreeNodeMap().get(optionSchema.getId()).getParent().getData().getId();
			Object questionValue = request.getAnswer().get(questionId);
			if (questionValue == null) {
				return;
			}
			String uniqueQuery = String.format("\"%s\":", optionSchema.getId());
			if (SurveySchema.DataType.number == optionSchema.getAttribute().getDataType()) {
				uniqueQuery += ((Map) questionValue).get(optionSchema.getId());
			}
			else {
				uniqueQuery += "\"" + ((Map) questionValue).get(optionSchema.getId()) + "\"";
			}
			AnswerQuery query = new AnswerQuery();
			query.setProjectId(project.getId());
			query.setValueQuery(uniqueQuery);
			if (answerService.count(query) > 0) {
				String uniqueText = optionSchema.getAttribute().getUniqueText();
				throw new ValidationException(isNotBlank(uniqueText) ? uniqueText : i18n("survey.answer.duplicate"));
			}
		});

		List<SurveySchema> hasQuotaSchemaList = SchemaHelper.findSchemaHasAttribute(project.getSurvey(), "quota");
		if (hasQuotaSchemaList.size() > 0) {
			ProjectQuery query = new ProjectQuery();
			query.setId(request.getProjectId());
			PublicStatisticsView statisticsView = projectStatisticsService.statProject(query);

			hasQuotaSchemaList.forEach(optionSchema -> {
				String questionId = treeNode.getTreeNodeMap().get(optionSchema.getId()).getParent().getData().getId();
				Object questionValue = request.getAnswer().get(questionId);
				if (questionValue == null) {
					return;
				}
				boolean optionNotChecked = ((Map) questionValue).get(optionSchema.getId()) == null;
				if (optionNotChecked) {
					return;
				}
				PublicStatisticsView.QuestionStatistics questionStatistics = statisticsView.getQuestionStatistics()
					.get(questionId);
				int optionSelectedCount = questionStatistics.getOptionStatistics()
					.stream()
					.filter(x -> x.getOptionId().equals(optionSchema.getId()))
					.findFirst()
					.orElse(new PublicStatisticsView.OptionStatistics())
					.getCount();
				Integer quota = optionSchema.getAttribute().getQuota();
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

	private String i18n(String key, Object... args) {
		return messageSource.getMessage(key, args, LocaleContextHolder.getLocale());
	}

}
