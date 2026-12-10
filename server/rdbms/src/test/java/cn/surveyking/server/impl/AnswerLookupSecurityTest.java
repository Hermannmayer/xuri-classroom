// 验证 AnswerLookup 对实名答卷与匿名签名 Cookie 的归属访问控制。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.security.CookieSigner;
import cn.surveyking.server.core.security.JwtTokenUtil;
import cn.surveyking.server.domain.dto.AnswerQuery;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.UserInfo;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.service.AnonymousIdentityService;
import cn.surveyking.server.service.AnswerService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import tools.jackson.databind.ObjectMapper;

import java.util.Collections;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AnswerLookupSecurityTest {

	private static final String TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";

	private AnswerService answerService;

	private AnswerMapper answerMapper;

	private AnonymousIdentityService anonymousIdentityService;

	private CookieSigner cookieSigner;

	private AnswerLookup answerLookup;

	@BeforeEach
	void setUp() {
		answerService = mock(AnswerService.class);
		answerMapper = mock(AnswerMapper.class);
		anonymousIdentityService = mock(AnonymousIdentityService.class);

		JwtTokenUtil jwtTokenUtil = new JwtTokenUtil(new ObjectMapper());
		ReflectionTestUtils.setField(jwtTokenUtil, "configuredJwtSecret", TEST_SECRET);
		ReflectionTestUtils.invokeMethod(jwtTokenUtil, "initJwtSecret");
		cookieSigner = new CookieSigner(jwtTokenUtil);
		ReflectionTestUtils.invokeMethod(cookieSigner, "init");

		answerLookup = new AnswerLookup(answerService, answerMapper, cookieSigner, anonymousIdentityService);
	}

	@AfterEach
	void cleanUp() {
		SecurityContextHolder.clearContext();
		RequestContextHolder.resetRequestAttributes();
	}

	@Test
	void realNameAnswerRejectsNonOwnerEvenWithValidSignedCookie() {
		AnswerView view = new AnswerView();
		view.setId("ans1");
		view.setProjectId("proj1");
		view.setCreateBy("user-1");
		when(answerService.getAnswer(any(AnswerQuery.class))).thenReturn(view);

		UserInfo otherUser = new UserInfo("user-2");
		SecurityContextHolder.getContext()
			.setAuthentication(new UsernamePasswordAuthenticationToken(otherUser, null, Collections.emptyList()));

		String signedCookie = cookieSigner.sign("random", "proj1", "ans1");
		MockHttpServletRequest request = new MockHttpServletRequest();
		request.setCookies(new Cookie(AppConsts.COOKIE_RANDOM_PROJECT_PREFIX + "proj1", signedCookie));
		RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

		assertThrows(AccessDeniedException.class, () -> answerLookup.getAnswerForProject("proj1", "ans1"));
	}

	@Test
	void anonymousAnswerRejectsForgedPlaintextCookieAndAcceptsSignedCookie() {
		AnswerView view = new AnswerView();
		view.setId("ans1");
		view.setProjectId("proj1");
		view.setCreateBy(null);
		when(answerService.getAnswer(any(AnswerQuery.class))).thenReturn(view);
		when(anonymousIdentityService.currentSubjectId()).thenReturn(null);

		MockHttpServletRequest forgedRequest = new MockHttpServletRequest();
		forgedRequest.setCookies(new Cookie(AppConsts.COOKIE_RANDOM_PROJECT_PREFIX + "proj1", "ans1"));
		RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(forgedRequest));
		assertThrows(AccessDeniedException.class, () -> answerLookup.getAnswerForProject("proj1", "ans1"));

		String signedCookie = cookieSigner.sign("random", "proj1", "ans1");
		MockHttpServletRequest validRequest = new MockHttpServletRequest();
		validRequest.setCookies(new Cookie(AppConsts.COOKIE_RANDOM_PROJECT_PREFIX + "proj1", signedCookie));
		RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(validRequest));
		AnswerView result = answerLookup.getAnswerForProject("proj1", "ans1");
		assertEquals("ans1", result.getId());
	}

}
