package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.ExamExerciseTypeEnum;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.AnswerQuery;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.ExerciseProjectTemplate;
import cn.surveyking.server.domain.dto.ProjectQuery;
import cn.surveyking.server.domain.dto.ProjectSessionView;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.PublicProjectView;
import cn.surveyking.server.domain.dto.PublicQuestionOutline;
import cn.surveyking.server.domain.dto.PublicQuestionRequest;
import cn.surveyking.server.domain.dto.RepoView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.mapper.ProjectViewMapper;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.ProjectPartner;
import cn.surveyking.server.domain.model.Template;
import cn.surveyking.server.domain.model.UserBook;
import cn.surveyking.server.mapper.ProjectPartnerMapper;
import cn.surveyking.server.service.ClassResourceService;
import cn.surveyking.server.service.ProjectService;
import cn.surveyking.server.service.ProjectSessionService;
import cn.surveyking.server.service.RepoPartnerService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;









@Component
@Transactional
@RequiredArgsConstructor
public class PublicProjectLoader {

	private final ProjectService projectService;

	private final ProjectSessionService projectSessionService;


	private final cn.surveyking.server.service.ProjectPartnerService projectPartnerService;

	private final ProjectViewMapper projectViewMapper;


	private final AnswerServiceImpl answerService;

	private final RepoServiceImpl repoService;

	private final RepoPartnerService repoPartnerService;

	private final TemplateServiceImpl templateService;

	private final UserBookServiceImpl userBookService;

	private final RandomSurveyProcessor randomSurveyProcessor;

	private final WechatAccessGuard wechatAccessGuard;

	private final LoginFormValidator loginFormValidator;

	private final ProjectAnswerValidator projectAnswerValidator;

	private final ClassResourceService classResourceService;

	private final AnswerLookup answerLookup;

	private final AnswerValidationService answerValidationService;


	private final ProjectPartnerMapper projectPartnerMapper;

	private final MessageSource messageSource;

	private final ExamControlService examControlService;

	/** answerService 如果需要验证密码，则只有密码输入正确之后才开始加载 schema */
	public PublicProjectView loadProject(ProjectQuery query) {
		ProjectView project = projectService.getProject(query.getId());
		if (project == null) {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound);
		}
		PublicProjectView projectView = projectViewMapper.toPublicProjectView(project);
		applySession(projectView, query);
		if (StringUtils.isNotBlank(query.getClassToken())) {

			projectView.setClassId(classResourceService.resolveShareToken(project.getId(), query.getClassToken()));
		}
		if (wechatAccessGuard.wechatAccessRequired(project)) {
			projectView.setSurvey(null);
			projectView.setWechatAuthorizationRequired(
					wechatAccessGuard.isWechatOfficialEnabled() && wechatAccessGuard.isWechatRequest());
			projectView.setIsAuthenticated(SecurityContextUtils.isAuthenticated());
			return projectView;
		}
		SurveySchema loginFormSchema = null;

