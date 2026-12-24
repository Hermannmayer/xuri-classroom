package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.security.AuthenticationCookieService;
import cn.surveyking.server.core.security.CookieSigner;
import cn.surveyking.server.domain.dto.AnswerMetaInfo;
import cn.surveyking.server.domain.dto.AnswerRequest;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.service.AnswerService;
import cn.surveyking.server.service.ClassResourceService;
import cn.surveyking.server.service.ProjectService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.MessageSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.User;

import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** 覆盖交卷前核心守卫：计时防篡改、幂等回放、项目状态/次数/截止校验与必填约束。 */
class ExamSubmitGuardsTest {

	@AfterEach
	void clear() {
		SecurityContextHolder.clearContext();
	}

	@Test
	void answerTimerDropsClientSnapshotAndRejectsTamperedStartTimes() {
		long now = System.currentTimeMillis();
		ProjectView exam = examProject("p1", 30, 10);
		exam.getSetting().getExamSetting().setStartTime(now - 20 * 60_000L);

		Answer a = new Answer();
		a.setSurvey(new SurveySchema());
		AnswerTimer.dropClientSnapshotForExam(a, exam);
		assertNull(a.getSurvey(), "考试模式必须丢弃客户端传入的 survey 快照");

		Answer future = answerWithStart(now + 10 * 60_000L);
		assertNull(AnswerTimer.clientStartedAt(future, exam, now), "晚于服务器超过容忍偏差应拒绝");

		Answer tooEarly = answerWithStart(now - 48 * 60 * 60_000L);
		assertNull(AnswerTimer.clientStartedAt(tooEarly, exam, now), "早于 24 小时应拒绝");

		Answer beforeOpen = answerWithStart(now - 40 * 60_000L);
		assertNull(AnswerTimer.clientStartedAt(beforeOpen, exam, now), "早于开考时间应拒绝");

		Answer valid = answerWithStart(now - 5 * 60_000L);
		assertEquals(now - 5 * 60_000L, AnswerTimer.clientStartedAt(valid, exam, now));

		AnswerTimer.AttemptStart fallback = AnswerTimer.resolveAttemptStart(new Answer(), exam, null);
		assertEquals("server-fallback", fallback.source);
		assertFalse(fallback.estimated, "限时考试缺失开考记录时不能跳过最短交卷校验");
	}

	@Test
	void submitIdempotencyBuildsStableKeyAndReplaysRecentSubmission() {
		cn.surveyking.server.domain.dto.UserInfo user = new cn.surveyking.server.domain.dto.UserInfo("u1");
		user.setUserId("u1");
		user.setAuthorityList(new java.util.ArrayList<>(List.of("project:answer")));
		user.setAuthorities(java.util.Set.of(new SimpleGrantedAuthority("project:answer")));
		SecurityContextHolder.getContext().setAuthentication(
				new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
		AnswerSubmitIdempotency store = new AnswerSubmitIdempotency(mock(ProjectService.class));

		AnswerRequest req = new AnswerRequest();
		req.setProjectId("p1");
		req.setTempSave(1);
		req.setIdempotencyKey("k-1");
		req.setAnswer(new LinkedHashMap<>(Map.of("q1", "A")));

		String key1 = store.buildSubmitIdempotencyKey(req);
		String key2 = store.buildSubmitIdempotencyKey(req);
		assertNotNull(key1);
		assertEquals(key1, key2);

		assertNull(store.replayRecentSubmit(key1));
		AnswerView created = new AnswerView();
		created.setId("a-99");
		created.setExamScore(88.5);
		store.rememberSubmit(key1, created);

		AnswerView replayed = store.replayRecentSubmit(key1);
		assertNotNull(replayed);
		assertEquals("a-99", replayed.getId());
		assertEquals(88.5, replayed.getExamScore());
	}

	@Test
	void projectAnswerValidatorBlocksSuspendedExpiredAndMaxAnswersAndMissingRequired() {
		AnswerService answerService = mock(AnswerService.class);
		ClassResourceService classResourceService = mock(ClassResourceService.class);
		AnswerLimitGuard limitGuard = new AnswerLimitGuard(answerService, mock(CookieSigner.class),
				mock(AuthenticationCookieService.class));
		ProjectAnswerValidator validator = new ProjectAnswerValidator(answerService, mock(AnswerLookup.class),
				limitGuard, mock(ProjectStatisticsService.class), classResourceService, mock(MessageSource.class));

		ProjectView suspended = examProject("p1", null, null);
		suspended.getSetting().setStatus(0);
		ErrorCodeException e1 = assertThrows(ErrorCodeException.class, () -> validator.validateProject(suspended));
		assertEquals(ErrorCode.SurveySuspend, e1.getErrorCode());

		ProjectView maxed = examProject("p1", null, null);
		maxed.getSetting().getAnswerSetting().setMaxAnswers(10L);
		when(answerService.count(org.mockito.ArgumentMatchers.any())).thenReturn(10L);
		ErrorCodeException e2 = assertThrows(ErrorCodeException.class, () -> validator.validateProject(maxed));
		assertEquals(ErrorCode.ExceededMaxAnswers, e2.getErrorCode());

		ProjectView expired = examProject("p1", null, null);
		expired.getSetting().getAnswerSetting().setEndTime(new Date().getTime() - 60_000L);
		when(answerService.count(org.mockito.ArgumentMatchers.any())).thenReturn(0L);
		ErrorCodeException e3 = assertThrows(ErrorCodeException.class, () -> validator.validateProject(expired));
		assertEquals(ErrorCode.ExceededEndTime, e3.getErrorCode());

		ProjectView reqProject = examProject("p1", null, null);
		SurveySchema q = SurveySchema.builder()
			.id("q1")
			.type(SurveySchema.QuestionType.Radio)
			.title("必答题")
			.attribute(SurveySchema.Attribute.builder().required(true).build())
			.children(List.of(SurveySchema.builder().id("o1").type(SurveySchema.QuestionType.Option).title("A").build()))
			.build();
		reqProject.setSurvey(SurveySchema.builder().id("root").type(SurveySchema.QuestionType.Survey)
			.children(List.of(q)).build());
		AnswerRequest missing = new AnswerRequest();
		missing.setTempSave(1);
		missing.setAnswer(new LinkedHashMap<>());
		assertThrows(RuntimeException.class, () -> validator.validateAnswer(reqProject, missing));

		AnswerRequest draft = new AnswerRequest();
		draft.setTempSave(0);
		draft.setAnswer(new LinkedHashMap<>());
		validator.validateAnswer(reqProject, draft);
		assertTrue(true);
	}

	private static ProjectView examProject(String id, Integer maxMin, Integer minMin) {
		ProjectView p = new ProjectView();
		p.setId(id);
		p.setMode(ProjectModeEnum.exam);
		ProjectSetting setting = new ProjectSetting();
		setting.setStatus(1);
		setting.setAnswerSetting(new ProjectSetting.AnswerSetting());
		ProjectSetting.ExamSetting exam = new ProjectSetting.ExamSetting();
		exam.setMaxSubmitMinutes(maxMin);
		exam.setMinSubmitMinutes(minMin);
		setting.setExamSetting(exam);
		p.setSetting(setting);
		return p;
	}

	private static Answer answerWithStart(long startMs) {
		Answer a = new Answer();
		AnswerMetaInfo meta = new AnswerMetaInfo();
		AnswerMetaInfo.AnswerInfo info = new AnswerMetaInfo.AnswerInfo();
		info.setStartTime(startMs);
		meta.setAnswerInfo(info);
		a.setMetaInfo(meta);
		return a;
	}

}
