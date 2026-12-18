package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.security.AuthenticationCookieService;
import cn.surveyking.server.core.security.CookieSigner;
import cn.surveyking.server.core.uitls.ContextHelper;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.domain.mapper.ProjectViewMapper;
import cn.surveyking.server.domain.model.Answer;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Component
@RequiredArgsConstructor
@Slf4j
public class RandomSurveyProcessor {

	private final RepoServiceImpl repoService;

	private final AnswerServiceImpl answerService;

	private final ProjectViewMapper projectViewMapper;

	private final CookieSigner cookieSigner;

	private final AuthenticationCookieService authenticationCookieService;

	/** 处理随机问题逻辑，包括随机问题和错题练习 */
	public void processRandomSurvey(ProjectView project, PublicProjectView projectView) {
		if (ProjectModeEnum.exam != project.getMode()) {
			return;
		}

		SurveySchema source = project.getSurvey();
		boolean hasRandomInSchema = containsRandomSurveyNode(source);
		List<ProjectSetting.RandomSurveyCondition> randomConditions = project.getSetting() != null
				&& project.getSetting().getExamSetting() != null
				? project.getSetting().getExamSetting().getRandomSurvey() : null;
		boolean hasRandomCondition = randomConditions != null && !randomConditions.isEmpty();
		if (!hasRandomInSchema && !hasRandomCondition) {
			return;
		}
		if (loadSchemaFromExistingAnswer(project, projectView) != null) {
			return;
		}

		boolean shouldSaveRandomSchema = false;

		if (hasRandomInSchema && processRandomSurveyInSchema(source, projectView)) {
			shouldSaveRandomSchema = true;
		}

		if (hasRandomCondition && processRandomQuestionSelection(project, projectView,
				projectView.getSurvey() != null ? projectView.getSurvey() : source)) {
			shouldSaveRandomSchema = true;
		}

		if (shouldSaveRandomSchema && projectView.getSurvey() != null) {
			saveRandomSchemaToAnswer(project, projectView.getSurvey(), projectView);
		}
	}

	/** 处理编辑器中的RandomSurvey题型；返回 true if RandomSurvey was processed, false otherwise */
	private boolean processRandomSurveyInSchema(SurveySchema source, PublicProjectView projectView) {
		if (source != null && !CollectionUtils.isEmpty(source.getChildren())) {
			List<SurveySchema> processedChildren = processRandomSurveyInChildren(source.getChildren());
			if (!processedChildren.equals(source.getChildren())) {
				SurveySchema updatedSource = SurveySchema.builder()
					.id(source.getId())
					.children(processedChildren)
					.title(source.getTitle())
					.attribute(source.getAttribute())
					.description(source.getDescription())
					.build();
				projectView.setSurvey(updatedSource);
				return true;
			}
		}
		return false;
	}

	/** 处理随机问题选择；返回 true if random question selection was processed, false otherwise */
	private boolean processRandomQuestionSelection(ProjectView project, PublicProjectView projectView,
			SurveySchema source) {
		List<ProjectSetting.RandomSurveyCondition> randomSurveyCondition = project.getSetting()
			.getExamSetting()
			.getRandomSurvey();

		if (randomSurveyCondition == null || randomSurveyCondition.isEmpty()) {
			return false;
		}

		SurveySchema existingSchema = loadSchemaFromExistingAnswer(project, projectView);
		if (existingSchema != null) {
			return false;
		}

		List<SurveySchema> selectedQuestions = selectQuestionsFromRepo(source, randomSurveyCondition);

		if (!selectedQuestions.isEmpty()) {
			SurveySchema randomSchema = buildRandomSchema(source, selectedQuestions, projectView);
			projectView.setSurvey(randomSchema);
			return true;
		}

		return false;
	}

	/** 从已有答案中加载schema */
	private SurveySchema loadSchemaFromExistingAnswer(ProjectView project, PublicProjectView projectView) {
		String cookieName = AppConsts.COOKIE_RANDOM_PROJECT_PREFIX + project.getId();
		String rawCookie = ContextHelper.getCookie(cookieName);

		if (rawCookie == null) {
			return null;
		}
		String answerId = cookieSigner.verify("random", project.getId(), rawCookie).orElse(null);
		if (answerId == null) {
			expireCookie(cookieName);
			return null;
		}

		try {
			Answer answer = answerService.getById(answerId);

			if (answer != null && Objects.equals(project.getId(), answer.getProjectId())
					&& answer.getSurvey() != null) {
				if (StringUtils.hasText(answer.getCreateBy())
						&& !Objects.equals(answer.getCreateBy(), SecurityContextUtils.getUserId())) {
					return null;
				}
				projectView.setSurvey(answer.getSurvey());
				projectView.setTempAnswer(answer.getTempAnswer());
				return answer.getSurvey();
			}
		}
		catch (Exception e) {
			log.warn("Failed to load existing answer schema for project {}: {}", project.getId(), e.getMessage());
		}

		return null;
	}

	private void expireCookie(String cookieName) {
		HttpServletResponse response = ContextHelper.getCurrentHttpResponse();
		if (response == null) {
			return;
		}
		ResponseCookie cookie = ResponseCookie.from(cookieName, "")
			.path("/")
			.httpOnly(true)
			.sameSite("Lax")
			.secure(isSecureRequest())
			.maxAge(0)
			.build();
		response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
	}

