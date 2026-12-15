package cn.surveyking.server.impl;

import cn.surveyking.server.core.common.Tuple2;
import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.FieldPermissionType;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.DateUtils;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.PublicAnswerView;
import cn.surveyking.server.domain.dto.PublicQueryRequest;
import cn.surveyking.server.domain.dto.PublicQueryVerifyView;
import cn.surveyking.server.domain.dto.PublicQueryView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.service.AnswerService;
import cn.surveyking.server.service.ProjectService;
import lombok.RequiredArgsConstructor;
import lombok.SneakyThrows;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.stereotype.Component;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import static org.apache.commons.lang3.StringUtils.isBlank;
import static org.apache.commons.lang3.StringUtils.isNotBlank;









@Component
@RequiredArgsConstructor
public class PublicQueryService {

	private final ProjectService projectService;

	private final AnswerService answerService;

	private final WechatAccessGuard wechatAccessGuard;

	private final MessageSource messageSource;

	private final AnswerValidationService answerValidationService;

	@SneakyThrows
	public PublicQueryVerifyView loadQuery(PublicQueryRequest request) {
		Tuple2<ProjectView, ProjectSetting.PublicQuery> projectAndQuery = getProjectAndQueryThenValidate(request, false);

		wechatAccessGuard.requireWechatAccess(projectAndQuery.getFirst());
		SurveySchema schema = buildQueryFormSchema(projectAndQuery.getFirst(), projectAndQuery.getSecond());
		PublicQueryVerifyView view = new PublicQueryVerifyView();
		view.setSchema(schema);
		return view;
	}

	public PublicQueryView getQueryResult(PublicQueryRequest request) {
		Tuple2<ProjectView, ProjectSetting.PublicQuery> projectAndQuery = getProjectAndQueryThenValidate(request, true);
		wechatAccessGuard.requireWechatAccess(projectAndQuery.getFirst());
		SurveySchema schema = buildQueryResultSchema(projectAndQuery.getFirst(), projectAndQuery.getSecond());
		PublicQueryView view = new PublicQueryView();
		view.setSchema(schema);
		List<AnswerView> answers = findAnswerByQuery(request, projectAndQuery);

		LinkedHashMap<String, Integer> fieldPermission = projectAndQuery.getSecond().getFieldPermission();
		view.setFieldPermission(fieldPermission);
		view.setAnswers(answers.stream().map(answer -> {
			filterAnswerByFieldPermission(answer.getAnswer(), fieldPermission);
			PublicAnswerView answerView = new PublicAnswerView();
			answerView.setAnswerId(answer.getId());
			answerView.setAnswer(answer.getAnswer());
			if (FieldPermissionType.visible.equals(fieldPermission.get("examScore"))
					|| FieldPermissionType.editable.equals(fieldPermission.get("examScore"))) {

				answer.getAnswer().put("examScore", Collections.singletonMap("examScore", answer.getExamScore()));
			}
			answerView.setCreateAt(answer.getCreateAt());
			return answerView;
		}).collect(Collectors.toList()));
		return view;
	}

	private Tuple2<ProjectView, ProjectSetting.PublicQuery> getProjectAndQueryThenValidate(PublicQueryRequest request,
			boolean requirePassword) {
		ProjectView project = projectService.getProject(request.getId());

		if (project == null || project.getSetting() == null || project.getSetting().getSubmittedSetting() == null) {
			throw new ErrorCodeException(ErrorCode.QueryNotExist);
		}

		answerValidationService.validateSubmittable(project, false);
		List<ProjectSetting.PublicQuery> queries = project.getSetting().getSubmittedSetting().getPublicQuery();
		if (queries == null || queries.size() == 0) {
			throw new ErrorCodeException(ErrorCode.QueryNotExist);
		}
		ProjectSetting.PublicQuery query = queries.stream().filter(x -> Objects.equals(x.getId(), request.getResultId()))
				.findFirst().orElseThrow(() -> new ErrorCodeException(ErrorCode.QueryNotExist));
		validatePublicQuery(query, request.getAnswer(), requirePassword);
		return new Tuple2<>(project, query);
	}

