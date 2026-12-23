package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.constant.ProjectPartnerTypeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.security.AuthenticationCookieService;
import cn.surveyking.server.core.security.CookieSigner;
import cn.surveyking.server.core.uitls.ContextHelper;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.AnswerExamInfo;
import cn.surveyking.server.domain.dto.AnswerQuery;
import cn.surveyking.server.domain.dto.AnswerRequest;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.ExerciseProjectTemplate;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.PublicAnswerView;
import cn.surveyking.server.domain.dto.SurveyWechatIdentity;
import cn.surveyking.server.domain.model.ProjectPartner;
import cn.surveyking.server.mapper.ProjectPartnerMapper;
import cn.surveyking.server.service.AnswerService;
import cn.surveyking.server.service.AnonymousIdentityService;
import cn.surveyking.server.service.ProjectService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import java.util.LinkedHashMap;

import static org.apache.commons.lang3.StringUtils.isNotBlank;

@Component
@Transactional
@RequiredArgsConstructor
public class PublicAnswerSubmitter {

	private final ProjectService projectService;

	private final AnswerService answerService;

	private final AnswerValidationService answerValidationService;

	private final ProjectAnswerValidator projectAnswerValidator;

	private final AnswerLookup answerLookup;

	private final ExamControlService examControlService;

	private final AnonymousIdentityService anonymousIdentityService;

	private final WechatAccessGuard wechatAccessGuard;

	private final UserBookServiceImpl userBookService;

	private final ProjectPartnerMapper projectPartnerMapper;

	private final CookieSigner cookieSigner;

	private final AuthenticationCookieService authenticationCookieService;

	private static final int IDEMPOTENCY_LOCK_STRIPES = 1024;

	private static final java.util.concurrent.ExecutorService WRONG_BOOK_EXECUTOR = java.util.concurrent.Executors
		.newVirtualThreadPerTaskExecutor();

	private static final java.util.concurrent.Semaphore WRONG_BOOK_PERMITS = new java.util.concurrent.Semaphore(32);

	@org.springframework.beans.factory.annotation.Value("${sk.exam.async-post-submit:true}")
	private boolean asyncPostSubmit = true;

	private final Object[] idempotencyLockStripes = initIdempotencyLockStripes();

	private final com.github.benmanes.caffeine.cache.Cache<String, PublicAnswerView> idempotencyCache = com.github.benmanes.caffeine.cache.Caffeine
		.newBuilder()
		.maximumSize(20_000L)
		.expireAfterWrite(Duration.ofMinutes(10))
		.build();

	private static Object[] initIdempotencyLockStripes() {
		Object[] stripes = new Object[IDEMPOTENCY_LOCK_STRIPES];
		for (int i = 0; i < IDEMPOTENCY_LOCK_STRIPES; i++) {
			stripes[i] = new Object();
		}
		return stripes;
	}

	private Object idempotencyLockFor(String key) {
		return idempotencyLockStripes[Math.floorMod(key.hashCode(), IDEMPOTENCY_LOCK_STRIPES)];
	}

