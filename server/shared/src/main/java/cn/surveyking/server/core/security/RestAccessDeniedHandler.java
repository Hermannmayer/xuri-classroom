package cn.surveyking.server.core.security;

import cn.surveyking.server.core.common.ApiResponse;
import cn.surveyking.server.core.constant.ErrorCode;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** Spring Security 过滤器层 403 统一返回 JSON 信封，避免裸英文或 HTML 响应。 */
@Component("restAccessDeniedHandler")
@RequiredArgsConstructor
public class RestAccessDeniedHandler implements AccessDeniedHandler {

	private final ObjectMapper objectMapper;

	@Override
	public void handle(HttpServletRequest request, HttpServletResponse response,
			AccessDeniedException accessDeniedException) throws IOException, ServletException {
		response.setContentType("application/json;charset=UTF-8");
		response.setStatus(HttpServletResponse.SC_FORBIDDEN);
		ApiResponse<String> apiResponse = new ApiResponse<>(ErrorCode.PERMISSION_DENIED.code,
				ErrorCode.PERMISSION_DENIED.message);
		response.getOutputStream().write(objectMapper.writeValueAsString(apiResponse).getBytes(StandardCharsets.UTF_8));
	}

}
