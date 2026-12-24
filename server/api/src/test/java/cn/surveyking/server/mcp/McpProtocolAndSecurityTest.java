package cn.surveyking.server.mcp;

import cn.surveyking.server.core.audit.AuditRecorder;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.security.RateLimiter;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.UserInfo;
import cn.surveyking.server.domain.model.ApiToken;
import cn.surveyking.server.service.ApiIdempotencyService;
import cn.surveyking.server.service.ApiTokenService;
import cn.surveyking.server.service.UserService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 验证 MCP 令牌鉴权、试卷 Schema 校验与 JSON-RPC 协议分发及错误码。 */
class McpProtocolAndSecurityTest {

	@AfterEach
	void clear() {
		SecurityContextHolder.clearContext();
	}

	@Test
	void tokenResolverEnforcesBearerAndActiveUserAndUpdatesLastUsed() {
		ApiTokenService tokenService = mock(ApiTokenService.class);
		UserService userService = mock(UserService.class);
		McpTokenResolver resolver = new McpTokenResolver(tokenService, userService);

		assertThrows(McpUnauthorizedException.class, () -> resolver.resolve(new MockHttpServletRequest()));

		MockHttpServletRequest invalidPrefix = new MockHttpServletRequest();
		invalidPrefix.addHeader("Authorization", "Basic abc");
		assertThrows(McpUnauthorizedException.class, () -> resolver.resolve(invalidPrefix));

		MockHttpServletRequest badToken = new MockHttpServletRequest();
		badToken.addHeader("Authorization", "Bearer dead");
		when(tokenService.authenticate("dead")).thenReturn(null);
		assertThrows(McpUnauthorizedException.class, () -> resolver.resolve(badToken));

		MockHttpServletRequest okReq = new MockHttpServletRequest();
		okReq.addHeader("Authorization", "Bearer sk-valid");
		ApiToken token = new ApiToken();
		token.setId("t1");
		token.setName("bot");
		token.setUserId("u1");
		token.setScopes("project:read,answer:read");
		when(tokenService.authenticate("sk-valid")).thenReturn(token);
		UserInfo user = new UserInfo();
		user.setUserId("u1");
		user.setName("老师");
		user.setStatus(1);
		when(userService.loadUserById("u1")).thenReturn(user);

		McpCaller caller = resolver.resolve(okReq);
		assertEquals("u1", caller.userId());
		assertEquals(List.of("project:read", "answer:read"), caller.scopes());
		verify(tokenService).touchLastUsed("t1");
	}

	@Test
	void schemaValidatorReportsEmptyMissingScoreDuplicateIdAndAcceptsValidExam() {
		assertEquals(Boolean.FALSE, McpSchemaValidator.check(null, ProjectModeEnum.exam).get("ok"));

		SurveySchema bad = SurveySchema.builder()
			.id("root")
			.type(SurveySchema.QuestionType.Survey)
			.children(List.of(
					SurveySchema.builder().id("q1").type(SurveySchema.QuestionType.Radio).title("题1").build(),
					SurveySchema.builder().id("q1").type(SurveySchema.QuestionType.Radio).title("题2").build()))
			.build();
		Map<String, Object> badResult = McpSchemaValidator.check(bad, ProjectModeEnum.exam);
		assertEquals(Boolean.FALSE, badResult.get("ok"));
		assertFalse(((List<?>) badResult.get("errors")).isEmpty());

		SurveySchema valid = SurveySchema.builder()
			.id("root")
			.type(SurveySchema.QuestionType.Survey)
			.children(List.of(SurveySchema.builder()
				.id("q1")
				.type(SurveySchema.QuestionType.Radio)
				.title("单选")
				.attribute(SurveySchema.Attribute.builder().examScore(5.0).examCorrectAnswer("o1").build())
				.children(List.of(SurveySchema.builder().id("o1").type(SurveySchema.QuestionType.Option).title("A").build()))
				.build()))
			.build();
		assertEquals(Boolean.TRUE, McpSchemaValidator.check(valid, ProjectModeEnum.exam).get("ok"));
	}

	@Test
	void mcpServerDispatchesInitializePingAndHandlesInvalidJsonAndUnknownMethod() {
		McpTokenResolver resolver = mock(McpTokenResolver.class);
		RateLimiter rateLimiter = mock(RateLimiter.class);
		when(rateLimiter.tryAcquire(anyString(), anyInt(), anyLong())).thenReturn(true);
		when(resolver.resolve(org.mockito.ArgumentMatchers.any()))
			.thenReturn(new McpCaller("t1", "bot", "u1", "老师", List.of()));

		McpServer server = new McpServer(resolver, mock(McpTools.class), mock(ApiIdempotencyService.class),
				mock(cn.surveyking.server.core.extension.spi.SystemCapabilityProvider.class), mock(AuditRecorder.class),
				new ObjectMapper());
		org.springframework.test.util.ReflectionTestUtils.setField(server, "rateLimiter", rateLimiter);
		MockHttpServletRequest req = new MockHttpServletRequest();

		McpServer.HttpResult init = server.handle("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\"}", req);
		assertEquals(200, init.status());
		assertTrue(init.body().contains("protocolVersion"));

		McpServer.HttpResult badJson = server.handle("{bad", req);
		assertTrue(badJson.body().contains("-32700"));

		McpServer.HttpResult unknown = server.handle("{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"nope/x\"}", req);
		assertTrue(unknown.body().contains("-32601"));

		McpServer.HttpResult batch = server.handle("[]", req);
		assertTrue(batch.body().contains("-32600"));
	}

}