	@SneakyThrows
	private void validatePublicQuery(ProjectSetting.PublicQuery query, LinkedHashMap answer, boolean requirePassword) {
		if (Boolean.FALSE.equals(query.getEnabled())) {
			throw new ErrorCodeException(ErrorCode.QueryDisabled);
		}
		SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss");
		List<String> linkValidityPeriod = query.getLinkValidityPeriod();
		if (linkValidityPeriod != null && linkValidityPeriod.size() == 2 && !DateUtils.isBetween(new Date(),
				sdf.parse(linkValidityPeriod.get(0)), sdf.parse(linkValidityPeriod.get(1)))) {
			throw new ErrorCodeException(ErrorCode.QueryDisabled);
		}

		if (isNotBlank(query.getPassword()) && (requirePassword || answer != null)) {
			if (answer == null || !answer.containsKey(AppConsts.PUBLIC_QUERY_PASSWORD_FIELD_ID)) {
				throw new ErrorCodeException(ErrorCode.QueryPasswordError);
			}
			Object passwordObj = answer.get(AppConsts.PUBLIC_QUERY_PASSWORD_FIELD_ID);
			if (!(passwordObj instanceof Map)) {
				throw new ErrorCodeException(ErrorCode.QueryPasswordError);
			}
			Object rawPassword = ((Map<?, ?>) passwordObj).get(AppConsts.PUBLIC_QUERY_PASSWORD_FIELD_ID);
			String password = rawPassword instanceof String ? (String) rawPassword : null;
			if (isBlank(password) || !query.getPassword().equals(password.trim())) {
				throw new ErrorCodeException(ErrorCode.QueryPasswordError);
			}
			answer.remove(AppConsts.PUBLIC_QUERY_PASSWORD_FIELD_ID);
		}
	}

	/** 前端支持动态主题(问卷主题/表单主题)切换，动态构建查询表单 */
	private SurveySchema buildQueryFormSchema(ProjectView project, ProjectSetting.PublicQuery query) {
		SurveySchema schema = SurveySchema.builder().id(query.getId()).title(query.getTitle())
				.description(query.getDescription())
				.children(findMatchChildrenInSchema(query.getConditionQuestion(), project))
				.attribute(SurveySchema.Attribute.builder().submitButton(i18n("survey.query.submit")).build()).build();

		if (isNotBlank(query.getPassword())) {

			SurveySchema passwordSchema = SurveySchema.builder().id(AppConsts.PUBLIC_QUERY_PASSWORD_FIELD_ID)
					.title(i18n("survey.password.title")).type(SurveySchema.QuestionType.FillBlank)
					.attribute(SurveySchema.Attribute.builder().required(true).build()).build();
			passwordSchema.setChildren(Collections
					.singletonList(SurveySchema.builder().id(AppConsts.PUBLIC_QUERY_PASSWORD_FIELD_ID).build()));
			schema.getChildren().add(passwordSchema);
		}
		return schema;
	}

	private List<SurveySchema> findMatchChildrenInSchema(String conditionQuestion, ProjectView project) {
		if (isBlank(conditionQuestion)) {
			return new ArrayList<>();
		}
		Pattern condPattern = Pattern.compile("#\\{(.*?)\\}");
		Matcher m = condPattern.matcher(conditionQuestion);
		List<String> conditionIds = new ArrayList<>();
		while (m.find()) {
			String qId = m.group(1);
			conditionIds.add(qId);
		}
		return SchemaHelper.flatSurveySchema(project.getSurvey()).stream()
				.filter(qSchema -> conditionIds.contains(qSchema.getId())).collect(Collectors.toList());
	}

	/** 根据配置的字段权限信息来过滤要查询的字段 */
	private SurveySchema buildQueryResultSchema(ProjectView project, ProjectSetting.PublicQuery query) {
		SurveySchema schema = project.getSurvey().deepCopy();
		SchemaHelper.updateSchemaByPermission(query.getFieldPermission(), schema);
		if (query.getFieldPermission().values().contains(FieldPermissionType.editable)) {
			schema.setAttribute(
					SurveySchema.Attribute.builder().submitButton(i18n("survey.edit.submit")).suffix(null).build());
		}
		else {
			schema.setAttribute(null);
		}
		if (ProjectModeEnum.exam.equals(project.getMode())) {
			schema.getChildren().add(SurveySchema.builder().id("examScore").title(i18n("survey.score.title"))
					.type(SurveySchema.QuestionType.FillBlank)
					.attribute(SurveySchema.Attribute.builder().readOnly(true).build())
					.children(Collections.singletonList(SurveySchema.builder().id("examScore").build())).build());
		}

		SchemaHelper.ignoreAttributes(schema, "finishRule", "visibleRule", "jumpRule");
		return schema;
	}

