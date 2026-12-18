package cn.surveyking.server.core.config;

import cn.surveyking.server.core.uitls.SecurityContextUtils;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * 仅为部署初始化与系统管理接口（/api/system/**、/api/public/setup/**）附带开源归属响应头，
 * 避免在普通考试、答题与教师日常业务接口中暴露。
 */
@Component
public class AdminAttributionHeaderFilter extends OncePerRequestFilter {

	private static final String HEADER_VALUE = "Xuri-Classroom (https://github.com/Hermannmayer/xuri-classroom | https://gitee.com/MayerHerman/xuri-classroom)";

	@Value("${xuri.oss.header-enabled:true}")
	private boolean headerEnabled;

	@Override
	protected boolean shouldNotFilter(HttpServletRequest request) {
		if (!headerEnabled) {
			return true;
		}
		String uri = request.getRequestURI();
		if (uri == null) {
			return true;
		}
		return !uri.startsWith("/api/system/");
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
			throws ServletException, IOException {
		if (SecurityContextUtils.isAuthenticated() && SecurityContextUtils.isAdmin()) {
			response.setHeader("X-Powered-By", HEADER_VALUE);
		}
		filterChain.doFilter(request, response);
	}

}