	private boolean isSecureRequest() {
		HttpServletRequest request = ContextHelper.getCurrentHttpRequest();
		return request != null && authenticationCookieService.isSecure(request);
	}

	/** 从题库中选择题目 */
	private List<SurveySchema> selectQuestionsFromRepo(SurveySchema source,
			List<ProjectSetting.RandomSurveyCondition> randomSurveyCondition) {
		List<SurveySchema> picked = repoService.pickQuestionFromRepo(randomSurveyCondition);
		List<SurveySchema> questionSchemaList = picked != null ? picked : Collections.emptyList();

		if (source != null && !CollectionUtils.isEmpty(source.getChildren())) {
			questionSchemaList = Stream.concat(source.getChildren().stream(), questionSchemaList.stream())
				.collect(Collectors.toList());
		}

		return questionSchemaList;
	}

	/** 构建随机问卷结构 */
	private SurveySchema buildRandomSchema(SurveySchema source, List<SurveySchema> questionSchemaList,
			PublicProjectView projectView) {
		SurveySchema randomSchema = SurveySchema.builder()
			.id(source.getId())
			.children(questionSchemaList)
			.title(source.getTitle())
			.attribute(source.getAttribute())
			.description(source.getDescription())
			.build();

		if (shouldRandomizeOrder(projectView)) {
			projectViewMapper.randomSchemaOrder(randomSchema);
		}

		return randomSchema;
	}

	/** 检查是否需要随机化问题顺序 */
	private boolean shouldRandomizeOrder(PublicProjectView projectView) {
		return ProjectModeEnum.exam.equals(projectView.getMode()) && projectView.getSetting() != null
				&& projectView.getSetting().getExamSetting() != null
				&& Boolean.TRUE.equals(projectView.getSetting().getExamSetting().getRandomOrder());
	}

	/** 保存随机问卷到答案表并设置Cookie */
	private void saveRandomSchemaToAnswer(ProjectView project, SurveySchema randomSchema,
			PublicProjectView projectView) {
		projectView.setSurvey(randomSchema);

		try {
			AnswerView answerView = answerService.createRandomDraft(project.getId(), randomSchema);

			String cookieName = AppConsts.COOKIE_RANDOM_PROJECT_PREFIX + project.getId();
			String signedValue = cookieSigner.sign("random", project.getId(), answerView.getId());
			ResponseCookie cookie = ResponseCookie.from(cookieName, signedValue)
				.path("/")
				.httpOnly(true)
				.sameSite("Lax")
				.secure(isSecureRequest())
				.maxAge(Duration.ofDays(7))
				.build();
			HttpServletResponse response = ContextHelper.getCurrentHttpResponse();
			if (response != null) {
				response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
			}

		}
		catch (Exception e) {
			log.error("Failed to save random schema to answer for project {}: {}", project.getId(), e.getMessage());
		}
	}

	private boolean containsRandomSurveyNode(SurveySchema schema) {
		if (schema == null) {
			return false;
		}
		if (SurveySchema.QuestionType.RandomSurvey.equals(schema.getType())) {
			return true;
		}
		if (schema.getChildren() != null) {
			for (SurveySchema child : schema.getChildren()) {
				if (containsRandomSurveyNode(child)) {
					return true;
				}
			}
		}
		return false;
	}

	/** 递归处理Schema中的RandomSurvey题型；返回 处理后的children列表 */
	private List<SurveySchema> processRandomSurveyInChildren(List<SurveySchema> children) {
		List<SurveySchema> result = new ArrayList<>();

		for (SurveySchema child : children) {
			if (SurveySchema.QuestionType.RandomSurvey.equals(child.getType())) {

				List<SurveySchema> randomQuestions = processSingleRandomSurvey(child);
				result.addAll(randomQuestions);
			}
			else {

				if (!CollectionUtils.isEmpty(child.getChildren())) {
					List<SurveySchema> processedChildren = processRandomSurveyInChildren(child.getChildren());
					if (!processedChildren.equals(child.getChildren())) {

						SurveySchema newChild = SurveySchema.builder()
							.id(child.getId())
							.type(child.getType())
							.title(child.getTitle())
							.description(child.getDescription())
							.attribute(child.getAttribute())
							.children(processedChildren)
							.build();
						result.add(newChild);
					}
					else {
						result.add(child);
					}
				}
				else {
					result.add(child);
				}
			}
		}

		return result;
	}

	/** 处理单个RandomSurvey题型，根据其配置的抽题规则选择对应的问题；返回 随机选择的问题列表 */
	private List<SurveySchema> processSingleRandomSurvey(SurveySchema randomSurveySchema) {
		try {

			SurveySchema.Attribute attributeObj = randomSurveySchema.getAttribute();
			if (attributeObj == null) {
				return Collections.emptyList();
			}

			List<ProjectSetting.RandomSurveyCondition> conditions = attributeObj.getRandomSurvey();
			if (CollectionUtils.isEmpty(conditions)) {
				return Collections.emptyList();
			}

			List<SurveySchema> selectedQuestions = repoService.pickQuestionFromRepo(conditions);
			return selectedQuestions != null ? selectedQuestions : Collections.emptyList();

		}
		catch (Exception e) {
			log.error("处理RandomSurvey题型时发生错误：{}", e.getMessage(), e);
			return Collections.emptyList();
		}
	}

}
