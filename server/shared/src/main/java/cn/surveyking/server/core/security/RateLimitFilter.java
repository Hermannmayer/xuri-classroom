package cn.surveyking.server.core.security;

import cn.surveyking.server.core.uitls.IPUtils;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

@Slf4j
@Component
@RequiredArgsConstructor
public class RateLimitFilter extends OncePerRequestFilter {

	private static final String[] GUARDED_PREFIXES = { "/api/repo", "/api/template", "/api/project" };

	private static final String QUESTION_PREFIX = "/api/public/question";

	private static final String SAVE_ANSWER_PATH = "/api/public/saveAnswer";

	private static final String TEMP_SAVE_ANSWER_PATH = "/api/public/tempSaveAnswer";

	private static final String PROJECT_OUTLINE_PATH = "/api/public/projectOutline";

	private static final String LOAD_PROJECT_PATH = "/api/public/loadProject";

	private static final String AI_PREFIX = "/api/ai/";

	private static final String MCP_PATH = "/mcp";

	private static final long WINDOW_MS = 60_000L;

	@Value("${surveyking.rate-limit.question-max-per-minute:240}")
	private int maxQuestionPerMinute = 240;

	@Value("${surveyking.rate-limit.max-per-minute:60}")
	private int maxPerMinute = 60;

	@Value("${surveyking.rate-limit.submit-max-per-minute:30}")
	private int maxSubmitPerMinute = 30;

	@Value("${surveyking.rate-limit.load-max-per-minute:120}")
	private int maxLoadPerMinute = 120;

	@Value("${surveyking.rate-limit.ai-max-per-minute:20}")
	private int maxAiPerMinute = 20;

	@Value("${surveyking.rate-limit.mcp-max-per-minute:60}")
	private int maxMcpPerMinute = 60;

	private final RateLimiter rateLimiter;

	@Override
	protected boolean shouldNotFilter(HttpServletRequest request) {
		return resolveRule(request.getRequestURI()) == null;
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		RateRule rule = resolveRule(request.getRequestURI());
		if (rule == null) {
			chain.doFilter(request, response);
			return;
		}
		String userId = SecurityContextUtils.isAuthenticated() ? SecurityContextUtils.getUserId()
				: "ip:" + IPUtils.getClientIpAddress(request);
		String bucketKey = userId + rule.suffix();

		if (!rateLimiter.tryAcquire(bucketKey, rule.limit(), WINDOW_MS)) {
			log.warn("rate limit exceeded: userId={}, uri={}, limit={}/minute", userId, request.getRequestURI(),
					rule.limit());
			writeTooManyRequests(response);
			return;
		}
		chain.doFilter(request, response);
	}

	private RateRule resolveRule(String uri) {
		if (uri == null) {
			return null;
		}
		if (uri.startsWith(SAVE_ANSWER_PATH) || uri.startsWith(TEMP_SAVE_ANSWER_PATH)) {
			return new RateRule("|submit", maxSubmitPerMinute);
		}
		if (uri.startsWith(PROJECT_OUTLINE_PATH) || uri.startsWith(LOAD_PROJECT_PATH)) {
			return new RateRule("|load", maxLoadPerMinute);
		}
		if (uri.startsWith(AI_PREFIX)) {
			return new RateRule("|ai", maxAiPerMinute);
		}
		if (MCP_PATH.equals(uri) || uri.startsWith(MCP_PATH + "/")) {
			return new RateRule("|mcp", maxMcpPerMinute);
		}
		if (uri.startsWith(QUESTION_PREFIX)) {
			return new RateRule("|q", maxQuestionPerMinute);
		}
		for (String prefix : GUARDED_PREFIXES) {
			if (uri.startsWith(prefix)) {
				return new RateRule("", maxPerMinute);
			}
		}
		return null;
	}

	/** 和全局响应保持一致的信封格式：{code,message,data}，HTTP 状态用 429 便于前端/网关识别 */
	private void writeTooManyRequests(HttpServletResponse response) throws IOException {
		response.setStatus(429);
		response.setCharacterEncoding(StandardCharsets.UTF_8.name());
		response.setContentType("application/json;charset=UTF-8");
		response.getWriter().write("{\"code\":4290,\"message\":\"请求过于频繁，请稍后再试\",\"data\":null}");
	}

	private record RateRule(String suffix, int limit) {
	}

}
