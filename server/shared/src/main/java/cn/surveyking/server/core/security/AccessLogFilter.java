// 记录 HTTP 请求的单行结构化访问日志并向 MDC 写入当前操作者标识。
package cn.surveyking.server.core.security;

import cn.surveyking.server.core.uitls.IPUtils;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/** 在认证过滤器之后记录请求摘要日志，并过滤静态资源与 favicon。 */
@Component
public class AccessLogFilter extends OncePerRequestFilter {

	public static final String MDC_ACTOR_KEY = "actor";

	private static final Logger ACCESS_LOG = LoggerFactory.getLogger("ACCESS_LOG");

	private static final long SLOW_THRESHOLD_MS = 1000L;

	@Override
	protected boolean shouldNotFilter(HttpServletRequest request) {
		String uri = request.getRequestURI();
		if (uri == null) {
			return true;
		}
		return "/favicon.ico".equals(uri) || uri.startsWith("/assets/") || uri.endsWith(".js") || uri.endsWith(".css")
				|| uri.endsWith(".png") || uri.endsWith(".svg") || uri.endsWith(".woff2") || uri.endsWith(".woff");
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		long startMs = System.currentTimeMillis();
		String actor = resolveActor(request);
		MDC.put(MDC_ACTOR_KEY, actor);
		try {
			chain.doFilter(request, response);
		}
		finally {
			long costMs = System.currentTimeMillis() - startMs;
			String ip = IPUtils.getClientIpAddress(request);
			int status = response.getStatus();
			if (costMs > SLOW_THRESHOLD_MS) {
				ACCESS_LOG.warn("method={} uri={} status={} costMs={} ip={} slow=true", request.getMethod(),
						request.getRequestURI(), status, costMs, ip);
			}
			else {
				ACCESS_LOG.info("method={} uri={} status={} costMs={} ip={}", request.getMethod(),
						request.getRequestURI(), status, costMs, ip);
			}
			MDC.remove(MDC_ACTOR_KEY);
		}
	}

	private static String resolveActor(HttpServletRequest request) {
		if (SecurityContextUtils.isAuthenticated()) {
			String userId = SecurityContextUtils.getUserId();
			if (StringUtils.hasText(userId)) {
				return userId;
			}
		}
		if (request != null && request.getCookies() != null) {
			for (Cookie cookie : request.getCookies()) {
				if ("sk-anon".equals(cookie.getName()) && StringUtils.hasText(cookie.getValue())) {
					String val = cookie.getValue();
					return "anon:" + (val.length() > 8 ? val.substring(0, 8) : val);
				}
			}
		}
		return "guest";
	}

}