		if (query.getRepoId() != null) {
			classResourceService.assertStudentCanAccessRepo(query.getRepoId());
			RepoView repo = repoService.getRpo(query.getRepoId());
			boolean classOrScheduleAuthorized = classResourceService
					.resolveForStudentRepo(query.getRepoId(), SecurityContextUtils.getUserId()) != null;
			if (repo == null || (!Boolean.TRUE.equals(repo.getIsPractice()) && !classOrScheduleAuthorized)) {
				throw new AccessDeniedException("无权限访问该题库练习");
			}
			if (!repoPartnerService.hasPracticePermission(query.getRepoId(), SecurityContextUtils.getUserId())) {
				throw new AccessDeniedException("无权限访问该题库练习");
			}
			Answer answer = answerService.getOne(Wrappers.<Answer>lambdaQuery()
					.eq(StringUtils.isNotBlank(query.getAnswerId()), Answer::getId, query.getAnswerId())
					.eq(Answer::getCreateBy, SecurityContextUtils.getUserId())
					.eq(StringUtils.isBlank(query.getAnswerId()), Answer::getTempSave, 0)
					.eq(StringUtils.isBlank(query.getAnswerId()), Answer::getRepoId, query.getRepoId())
					.eq(StringUtils.isBlank(query.getAnswerId()), Answer::getExamExerciseType,
							query.getExamExerciseType())
					.last("limit 1"));
			if (answer != null) {
				projectView.setAnswerId(answer.getId());
				projectView.setAnswer(Optional.ofNullable(answer.getAnswer()).orElse(answer.getTempAnswer()));

				projectView.setExamInfo(answer.getExamInfo());
				if (answer.getSurvey() != null) {
					projectView.setSurvey(answer.getSurvey());
				}
			}
			else {


				List<SurveySchema> questionList = new ArrayList<>();
				if (query.getExamExerciseType() == ExamExerciseTypeEnum.O
						|| query.getExamExerciseType() == ExamExerciseTypeEnum.R) {
					questionList = templateService.list(Wrappers.<Template>lambdaQuery().select(Template::getId)
							.eq(Template::getRepoId, query.getRepoId())).stream().map(t -> {
								SurveySchema question = new SurveySchema();
								question.setId(t.getId());
								return question;
							}).collect(Collectors.toList());
				}
				if (query.getExamExerciseType() == ExamExerciseTypeEnum.R) {
					Collections.shuffle(questionList);
				}
				if (query.getExamExerciseType() == ExamExerciseTypeEnum.W) {
					questionList = userBookService.list(Wrappers.<UserBook>lambdaQuery().select(UserBook::getTemplateId)
							.eq(UserBook::getRepoId, query.getRepoId())
							.eq(UserBook::getCreateBy, SecurityContextUtils.getUserId()).gt(UserBook::getWrongTimes, 0))
							.stream().map(t -> {
								SurveySchema question = new SurveySchema();
								question.setId(t.getTemplateId());
								return question;
							}).collect(Collectors.toList());
				}
				SurveySchema survey = SurveySchema.builder().id(query.getRepoId()).title(repo.getName())
						.attribute(SurveySchema.Attribute.builder().mode(SurveySchema.SchemaMode.exam)
								.submitButton(i18n("survey.practice.finish")).build())
						.children(questionList).build();
				Answer answer2save = new Answer();
				answer2save.setSurvey(survey);
				answer2save.setRepoId(query.getRepoId());
				answer2save.setTempSave(0);
				answer2save.setProjectId(ExerciseProjectTemplate.EXERCISE_PROJECT_ID);
				answer2save.setExamExerciseType(query.getExamExerciseType());
				answer2save.setCreateBy(SecurityContextUtils.getUserId());
				answerService.save(answer2save);
				projectView.setSurvey(survey);
				projectView.setAnswerId(answer2save.getId());
			}
			return projectView;
		}
		else if (query.getAnswerId() == null) {

			loginFormSchema = loginFormValidator.convertAndValidateLoginFormIfNeeded(project, null);

			if (!isPreviewAllowed(query, project.getId())) {
				projectAnswerValidator.validateProject(project);
			}
		}
		else {

			AnswerView answerView = answerLookup.findAnswerForProject(project.getId(), query.getAnswerId());
			if (answerView == null) {

				loginFormSchema = loginFormValidator.convertAndValidateLoginFormIfNeeded(project, null);

				if (!isPreviewAllowed(query, project.getId())) {
					projectAnswerValidator.validateProject(project);
				}
			}
			else {

				assertResumableAnswer(query, project);

				projectView.setAnswerId(answerView.getId());
				projectView.setMetaInfo(answerView.getMetaInfo());
				projectView.setAnswer(answerView.getAnswer());
				if (answerView.getSurvey() != null) {

					projectView.setSurvey(trimSnapshotForPublic(project, answerView.getSurvey()));
				}
				return projectView;
			}
		}