	private List<AnswerView> findAnswerByQuery(PublicQueryRequest request,
			Tuple2<ProjectView, ProjectSetting.PublicQuery> projectAndQuery) {
		ProjectView projectView = projectAndQuery.getFirst();
		List<SurveySchema> conditionSchemaList = findMatchChildrenInSchema(
				projectAndQuery.getSecond().getConditionQuestion(), projectAndQuery.getFirst());
		Map<String, String> queryParams = request.getQuery() == null ? Collections.emptyMap() : request.getQuery();
		if (conditionSchemaList.isEmpty() && queryParams.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.QueryResultNotExist);
		}
		SchemaHelper.TreeNode treeNode = SchemaHelper.SurveySchema2TreeNode(projectView.getSurvey());
		LinkedHashMap<String, Map> queryFormValues = buildFormValuesFromQueryParameter(treeNode, queryParams);
		if (request.getAnswer() != null) {
			LinkedHashMap<String, Map> formValues = queryFormValues;
			request.getAnswer().forEach((k, v) -> {
				if (k instanceof String && v instanceof Map) {
					formValues.put((String) k, (Map) v);
				}
			});
		}
		if (!conditionSchemaList.isEmpty()) {
			LinkedHashMap<String, Map> allowedValues = new LinkedHashMap<>();
			for (SurveySchema cond : conditionSchemaList) {
				Map provided = queryFormValues.get(cond.getId());
				if (provided == null || provided.isEmpty()) {
					throw new ErrorCodeException(ErrorCode.QueryResultNotExist);
				}
				allowedValues.put(cond.getId(), provided);
			}
			queryFormValues = allowedValues;
		}
		if (queryFormValues.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.QueryResultNotExist);
		}

		List<String> likeConditions = new ArrayList<>();
		Map<String, Map.Entry<String, String>> exactExpected = new LinkedHashMap<>();
		for (Map.Entry<String, Map> entry : queryFormValues.entrySet()) {
			SchemaHelper.TreeNode qNode = treeNode.getTreeNodeMap().get(entry.getKey());
			String condition = buildLikeQueryConditionOfQuestion(qNode, entry.getValue(), exactExpected);
			likeConditions.add(condition);
		}
		List<AnswerView> candidates = answerService.listByProjectAndLikeConditions(projectView.getId(), likeConditions);
		List<AnswerView> matched = candidates.stream()
				.filter(candidate -> matchesExactQueryValues(candidate, exactExpected)).collect(Collectors.toList());
		if (matched.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.QueryResultNotExist);
		}

		return matched;
	}

	private boolean matchesExactQueryValues(AnswerView candidate,
			Map<String, Map.Entry<String, String>> exactExpected) {
		if (candidate == null || candidate.getAnswer() == null) {
			return false;
		}
		for (Map.Entry<String, Map.Entry<String, String>> expected : exactExpected.entrySet()) {
			Object qVal = candidate.getAnswer().get(expected.getKey());
			if (!(qVal instanceof Map)) {
				return false;
			}
			Object actualVal = ((Map<?, ?>) qVal).get(expected.getValue().getKey());
			if (actualVal == null || !expected.getValue().getValue().equals(String.valueOf(actualVal))) {
				return false;
			}
		}
		return true;
	}

	/** 通过查询参数里面构建 form values */
	private LinkedHashMap buildFormValuesFromQueryParameter(SchemaHelper.TreeNode surveySchemaTreeNode,
			Map<String, String> query) {
		LinkedHashMap<String, Map> formValues = new LinkedHashMap<>();
		query.forEach((id, value) -> {
			SchemaHelper.TreeNode findNode = surveySchemaTreeNode.getTreeNodeMap().get(id);
			if (findNode == null || findNode.getParent() == null || findNode.getParent().getData() == null) {
				return;
			}
			String questionId = findNode.getParent().getData().getId();
			Map questionValueMap = formValues.computeIfAbsent(questionId, k -> new HashMap<>());
			questionValueMap.put(id, value);
		});
		return formValues;
	}

	/** 通过问题答案手动构建like 查询（转义 JSON 字符串并拒绝空值） */
	private String buildLikeQueryConditionOfQuestion(SchemaHelper.TreeNode qNode, Map qValueObj,
			Map<String, Map.Entry<String, String>> exactExpected) {
		if (qNode == null || qNode.getData() == null || qNode.getData().getChildren() == null
				|| qNode.getData().getChildren().isEmpty() || qValueObj == null) {
			throw new ErrorCodeException(ErrorCode.QueryResultNotExist);
		}
		SurveySchema optionSchema = qNode.getData().getChildren().get(0);
		String optionId = optionSchema.getId();
		Object optionValue = qValueObj.get(optionId);
		if (optionValue == null || isBlank(optionValue.toString())) {
			throw new ErrorCodeException(ErrorCode.QueryResultNotExist);
		}
		String rawValue = optionValue.toString();
		exactExpected.put(qNode.getData().getId(), new java.util.AbstractMap.SimpleEntry<>(optionId, rawValue));
		String value = rawValue;
		if (optionSchema.getAttribute() == null
				|| !SurveySchema.DataType.number.equals(optionSchema.getAttribute().getDataType())) {
			value = "\"" + rawValue.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
		}
		return String.format("{\"%s\":%s}", optionId, value);
	}

	/** 根据字段权限配置过滤结果集，过滤掉隐藏题的答案 */
	private void filterAnswerByFieldPermission(LinkedHashMap answer, LinkedHashMap<String, Integer> fieldPermission) {
		fieldPermission.entrySet().forEach(entry -> {
			String qId = entry.getKey();
			Integer permission = entry.getValue();
			if (FieldPermissionType.hidden == permission) {
				answer.remove(qId);
			}
		});
	}
	private String i18n(String key, Object... args) {
		return messageSource.getMessage(key, args, LocaleContextHolder.getLocale());
	}

}
