package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.PublicAttemptRequest;
import cn.surveyking.server.domain.dto.PublicAttemptView;
import cn.surveyking.server.domain.dto.PublicDictRequest;
import cn.surveyking.server.domain.dto.PublicDictView;
import cn.surveyking.server.domain.dto.PublicExamRequest;
import cn.surveyking.server.domain.dto.PublicExamResult;
import cn.surveyking.server.domain.dto.PublicLinkRequest;
import cn.surveyking.server.domain.dto.PublicLinkResult;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.CommDictItem;
import cn.surveyking.server.service.AnonymousIdentityService;
import cn.surveyking.server.service.ProjectService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import tools.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.SneakyThrows;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

import static org.apache.commons.lang3.StringUtils.isBlank;
import static org.apache.commons.lang3.StringUtils.isNotBlank;










@Component
@RequiredArgsConstructor
public class PublicSurveyExtrasService {

	private static final String ANSWER_MODE_UPLOAD = "upload";

	private static final String ANSWER_MODE_TEXT = "text";

	private static final String ANSWER_MODE_CHOICE = "choice";

	private final ProjectService projectService;


	private final AnswerServiceImpl answerService;

	private final DictItemServiceImpl dictItemService;

	private final ExamControlService examControlService;

	private final WechatAccessGuard wechatAccessGuard;

	private final AnswerLookup answerLookup;

	private final ObjectMapper objectMapper;


	private final AnonymousIdentityService anonymousIdentityService;

	/** 成绩查询页面获取成绩信息 */
	public PublicExamResult loadExamResult(PublicExamRequest request) {
		ProjectView project = projectService.getProject(request.getId());


		if (project == null) {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound);
		}
		AnswerView answerView = answerLookup.getAnswerForProject(project.getId(), request.getAnswerId(),
				Boolean.TRUE.equals(project.getSetting().getSubmittedSetting().getRankVisible()));
		ProjectSetting.SubmittedSetting submittedSetting = project.getSetting().getSubmittedSetting();
		ProjectSetting.ExamSetting examSetting = project.getSetting().getExamSetting();
		PublicExamResult result = new PublicExamResult();
		result.setName(project.getName());

		result.setAnswererName(answerView.getAnswererName());


		if (Boolean.TRUE.equals(submittedSetting.getAnswerAnalysis()) && examControlService.examFinished(examSetting)) {
			result.setAnswer(answerView.getAnswer());
			result.setSchema(project.getSurvey());
			result.setExamInfo(answerView.getExamInfo());
		}



		if (Boolean.TRUE.equals(submittedSetting.getTranscriptVisible())
				&& !AnswerGradeServiceImpl.GRADE_PENDING.equals(answerView.getGradeStatus())) {
			result.setExamScore(answerView.getExamScore());
		}

		if (Boolean.TRUE.equals(submittedSetting.getRankVisible())) {
			result.setRank(answerView.getRank());
		}

