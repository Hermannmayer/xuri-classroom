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

	@Value("${surveyking.rate-limit.temp-save-max-per-minute:60}")
	private int maxTempSavePerMinute = 60;

	@Value("${surveyking.rate-limit.ip-fallback-max-per-minute:400}")
	private int maxIpFallbackPerMinute = 400;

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
		String ip = IPUtils.getClientIpAddress(request);
		String actorKey = resolveActorKey(request, ip);
		String bucketKey = actorKey + rule.suffix();

		if (!rateLimiter.tryAcquire(bucketKey, rule.limit(), WINDOW_MS)) {
			log.warn("rate limit exceeded: actor={}, uri={}, limit={}/minute", actorKey, request.getRequestURI(),
					rule.limit());
			writeTooManyRequests(response);
			return;
		}
		int ipLimit = Math.min(rule.limit(), maxIpFallbackPerMinute);
		if (actorKey.startsWith("anon:") && !rateLimiter.tryAcquire("ip:" + ip + rule.suffix(), ipLimit, WINDOW_MS)) {
			log.warn("ip rate limit exceeded for anonymous actor: ip={}, uri={}, limit={}/minute", ip,
					request.getRequestURI(), ipLimit);
			writeTooManyRequests(response);
			return;
		}
		chain.doFilter(request, response);
	}

	private static String resolveActorKey(HttpServletRequest request, String ip) {
		if (SecurityContextUtils.isAuthenticated()) {
			return SecurityContextUtils.getUserId();
		}
		if (request != null && request.getCookies() != null) {
			for (jakarta.servlet.http.Cookie cookie : request.getCookies()) {
				if ("sk-anon".equals(cookie.getName()) && org.springframework.util.StringUtils.hasText(cookie.getValue())) {
					String val = cookie.getValue();
					return "anon:" + (val.length() > 16 ? val.substring(0, 16) : val);
				}
			}
		}
		return "ip:" + ip;
	}

	private RateRule resolveRule(String uri) {
		if (uri == null) {
			return null;
		}
		if (uri.startsWith(SAVE_ANSWER_PATH)) {
			return new RateRule("|submit", maxSubmitPerMinute);
		}
		if (uri.startsWith(TEMP_SAVE_ANSWER_PATH)) {
			return new RateRule("|tempsave", maxTempSavePerMinute);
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
