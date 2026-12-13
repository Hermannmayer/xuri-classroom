// 演示站保护模式拦截器：在 xuri.demo.enabled=true 时拦截高危写操作与超限上传，并对未配置 Key 的 AI 请求返回友好提示。
package cn.surveyking.server.core.aop;

import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.SystemInfo;
import cn.surveyking.server.service.SystemService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.MultipartHttpServletRequest;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.Set;

@Configuration
@RequiredArgsConstructor
public class DemoModeInterceptor implements HandlerInterceptor, WebMvcConfigurer {

	private static final long MAX_DEMO_UPLOAD_BYTES = 2L * 1024L * 1024L;

	private static final Set<String> PROTECTED_USERNAMES = Set.of("demo_admin", "demo_teacher", "demo_student",
			"admin");

	private final SystemService systemService;

	@Value("${api.prefix:/api}")
	private String apiPrefix;

	@Value("${xuri.demo.enabled:false}")
	private boolean demoMode;

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		String prefix = apiPrefix.endsWith("/") ? apiPrefix.substring(0, apiPrefix.length() - 1) : apiPrefix;
		registry.addInterceptor(this).addPathPatterns(prefix + "/**");
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		if (!demoMode) {
			return true;
		}
		String uri = request.getRequestURI();
		String method = request.getMethod();

		if ("POST".equalsIgnoreCase(method) || "PUT".equalsIgnoreCase(method) || "DELETE".equalsIgnoreCase(method)) {
			if (isBlockedSystemOrRoleUri(uri) || isBlockedUserMutation(request, uri)) {
				throw new ResponseStatusException(HttpStatus.FORBIDDEN, "演示环境已锁定该操作");
			}
			if (uri.contains("/upload") && isUploadTooLarge(request)) {
				throw new ResponseStatusException(HttpStatus.FORBIDDEN, "演示环境单文件上传限制为 2MB 以内");
			}
		}

		if ("POST".equalsIgnoreCase(method) && uri.contains("/ai/") && !hasDemoAiKey()) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN, "演示环境未开启真实模型调用");
		}
		return true;
	}

	private boolean isBlockedSystemOrRoleUri(String uri) {
		return uri.endsWith("/system/update")
				|| uri.endsWith("/system/aiSetting")
				|| uri.endsWith("/system/oauthSetting")
				|| uri.endsWith("/system/role/create")
				|| uri.endsWith("/system/role/update")
				|| uri.endsWith("/system/role/delete");
	}

	private boolean isBlockedUserMutation(HttpServletRequest request, String uri) {
		if (uri.endsWith("/user/updatePassword") || uri.endsWith("/system/user/resetPassword")) {
			String currentUser = SecurityContextUtils.getUsername();
			if (currentUser != null && PROTECTED_USERNAMES.contains(currentUser)) {
				return true;
			}
		}
		if (uri.endsWith("/system/user/update") || uri.endsWith("/system/user/delete")) {
			String username = request.getParameter("username");
			if (username != null && PROTECTED_USERNAMES.contains(username)) {
				return true;
			}
			String currentUser = SecurityContextUtils.getUsername();
			if (currentUser != null && PROTECTED_USERNAMES.contains(currentUser)) {
				return true;
			}
		}
		return false;
	}

	private boolean isUploadTooLarge(HttpServletRequest request) {
		if (request.getContentLengthLong() > MAX_DEMO_UPLOAD_BYTES) {
			return true;
		}
		if (request instanceof MultipartHttpServletRequest multipartRequest) {
			for (MultipartFile file : multipartRequest.getFileMap().values()) {
				if (file != null && file.getSize() > MAX_DEMO_UPLOAD_BYTES) {
					return true;
				}
			}
		}
		return false;
	}

	private boolean hasDemoAiKey() {
		SystemInfo.AiSetting aiSetting = systemService.getSystemAiSetting();
		if (aiSetting == null) {
			return false;
		}
		return StringUtils.hasText(aiSetting.getApiKey()) || StringUtils.hasText(aiSetting.getToken());
	}

}