		if (loginFormSchema != null) {
			projectView.setSurvey(loginFormSchema);
			projectView.setLoginRequired(true);
		}
		else {

			randomSurveyProcessor.processRandomSurvey(project, projectView);


			projectView.setAnswer(getLatestAnswer(projectView, null));
			if (SecurityContextUtils.isAuthenticated()
					&& (projectView.getAnswerId() == null || projectView.getAnswer() == null)) {
				Answer draft = answerService.getOne(Wrappers.<Answer>lambdaQuery()
						.eq(Answer::getProjectId, project.getId())
						.eq(Answer::getCreateBy, SecurityContextUtils.getUserId())
						.eq(Answer::getTempSave, 0)
						.isNotNull(Answer::getTempAnswer)
						.orderByDesc(Answer::getUpdateAt)
						.orderByDesc(Answer::getCreateAt)
						.last("limit 1"));
				if (draft != null) {
					projectView.setAnswerId(draft.getId());
					projectView.setAnswer(draft.getTempAnswer());
					projectView.setTempAnswer(draft.getTempAnswer());
					if (draft.getMetaInfo() != null) {
						projectView.setMetaInfo(draft.getMetaInfo());
					}
					if (draft.getSurvey() != null) {
						projectView.setSurvey(trimSnapshotForPublic(project, draft.getSurvey()));
					}
				}
			}
		}
		projectView.setIsAuthenticated(SecurityContextUtils.isAuthenticated());
		return projectView;
	}

	/** 预览模式放行判定：是否跳过「能不能答」的校验 */
	private boolean isPreviewAllowed(ProjectQuery query, String projectId) {
		if (query == null || !Boolean.TRUE.equals(query.getPreview())) {
			return false;
		}
		if (!SecurityContextUtils.isAuthenticated()) {
			return false;
		}
		if (SecurityContextUtils.isAdmin()) {
			return true;
		}
		return projectPartnerService.getProjectPerms().contains(projectId);
	}

	/** 继续作答（带历史 answerId）时的闸门：只判断「还能不能答」，即回收是否暂停、班级开关是否关掉、是否已过截止时间，不重复做限次与密码类校验 */
	private void assertResumableAnswer(ProjectQuery query, ProjectView project) {
		if (isPreviewAllowed(query, project.getId())) {
			return;
		}
		classResourceService.assertStudentCanAnswer(project);
		answerValidationService.validateSubmittable(project, false);
	}

	/** 答卷快照里可能带着正确答案：考试模式下发前按公开视图同一口径剥掉，练手模式除外 */
	private static SurveySchema trimSnapshotForPublic(ProjectView project, SurveySchema snapshot) {
		if (project == null || snapshot == null || !ProjectModeEnum.exam.equals(project.getMode())) {
			return snapshot;
		}
		ProjectSetting.ExamSetting examSetting = project.getSetting() == null ? null
				: project.getSetting().getExamSetting();
		if (examSetting != null && Boolean.TRUE.equals(examSetting.getExerciseMode())) {
			return snapshot;
		}
		if (snapshot.getAttribute() == null) {
			snapshot.setAttribute(SurveySchema.Attribute.builder().build());
		}
		SchemaHelper.ignoreAttributes(snapshot, "examCorrectAnswer", "examScore", "examMatchRule");
		return snapshot;
	}

	/** 首屏只返回必要的大纲元数据，不返回任何题干、选项或题目属性 */
	public PublicProjectView loadProjectOutline(ProjectQuery query) {
		PublicProjectView outline = toOutlineView(loadProject(query));
		attachExamTiming(outline, query);
		return outline;
	}

	public PublicProjectView validateProjectOutline(ProjectQuery query) {
		PublicProjectView outline = toOutlineView(validateProject(query));
		attachExamTiming(outline, query);
		return outline;
	}

	private void attachExamTiming(PublicProjectView view, ProjectQuery query) {
		if (view == null) {
			return;
		}
		view.setServerTime(System.currentTimeMillis());
		if (view.getSurvey() == null || Boolean.TRUE.equals(view.getLoginRequired())
				|| (query != null && Boolean.TRUE.equals(query.getPreview()))) {
			return;
		}
		boolean isExam = ProjectModeEnum.exam.equals(view.getMode())
				|| (view.getSetting() != null && view.getSetting().getExamSetting() != null
						&& (view.getSetting().getExamSetting().getMaxSubmitMinutes() != null
								|| view.getSetting().getExamSetting().getMinSubmitMinutes() != null));
		if (!isExam) {
			return;
		}
		Long existingStart = view.getMetaInfo() != null && view.getMetaInfo().getAnswerInfo() != null
				? view.getMetaInfo().getAnswerInfo().getStartTime() : null;
		if (existingStart != null && existingStart > 0) {
			view.setExamStartedAt(existingStart);
			return;
		}
		// 不允许通过 ?freshAttempt=true 重置进行中的开考计时，只有正式交卷后才由服务端清理计时
		view.setExamStartedAt(examControlService.recordOrGetExamStartTime(view.getId(), false));
	}

	/** 公开答题要下发的节点：数据题 + 结构题（File 属于 voidType，flatSurveySchema 取不到它） */
	private static class PublicNodeEntry {
		final SurveySchema schema;
		final String parentId;
		PublicNodeEntry(SurveySchema schema, String parentId) {
			this.schema = schema;
			this.parentId = parentId;
		}
	}

	private List<SurveySchema> flatPublicQuestions(SurveySchema schema) {
		return flatPublicQuestionEntries(schema).stream().map(e -> e.schema).collect(Collectors.toList());
	}

	private List<PublicNodeEntry> flatPublicQuestionEntries(SurveySchema schema) {
		List<PublicNodeEntry> collected = new ArrayList<>();
		collectPublicQuestions(schema, null, collected);
		return collected;
	}

	private void collectPublicQuestions(SurveySchema schema, String parentId, List<PublicNodeEntry> out) {
		if (schema == null) {
			return;
		}
		if (SurveySchema.QuestionType.dataType().contains(schema.getType())
				|| SurveySchema.QuestionType.File.equals(schema.getType())
				|| isStructureNode(schema.getType())) {
			out.add(new PublicNodeEntry(schema, parentId));
		}
		String nextParentId = SurveySchema.QuestionType.QuestionSet.equals(schema.getType()) ? schema.getId() : parentId;
		if (schema.getChildren() != null) {
			schema.getChildren().forEach(child -> collectPublicQuestions(child, nextParentId, out));
		}
	}

	/** 卷面上要占位的结构题：说明与分割线原地渲染，题组只渲染标题 */
	private boolean isStructureNode(SurveySchema.QuestionType type) {
		return SurveySchema.QuestionType.Remark.equals(type) || SurveySchema.QuestionType.SplitLine.equals(type)
				|| SurveySchema.QuestionType.QuestionSet.equals(type);
	}

	private PublicProjectView toOutlineView(PublicProjectView view) {

		if (view == null || view.getSurvey() == null || Boolean.TRUE.equals(view.getLoginRequired())) {
			return view;
		}
		SurveySchema survey = view.getSurvey();
		List<PublicQuestionOutline> outline = new ArrayList<>();
		List<PublicNodeEntry> entries = flatPublicQuestionEntries(survey);
		int number = 0;
		for (PublicNodeEntry entry : entries) {
			SurveySchema question = entry.schema;
			PublicQuestionOutline item = new PublicQuestionOutline();
			item.setId(question.getId());
			item.setParentId(entry.parentId);
			if (question.getAttribute() != null && StringUtils.isNotBlank(question.getAttribute().getVisibleRule())) {
				item.setVisibleRule(question.getAttribute().getVisibleRule());
			}
			item.setType(question.getType());
			if (SurveySchema.QuestionType.dataType().contains(question.getType())) {
				item.setNumber(++number);
			}
			item.setRequired(question.getAttribute() != null && Boolean.TRUE.equals(question.getAttribute().getRequired()));
			if (isStructureNode(question.getType())) {
				item.setTitle(question.getTitle());
			}
			if (SurveySchema.QuestionType.Remark.equals(question.getType()) && question.getAttribute() != null) {
				item.setContent(question.getAttribute().getContent());
			}
			if (SurveySchema.QuestionType.File.equals(question.getType()) && question.getAttribute() != null) {
				item.setFileIds(question.getAttribute().getFileIds());
				item.setFileTitle(question.getAttribute().getFileTitle());
				item.setFileDisplay(question.getAttribute().getFileDisplay());
				item.setAnswerMode(question.getAttribute().getAnswerMode());
				item.setMultiple(question.getAttribute().getMultiple());
				item.setMaxFileCount(question.getAttribute().getMaxFileCount());
				item.setMaxFileSize(question.getAttribute().getMaxFileSize());
				item.setRows(question.getAttribute().getRows());
				item.setDataSource(question.getDataSource());
			}
			outline.add(item);
		}
		view.setOutline(outline);
		SurveySchema shell = new SurveySchema();
		shell.setId(survey.getId());
		shell.setTitle(survey.getTitle());
		shell.setType(survey.getType());
		shell.setAttribute(survey.getAttribute());
		shell.setChildren(new ArrayList<SurveySchema>());
		view.setSurvey(shell);
		return view;
	}

	/** 批量加载指定题目（单次校验后返回最多 50 题，消除大试卷 N+1 请求） */
	public List<SurveySchema> loadPublicQuestionsBatch(PublicQuestionRequest request) {
		if (request == null || StringUtils.isBlank(request.getId()) || request.getQuestionIds() == null
				|| request.getQuestionIds().isEmpty()) {
			return Collections.emptyList();
		}
		ProjectQuery query = new ProjectQuery();
		query.setId(request.getId());
		query.setAnswerId(request.getAnswerId());
		query.setPreview(request.getPreview());
		PublicProjectView view = loadProject(query);
		if (view.getSurvey() == null) {
			throw new AccessDeniedException("当前问卷尚未完成访问验证");
		}
		java.util.Set<String> allowedIds = flatPublicQuestions(view.getSurvey()).stream().map(SurveySchema::getId)
				.filter(StringUtils::isNotBlank).collect(Collectors.toSet());
		boolean exerciseMode = view.getSetting() != null && view.getSetting().getExamSetting() != null
				&& Boolean.TRUE.equals(view.getSetting().getExamSetting().getExerciseMode());
		boolean passMode = view.getSetting() != null && view.getSetting().getExamSetting() != null
				&& Boolean.TRUE.equals(view.getSetting().getExamSetting().getPassMode());
		Integer passSeconds = passMode ? view.getSetting().getExamSetting().getPassModePerSeconds() : null;
		List<SurveySchema> result = new ArrayList<>();
		int limit = Math.min(request.getQuestionIds().size(), 50);
		for (int i = 0; i < limit; i++) {
			String qid = request.getQuestionIds().get(i);
			if (!allowedIds.contains(qid)) {
				continue;
			}
			SurveySchema match = findSchemaNode(view.getSurvey(), qid);
			if (match == null) {
				continue;
			}
			SurveySchema question = match.deepCopy();
			if (exerciseMode) {
				SchemaHelper.ignoreAttributes(question, "examScore", "examMatchRule");
			}
			else {
				SchemaHelper.ignoreAttributes(question, "examCorrectAnswer", "examScore", "examMatchRule",
						"examAnalysis");
			}
			if (passMode) {
				question.setTimeLimitSeconds(passSeconds);
			}
			result.add(question);
		}
		return result;
	}

	/** 按题目 id 下发单题 */
	public SurveySchema loadPublicQuestion(PublicQuestionRequest request) {
		if (request == null || StringUtils.isBlank(request.getId()) || StringUtils.isBlank(request.getQuestionId())) {
			throw new IllegalArgumentException("缺少问卷或题目标识");
		}
		ProjectQuery query = new ProjectQuery();
		query.setId(request.getId());
		query.setAnswerId(request.getAnswerId());
		query.setPreview(request.getPreview());
		PublicProjectView view = loadProject(query);
		if (view.getSurvey() == null) {
			throw new AccessDeniedException("当前问卷尚未完成访问验证");
		}
		SurveySchema match = findSchemaNode(view.getSurvey(), request.getQuestionId());
		if (match == null || flatPublicQuestions(view.getSurvey()).stream()
				.noneMatch(question -> request.getQuestionId().equals(question.getId()))) {
			throw new AccessDeniedException("题目不属于当前问卷");
		}
		SurveySchema question = match.deepCopy();


		boolean exerciseMode = view.getSetting() != null && view.getSetting().getExamSetting() != null
				&& Boolean.TRUE.equals(view.getSetting().getExamSetting().getExerciseMode());
		if (exerciseMode) {
			SchemaHelper.ignoreAttributes(question, "examScore", "examMatchRule");
		}
		else {
			SchemaHelper.ignoreAttributes(question, "examCorrectAnswer", "examScore", "examMatchRule", "examAnalysis");
		}

		if (view.getSetting() != null && view.getSetting().getExamSetting() != null
				&& Boolean.TRUE.equals(view.getSetting().getExamSetting().getPassMode())) {
			question.setTimeLimitSeconds(view.getSetting().getExamSetting().getPassModePerSeconds());
		}
		return question;
	}

	private SurveySchema findSchemaNode(SurveySchema root, String questionId) {
		if (root == null) {
			return null;
		}
		if (questionId.equals(root.getId())) {
			return root;
		}
		if (root.getChildren() != null) {
			for (SurveySchema child : root.getChildren()) {
				SurveySchema match = findSchemaNode(child, questionId);
				if (match != null) {
					return match;
				}
			}
		}
		return null;
	}

	/** 验证问卷 */
	public PublicProjectView validateProject(ProjectQuery query) {
		String projectId = query.getId();
		ProjectView project = projectService.getProject(projectId);
		wechatAccessGuard.requireWechatAccess(project);

		loginFormValidator.convertAndValidateLoginFormIfNeeded(project, query.getAnswer());
		PublicProjectView projectView = projectViewMapper.toPublicProjectView(project);

		randomSurveyProcessor.processRandomSurvey(project, projectView);

		if (!isPreviewAllowed(query, projectId)) {
			projectAnswerValidator.validateProject(project);
		}
		projectView.setAnswer(getLatestAnswer(projectView, (String) SchemaHelper.getLoginFormAnswer(query.getAnswer(),
				SchemaHelper.LoginFormFieldEnum.whitelistName)));
		return projectView;
	}

	/** 获取最近一次的答案 */
	private LinkedHashMap<String, Object> getLatestAnswer(PublicProjectView projectView, String whitelistName) {

		ProjectSetting projectSetting = projectView.getSetting();
		if (projectSetting == null || projectSetting.getSubmittedSetting() == null
				|| !Boolean.TRUE.equals(projectSetting.getSubmittedSetting().getEnableUpdate())) {
			return null;
		}
		AnswerQuery answerQuery = new AnswerQuery();
		answerQuery.setProjectId(projectView.getId());
		answerQuery.setLatest(true);
		if (whitelistName != null) {
			ProjectPartner partner = projectPartnerMapper.selectOne(
					Wrappers.<ProjectPartner>lambdaQuery().eq(ProjectPartner::getProjectId, projectView.getId())
							.eq(ProjectPartner::getUserName, whitelistName));
			if (partner != null && !SecurityContextUtils.isAuthenticated()) {
				answerQuery.setCreateBy(partner.getId());
			}
		}

		if (SecurityContextUtils.isAuthenticated() || answerQuery.getCreateBy() != null) {
			AnswerView latest = answerService.getAnswer(answerQuery);
			if (latest == null) {
				return null;
			}

			projectView.setAnswerId(latest.getId());
			projectView.setMetaInfo(latest.getMetaInfo());
			return latest.getAnswer();
		}
		return null;
	}

	/** 把 ?s= 场次算到公开视图上：不传 session 落默认场次，非法 token 报中文错，已关闭或超时窗留到交卷时再拦 */
	private void applySession(PublicProjectView projectView, ProjectQuery query) {
		if (projectView == null || query == null || StringUtils.isNotBlank(query.getRepoId())) {
			return;
		}
		ProjectSessionView session = projectSessionService.resolveForView(projectView.getId(), query.getSession());
		if (session == null) {
			return;
		}
		projectView.setSessionId(session.getId());
		projectView.setSessionName(session.getName());
		projectView.setSessionEndAt(session.getEndAt());
	}

	private String i18n(String key, Object... args) {
		return messageSource.getMessage(key, args, LocaleContextHolder.getLocale());
	}

}