	@Transactional(rollbackFor = Exception.class)
	public PublicAnswerView saveAnswer(AnswerRequest request) {
		String projectId = request.getProjectId();
		boolean isTempSave = Integer.valueOf(0).equals(request.getTempSave());
		String subjectId = SecurityContextUtils.isAuthenticated()
				? SecurityContextUtils.getUserId()
				: anonymousIdentityService.currentSubjectId();
		String idemCacheKey = !isTempSave && isNotBlank(request.getIdempotencyKey()) && isNotBlank(subjectId)
				? projectId + ":" + subjectId + ":" + request.getIdempotencyKey().trim()
				: null;
		if (idemCacheKey == null) {
			return doSaveAnswer(request, projectId, isTempSave);
		}
		PublicAnswerView cached = idempotencyCache.getIfPresent(idemCacheKey);
		if (cached != null) {
			return cached;
		}
		synchronized (idempotencyLockFor(idemCacheKey)) {
			cached = idempotencyCache.getIfPresent(idemCacheKey);
			if (cached != null) {
				return cached;
			}
			PublicAnswerView result = doSaveAnswer(request, projectId, isTempSave);
			idempotencyCache.put(idemCacheKey, result);
			if (TransactionSynchronizationManager.isActualTransactionActive()) {
				TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
					@Override
					public void afterCompletion(int status) {
						if (status != STATUS_COMMITTED) {
							idempotencyCache.invalidate(idemCacheKey);
						}
					}
				});
			}
			return result;
		}
	}

	private PublicAnswerView doSaveAnswer(AnswerRequest request, String projectId, boolean isTempSave) {
		PublicAnswerView result = new PublicAnswerView();
		ProjectView project = projectService.getProject(projectId);

		SurveyWechatIdentity wechatIdentity = wechatAccessGuard.requireWechatAccess(project);
		wechatAccessGuard.applyWechatIdentity(project, request, wechatIdentity);
		String answerId = request.getId();

		String randomSurveyCookieName = AppConsts.COOKIE_RANDOM_PROJECT_PREFIX + project.getId();
		String rawRandomCookie = ContextHelper.getCookie(randomSurveyCookieName);
		String answerIdFromCookie = null;
		AnswerView randomDraft = null;
		if (isNotBlank(rawRandomCookie)) {
			answerIdFromCookie = cookieSigner.verify("random", projectId, rawRandomCookie).orElse(null);
			if (answerIdFromCookie != null) {
				randomDraft = answerLookup.findAnswerForProject(projectId, answerIdFromCookie);
			}
			if (answerIdFromCookie == null || randomDraft == null) {
				expireCookie(randomSurveyCookieName);
				answerIdFromCookie = null;
				randomDraft = null;
			}
		}

		AnswerView existing = null;
		if (isNotBlank(answerIdFromCookie)) {
			answerId = answerIdFromCookie;
			existing = randomDraft;
		}
		else if (!isNotBlank(request.getQueryId()) && isNotBlank(request.getId())
				&& !ExerciseProjectTemplate.EXERCISE_PROJECT_ID.equals(projectId)) {
			existing = answerLookup.findAnswerForProject(projectId, request.getId());
			if (existing == null) {
				answerId = null;
			}
		}

		boolean isRandomDraftFirstSubmit = randomDraft != null && randomDraft.getAnswer() == null && !isTempSave;
		boolean isNewAnswer = (!isNotBlank(answerId) && !isNotBlank(request.getQueryId())) || isRandomDraftFirstSubmit;
		answerValidationService.validateSubmittable(project, isNewAnswer);
		projectAnswerValidator.validateAnswerGate(project, isNewAnswer);

		if (isNotBlank(answerIdFromCookie)) {
			answerId = answerIdFromCookie;
			if (isRandomDraftFirstSubmit) {
				projectAnswerValidator.validateProject(project, Boolean.TRUE.equals(request.getFreshAttempt()));
				projectAnswerValidator.validateAnswer(project, request);
			}
		}
		else if (isNotBlank(request.getQueryId())) {
			projectAnswerValidator.validateAndMergeAnswer(project, request);
		}
		else if (existing != null && !ExerciseProjectTemplate.EXERCISE_PROJECT_ID.equals(projectId)) {
			boolean enableUpdate = project.getSetting() != null && project.getSetting().getSubmittedSetting() != null
					&& Boolean.TRUE.equals(project.getSetting().getSubmittedSetting().getEnableUpdate());
			boolean tempSaving = Integer.valueOf(0).equals(request.getTempSave());
			boolean resumingDraft = Integer.valueOf(0).equals(existing.getTempSave());
			if (!enableUpdate && !tempSaving && !resumingDraft) {
				throw new ErrorCodeException(ErrorCode.AnswerChangeDisabled);
			}
			if (resumingDraft && !tempSaving) {
				projectAnswerValidator.validateProject(project, Boolean.TRUE.equals(request.getFreshAttempt()));
				projectAnswerValidator.validateAnswer(project, request);
			}
		}
		else if (!ExerciseProjectTemplate.EXERCISE_PROJECT_ID.equals(projectId)) {
			if (Boolean.TRUE.equals(request.getFreshAttempt())) {
				projectAnswerValidator.validateProject(project, true);
				projectAnswerValidator.validateAnswer(project, request);
			}
			else {
				AnswerView latestAnswer = validateAndGetLatestAnswer(project, request);
				if (latestAnswer != null) {
					answerId = latestAnswer.getId();
				}
			}
		}

		if (!isTempSave) {
			Long serverStart = examControlService.getExamStartTime(projectId);
			boolean timedExam = project.getSetting() != null && project.getSetting().getExamSetting() != null
					&& ((project.getSetting().getExamSetting().getMaxSubmitMinutes() != null
							&& project.getSetting().getExamSetting().getMaxSubmitMinutes() > 0)
							|| (project.getSetting().getExamSetting().getMinSubmitMinutes() != null
									&& project.getSetting().getExamSetting().getMinSubmitMinutes() > 0));
			if (serverStart != null || timedExam) {
				cn.surveyking.server.domain.dto.AnswerMetaInfo meta = request.getMetaInfo() != null
						? request.getMetaInfo() : new cn.surveyking.server.domain.dto.AnswerMetaInfo();
				cn.surveyking.server.domain.dto.AnswerMetaInfo.AnswerInfo info = meta.getAnswerInfo() != null
						? meta.getAnswerInfo() : new cn.surveyking.server.domain.dto.AnswerMetaInfo.AnswerInfo();
				info.setStartTime(serverStart != null ? serverStart : 0L);
				meta.setAnswerInfo(info);
				request.setMetaInfo(meta);
			}
		}
		request.setId(answerId);
		AnswerView answerView = answerService.saveAnswer(request);
		result.setAnswerId(answerView.getId());

		examControlService.applyPassModePenalty(project, request, answerView);

		boolean scoringEnabled = ProjectModeEnum.exam.equals(project.getMode())
				|| (project.getSetting() != null && project.getSetting().getExamSetting() != null
						&& Boolean.TRUE.equals(project.getSetting().getExamSetting().getScoringEnabled()));
		if (scoringEnabled && !ExerciseProjectTemplate.EXERCISE_PROJECT_ID.equals(projectId)
				&& answerView.getExamInfo() != null) {
			ProjectSetting.SubmittedSetting submittedSetting = project.getSetting() == null ? null
					: project.getSetting().getSubmittedSetting();
			boolean transcriptVisible = submittedSetting != null
					&& Boolean.TRUE.equals(submittedSetting.getTranscriptVisible());
			boolean gradePending = AnswerGradeServiceImpl.GRADE_PENDING.equals(answerView.getGradeStatus());
			if (transcriptVisible && !gradePending) {
				result.setExamScore(answerView.getExamScore());
				result.setQuestionScore(answerView.getExamInfo().getQuestionScore());
			}

			if (!isTempSave && SecurityContextUtils.isAuthenticated()) {
				AnswerExamInfo answerExamInfo = answerView.getExamInfo();
				LinkedHashMap<String, Double> questionScore = answerExamInfo.getQuestionScore();
				cn.surveyking.server.domain.dto.SurveySchema surveySnap = answerView.getSurvey() != null
						? answerView.getSurvey() : project.getSurvey();
				LinkedHashMap<String, Object> answerSnap = answerView.getAnswer();
				String pid = project.getId();
				String uid = SecurityContextUtils.getUserId();
				Runnable saveWrong = () -> userBookService.saveWrongQuestion(questionScore, answerSnap, surveySnap, pid,
						null, uid);
				if (asyncPostSubmit && TransactionSynchronizationManager.isSynchronizationActive()) {
					TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
						@Override
						public void afterCommit() {
							if (!WRONG_BOOK_PERMITS.tryAcquire()) {
								saveWrong.run();
								return;
							}
							WRONG_BOOK_EXECUTOR.submit(() -> {
								try {
									saveWrong.run();
								}
								finally {
									WRONG_BOOK_PERMITS.release();
								}
							});
						}
					});
				}
				else {
					saveWrong.run();
				}
			}
		}

		request.setId(answerView.getId());
		updateProjectPartnerByAnswer(request, project);

		if (isNotBlank(answerIdFromCookie)) {
			expireCookie(randomSurveyCookieName);
		}
		if (!isTempSave) {
			examControlService.evictExamStartTime(projectId);
		}


		if (Boolean.TRUE.equals(answerView.getIsAnonymous())
				&& !ExerciseProjectTemplate.EXERCISE_PROJECT_ID.equals(projectId)) {
			String signedResult = cookieSigner.sign("result", projectId, answerView.getId());
			ResponseCookie resultCookie = ResponseCookie.from(AppConsts.COOKIE_RESULT_PREFIX + projectId, signedResult)
				.path("/")
				.httpOnly(true)
				.sameSite("Lax")
				.secure(isSecureRequest())
				.maxAge(Duration.ofDays(7))
				.build();
			HttpServletResponse response = ContextHelper.getCurrentHttpResponse();
			if (response != null) {
				response.addHeader(HttpHeaders.SET_COOKIE, resultCookie.toString());
			}
		}
		return result;
	}

	private void expireCookie(String name) {
		HttpServletResponse response = ContextHelper.getCurrentHttpResponse();
		if (response == null) {
			return;
		}
		ResponseCookie cookie = ResponseCookie.from(name, "")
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

	public void tempSaveAnswer(AnswerRequest request) {
		String projectId = request.getProjectId();
		if (!Integer.valueOf(0).equals(request.getTempSave()) || request.getTempAnswer() == null || projectId == null) {
			return;
		}
		String rawRandomCookie = ContextHelper.getCookie(AppConsts.COOKIE_RANDOM_PROJECT_PREFIX + projectId);
		String answerId = cookieSigner.verify("random", projectId, rawRandomCookie).orElse(null);
		if (answerId == null) {
			if (isNotBlank(rawRandomCookie)) {
				expireCookie(AppConsts.COOKIE_RANDOM_PROJECT_PREFIX + projectId);
			}
			return;
		}
		if (!SecurityContextUtils.isAuthenticated()) {

			return;
		}
		answerLookup.getAnswerForProject(projectId, answerId);

		answerValidationService.validateSubmittable(projectService.getProject(projectId), false);
		AnswerRequest answerRequest = new AnswerRequest();
		answerRequest.setId(answerId);
		answerRequest.setTempSave(0);

		answerRequest.setProjectId(projectId);
		answerRequest.setTempAnswer(request.getTempAnswer());
		answerService.updateAnswer(answerRequest);
	}

	/** 校验问卷并且判断是否要更新最近一次的答案；返回 最近一次的答案 */
	private AnswerView validateAndGetLatestAnswer(ProjectView project, AnswerRequest request) {
		ProjectSetting setting = project.getSetting();
		boolean needGetLatest = false;
		try {
			projectAnswerValidator.validateProject(project);
			projectAnswerValidator.validateAnswer(project, request);

			if (SecurityContextUtils.isAuthenticated() && setting != null && setting.getSubmittedSetting() != null
					&& Boolean.TRUE.equals(setting.getSubmittedSetting().getEnableUpdate())) {
				needGetLatest = true;
			}
		}
		catch (ErrorCodeException e) {

			if (ErrorCode.SurveySubmitted.equals(e.getErrorCode()) && SecurityContextUtils.isAuthenticated()
					&& setting != null && setting.getSubmittedSetting() != null
					&& Boolean.TRUE.equals(setting.getSubmittedSetting().getEnableUpdate())) {
				needGetLatest = true;
			}
			else {
				throw e;
			}
		}

		if (needGetLatest) {
			AnswerQuery answerQuery = new AnswerQuery();
			answerQuery.setProjectId(project.getId());
			answerQuery.setLatest(true);
			AnswerView latestAnswer = answerService.getAnswer(answerQuery);
			if (latestAnswer != null) {
				return latestAnswer;
			}
		}
		return null;
	}

	/** 如果存在白名单，答卷完更新白名单为已访问的状态，由于导入用户白名单没有系统用户id，需要将答案的创建人更新为答题参与表的id */
	private void updateProjectPartnerByAnswer(AnswerRequest request, ProjectView project) {
		if (project.getSetting() != null && project.getSetting().getAnswerSetting() != null) {
			Integer whitelistType = project.getSetting().getAnswerSetting().getWhitelistType();
			if (whitelistType == null) {
				return;
			}

			LambdaQueryWrapper<ProjectPartner> queryWrapper = Wrappers.<ProjectPartner>lambdaQuery()
				.eq(ProjectPartner::getProjectId, project.getId());
			if (ProjectPartnerTypeEnum.RESPONDENT_SYS_USER.getType() == whitelistType) {
				if (!SecurityContextUtils.isAuthenticated()) {
					return;
				}
				queryWrapper.eq(ProjectPartner::getUserId, SecurityContextUtils.getUserId())
					.eq(ProjectPartner::getType, ProjectPartnerTypeEnum.RESPONDENT_SYS_USER.getType());
			}
			else if (ProjectPartnerTypeEnum.RESPONDENT_IMP_USER.getType() == whitelistType) {
				if (!isNotBlank(request.getWhitelistName())) {
					return;
				}
				queryWrapper.eq(ProjectPartner::getUserName, request.getWhitelistName())
					.eq(ProjectPartner::getType, ProjectPartnerTypeEnum.RESPONDENT_IMP_USER.getType());
			}
			else {
				return;
			}

			ProjectPartner projectPartner = projectPartnerMapper.selectOne(queryWrapper);
			if (projectPartner == null) {
				return;
			}
			projectPartner.setStatus(AppConsts.ProjectPartnerStatus.ANSWERED);
			projectPartnerMapper.updateById(projectPartner);

			if (ProjectPartnerTypeEnum.RESPONDENT_IMP_USER.getType() == whitelistType) {
				AnswerRequest answerUpdateRequest = new AnswerRequest();
				answerUpdateRequest.setId(request.getId());
				answerUpdateRequest.setCreateBy(projectPartner.getId());
				answerUpdateRequest.setProjectId(request.getProjectId());
				answerService.updateAnswer(answerUpdateRequest);
			}

		}
	}

}