		if (answerView.getSurvey() != null) {



			if (containsCorrectAnswer(answerView.getSurvey())) {
				result.setSchema(answerView.getSurvey());
			}
		}
		result.setMetaInfo(answerView.getMetaInfo());
		result.setFileQuestions(collectFileQuestions(result.getSchema(), result.getAnswer()));
		return result;
	}

	/** 成绩单里的文件资料题：只留有作答内容的题，不计分也不进答对答错统计 */
	private List<PublicExamResult.FileQuestion> collectFileQuestions(SurveySchema schema, Map<?, ?> answer) {
		if (schema == null || answer == null) {
			return Collections.emptyList();
		}
		List<PublicExamResult.FileQuestion> questions = new ArrayList<>();
		for (SurveySchema question : SchemaHelper.flatSurveySchemaWithFile(schema)) {
			if (!SurveySchema.QuestionType.File.equals(question.getType())) {
				continue;
			}
			PublicExamResult.FileQuestion view = toFileQuestion(question, answer.get(question.getId()));
			if (view != null) {
				questions.add(view);
			}
		}
		return questions;
	}

	/** 一道文件资料题转成成绩单结构：上传 / 文本 / 选项分别取值；没有作答内容返回 null */
	private PublicExamResult.FileQuestion toFileQuestion(SurveySchema question, Object value) {
		Map<?, ?> answers = asAnswerValueMap(value);
		SurveySchema.Attribute attribute = question.getAttribute() == null ? new SurveySchema.Attribute()
				: question.getAttribute();
		String answerMode = resolveAnswerMode(attribute, answers);
		PublicExamResult.FileQuestion view = new PublicExamResult.FileQuestion();
		view.setId(question.getId());
		view.setTitle(question.getTitle());
		view.setFileTitle(attribute.getFileTitle());
		view.setAnswerMode(answerMode);
		if (ANSWER_MODE_UPLOAD.equals(answerMode)) {
			List<String> fileIds = collectFileIds(answers);
			if (fileIds.isEmpty()) {
				return null;
			}
			view.setFileIds(fileIds);
			return view;
		}
		if (ANSWER_MODE_TEXT.equals(answerMode)) {
			String text = collectText(answers);
			if (isBlank(text)) {
				return null;
			}
			view.setText(text);
			return view;
		}
		if (ANSWER_MODE_CHOICE.equals(answerMode)) {
			List<PublicExamResult.FileOption> options = buildFileOptions(question, answers);
			if (options.stream().noneMatch(option -> Boolean.TRUE.equals(option.getSelected()))) {
				return null;
			}
			view.setOptions(options);
			return view;
		}
		return null;
	}

	/** 作答方式：显式配置的 upload/text/choice 优先，未配置时按答案形态判断 */
	private String resolveAnswerMode(SurveySchema.Attribute attribute, Map<?, ?> answers) {
		String answerMode = attribute.getAnswerMode();
		if (ANSWER_MODE_UPLOAD.equals(answerMode) || ANSWER_MODE_TEXT.equals(answerMode)
				|| ANSWER_MODE_CHOICE.equals(answerMode)) {
			return answerMode;
		}
		if (answers.isEmpty()) {
			return "";
		}
		if (answers.values().stream().anyMatch(value -> value instanceof Collection)) {
			return ANSWER_MODE_UPLOAD;
		}
		if (answers.values().stream().anyMatch(Boolean.TRUE::equals)) {
			return ANSWER_MODE_CHOICE;
		}
		return ANSWER_MODE_TEXT;
	}

	/** 文件题的答案统一成 { 空位/选项 id: 值 } 形态：历史数据可能直接存一段文本 */
	private Map<?, ?> asAnswerValueMap(Object value) {
		if (value instanceof Map) {
			return (Map<?, ?>) value;
		}
		if (value instanceof CharSequence text && isNotBlank(text)) {
			return Collections.singletonMap("", text);
		}
		return Collections.emptyMap();
	}

	/** 上传作答的文件 id：与 Upload 题一致，空位下挂一个文件 id 列表 */
	private List<String> collectFileIds(Map<?, ?> answers) {
		List<String> fileIds = new ArrayList<>();
		for (Object value : answers.values()) {
			if (value instanceof Collection) {
				((Collection<?>) value).stream().filter(Objects::nonNull).map(Object::toString)
						.filter(StringUtils::isNotBlank).forEach(fileIds::add);
			}
			else if (value != null && isNotBlank(value.toString())) {
				fileIds.add(value.toString());
			}
		}
		return fileIds;
	}

	/** 文本作答的内容：一个空位就是一段文本，多个空位按换行拼接 */
	private String collectText(Map<?, ?> answers) {
		return answers.values().stream().filter(Objects::nonNull).map(Object::toString)
				.filter(StringUtils::isNotBlank).collect(Collectors.joining("\n")).trim();
	}

	/** 文件题选项来自 schema.dataSource，历史数据可能落在子节点；answer 里出现 key 即选中 */
	private List<PublicExamResult.FileOption> buildFileOptions(SurveySchema question, Map<?, ?> answers) {
		List<PublicExamResult.FileOption> options = new ArrayList<>();
		if (question.getDataSource() != null) {
			question.getDataSource().forEach(
					dataSource -> options.add(fileOption(dataSource.getValue(), dataSource.getLabel(), answers)));
		}
		if (options.isEmpty() && question.getChildren() != null) {
			question.getChildren().stream().filter(child -> isNotBlank(child.getTitle()))
					.forEach(child -> options.add(fileOption(child.getId(), child.getTitle(), answers)));
		}
		return options;
	}

	/** 单个文件题选项：value 是答案里的 key */
	private PublicExamResult.FileOption fileOption(String value, String label, Map<?, ?> answers) {
		PublicExamResult.FileOption option = new PublicExamResult.FileOption();
		option.setValue(value);
		option.setLabel(label);
		option.setSelected(answers.containsKey(value));
		return option;
	}

	/** 递归检查一份 schema 里是否还带着正确答案 */
	private boolean containsCorrectAnswer(SurveySchema schema) {
		if (schema == null || schema.getChildren() == null) {
			return false;
		}
		for (SurveySchema child : schema.getChildren()) {
			if (child.getAttribute() != null && child.getAttribute().getExamCorrectAnswer() != null) {
				return true;
			}
			if (containsCorrectAnswer(child)) {
				return true;
			}
		}
		return false;
	}



	/** 当前浏览器/登录用户在这份试卷上的历次已提交答卷（按时间倒序） */
	public List<PublicAttemptView> listPublicAttempts(PublicAttemptRequest request) {
		if (request == null || isBlank(request.getProjectId())) {
			return Collections.emptyList();
		}
		boolean authenticated = SecurityContextUtils.isAuthenticated();
		String userId = authenticated ? SecurityContextUtils.getUserId() : null;
		String subjectId = authenticated ? null : anonymousIdentityService.currentSubjectId();
		if (isBlank(userId) && isBlank(subjectId)) {
			return Collections.emptyList();
		}
		com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<Answer> wrapper = Wrappers
				.<Answer>lambdaQuery().eq(Answer::getProjectId, request.getProjectId()).eq(Answer::getTempSave, 1)
				.isNotNull(Answer::getAnswer);
		if (isNotBlank(subjectId)) {
			wrapper.eq(Answer::getAnonymousSubjectId, subjectId).eq(Answer::getIsAnonymous, true);
		}
		else {
			wrapper.eq(Answer::getCreateBy, userId).eq(Answer::getIsAnonymous, false);
		}
		return answerService.list(wrapper.orderByDesc(Answer::getCreateAt)).stream().map(answer -> {
			PublicAttemptView view = new PublicAttemptView();
			view.setAnswerId(answer.getId());

			view.setExamScore(AnswerGradeServiceImpl.GRADE_PENDING.equals(answer.getGradeStatus()) ? null
					: answer.getExamScore());
			view.setCreateAt(answer.getCreateAt() == null ? null : answer.getCreateAt().getTime());
			return view;
		}).collect(Collectors.toList());
	}

	public List<PublicDictView> loadDict(PublicDictRequest request) {
		int limit = Math.min(Math.max(request.getLimit() != null ? request.getLimit() : 50, 1), 100);
		return dictItemService
				.list(Wrappers.<CommDictItem>lambdaQuery().eq(CommDictItem::getDictCode, request.getDictCode())
						.eq(request.getCascaderLevel() != null, CommDictItem::getItemLevel, request.getCascaderLevel())
						.eq(request.getParentValue() != null, CommDictItem::getParentItemValue,
								request.getParentValue())
						.and(isNotBlank(request.getSearch()),
								i -> i.like(CommDictItem::getItemName, request.getSearch()).or()
										.like(CommDictItem::getItemValue, request.getSearch()))
						.last("limit " + limit))
				.stream().map(x -> {
					PublicDictView view = new PublicDictView();
					view.setLabel(x.getItemName());
					view.setValue(x.getItemValue());
					return view;
				}).collect(Collectors.toList());
	}

	public PublicLinkResult loadLinkResult(PublicLinkRequest request) {
		PublicLinkResult result = new PublicLinkResult();
		ProjectView projectView = projectService.getProject(request.getProjectId());
		if (projectView == null) {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound);
		}
		wechatAccessGuard.requireWechatAccess(projectView);
		SurveySchema currentQuestionSchema = SchemaHelper.flatSurveySchema(projectView.getSurvey()).stream()
				.filter(x -> x.getId().equals(request.getQuestionId())).findFirst().orElseGet(() -> {
					SurveySchema surveySchema = new SurveySchema();
					surveySchema.setChildren(new ArrayList<>());
					return surveySchema;
				});

		List<SurveySchema.LinkSurvey> linkSurveys = currentQuestionSchema.getChildren().stream()
				.filter(x -> request.getOptionId().equals(x.getId())).findFirst().orElseGet(SurveySchema::new)
				.getLinkSurveys();
		if (linkSurveys == null) {
			throw new ErrorCodeException(ErrorCode.LinkConditionNotFound);
		}
		LinkedHashMap<String, Map<String, Object>> fillAnswer = new LinkedHashMap<>();
		result.setAnswer(fillAnswer);
		for (SurveySchema.LinkSurvey linkSurvey : linkSurveys) {
			Answer answer = answerService
					.getOne(Wrappers.<Answer>lambdaQuery().eq(Answer::getProjectId, linkSurvey.getLinkSurveyId())
							.like(Answer::getAnswer, buildLinkLikeCondition(linkSurvey, request.getValue()))
							.orderByDesc(Answer::getCreateAt).last("limit 1"));
			fillLinkFieldAndAnswer(answer != null ? answer.getAnswer() : null, linkSurvey.getLinkFields(), fillAnswer);
		}

		return result;
	}

	@SneakyThrows
	private String buildLinkLikeCondition(SurveySchema.LinkSurvey linkSurvey, Object value) {
		Map<String, Object> optionValue = new HashMap<>();
		optionValue.put(linkSurvey.getLinkOptionId(), value);


		return StringUtils.substringBetween(objectMapper.writeValueAsString(optionValue), "{", "}");
	}

	private void fillLinkFieldAndAnswer(LinkedHashMap answer, List<SurveySchema.LinkField> linkFields,
			LinkedHashMap<String, Map<String, Object>> fillAnswer) {
		for (SurveySchema.LinkField linkField : linkFields) {
			Map<String, Object> questionValueMap = fillAnswer.computeIfAbsent(linkField.getFillQuestionId(),
					(k) -> new HashMap<>());
			if (answer == null) {
				continue;
			}
			Map<String, Object> linkQuestionValue = (Map<String, Object>) answer.get(linkField.getLinkQuestionId());
			if (linkQuestionValue == null) {
				continue;
			}
			questionValueMap.put(linkField.getFillOptionId(), linkQuestionValue.get(linkField.getLinkOptionId()));
		}
	}

}
