package cn.surveyking.server.core.security;

import cn.surveyking.server.core.common.ApiResponse;
import cn.surveyking.server.core.constant.ErrorCode;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AccountExpiredException;
import org.springframework.security.authentication.CredentialsExpiredException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.LockedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

@Component("restAuthenticationEntryPoint")
@RequiredArgsConstructor
public class RestAuthenticationEntryPoint implements AuthenticationEntryPoint {

	public static final String ATTR_AUTH_FAILURE = "sk.auth.failure";

	public static final String FAILURE_TOKEN_EXPIRED = "token_expired";

	private final ObjectMapper objectMapper;

	@Override
	public void commence(HttpServletRequest request, HttpServletResponse response,
			AuthenticationException authenticationException) throws IOException, ServletException {
		ErrorCode errorCode = classify(request, authenticationException);
		response.setContentType("application/json;charset=UTF-8");
		response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
		ApiResponse<String> apiResponse = new ApiResponse<>(errorCode.code, errorCode.message);
		response.getOutputStream().write(objectMapper.writeValueAsString(apiResponse).getBytes(StandardCharsets.UTF_8));
	}

	private static ErrorCode classify(HttpServletRequest request, AuthenticationException ex) {
		if (ex instanceof DisabledException || ex instanceof LockedException || ex instanceof AccountExpiredException) {
			return ErrorCode.AUTH_ACCOUNT_UNAVAILABLE;
		}
		if (ex instanceof CredentialsExpiredException) {
			return ErrorCode.AUTH_CREDENTIALS_EXPIRED;
		}
		if (FAILURE_TOKEN_EXPIRED.equals(request.getAttribute(ATTR_AUTH_FAILURE))) {
			return ErrorCode.AUTH_TOKEN_EXPIRED;
		}
		return ErrorCode.AUTH_REQUIRED;
	}

}
