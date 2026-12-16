package cn.surveyking.server.core.mvc.advice;

import cn.surveyking.server.core.common.ApiResponse;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.ResponseCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.exception.InternalServerError;
import cn.surveyking.server.core.exception.OperationRestrictedException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import jakarta.validation.ValidationException;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.NoHandlerFoundException;
import tools.jackson.core.JacksonException;
import tools.jackson.core.exc.StreamReadException;
import tools.jackson.databind.exc.InvalidFormatException;
import tools.jackson.databind.exc.MismatchedInputException;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Date;
import java.util.List;
import java.util.stream.Collectors;

@ControllerAdvice
@Slf4j
public class GlobalExceptionHandler {

	@ExceptionHandler(NoHandlerFoundException.class)
	public ResponseEntity<ApiResponse<String>> handleError404(HttpServletRequest request, Exception e) {
		return ResponseEntity.status(HttpStatus.NOT_FOUND)
				.body(new ApiResponse<>(ResponseCode.NOT_FOUND.code, "接口不存在：" + request.getRequestURI()));
	}

	/** 静态资源未找到返回 404 并降级为 debug。 */
	@ExceptionHandler(org.springframework.web.servlet.resource.NoResourceFoundException.class)
	public ResponseEntity<ApiResponse<String>> handleNoResourceFound(HttpServletRequest request,
			org.springframework.web.servlet.resource.NoResourceFoundException e) {
		log.debug("NoResourceFoundException uri={}", request.getRequestURI());
		return ResponseEntity.status(HttpStatus.NOT_FOUND)
				.body(new ApiResponse<>(ResponseCode.NOT_FOUND.code, "资源不存在：" + request.getRequestURI()));
	}

	@ExceptionHandler(ConstraintViolationException.class)
	public ResponseEntity<ApiResponse<String>> handleConstraintViolationException(HttpServletRequest request,
			ConstraintViolationException ex) {
		String detail = ex.getConstraintViolations() == null ? ""
				: ex.getConstraintViolations().stream().limit(3).map(GlobalExceptionHandler::formatConstraintViolation)
						.collect(Collectors.joining("；"));
		String message = StringUtils.isNotBlank(detail) ? "参数校验失败：" + detail : ErrorCode.REQUEST_VALIDATION_FAILED.message;
		log.warn("ConstraintViolationException uri={} actor={} ip={} message={}", request.getRequestURI(),
				org.slf4j.MDC.get("actor"), cn.surveyking.server.core.uitls.IPUtils.getClientIpAddress(request),
				message);
		return ResponseEntity.status(HttpStatus.BAD_REQUEST)
				.body(new ApiResponse<>(ErrorCode.REQUEST_VALIDATION_FAILED.code, message));
	}

	@ExceptionHandler(ValidationException.class)
	public ResponseEntity<ApiResponse<String>> handleValidationException(HttpServletRequest request,
			ValidationException ex) {
		log.warn("ValidationException uri={} actor={} ip={} message={}", request.getRequestURI(),
				org.slf4j.MDC.get("actor"), cn.surveyking.server.core.uitls.IPUtils.getClientIpAddress(request),
				ex.getMessage());
		return ResponseEntity.status(HttpStatus.BAD_REQUEST)
				.body(new ApiResponse<>(ResponseCode.FAIL.code, ex.getMessage()));
	}

	@ExceptionHandler(IllegalArgumentException.class)
	public ResponseEntity<ApiResponse<String>> handleIllegalArgumentException(HttpServletRequest request,
			IllegalArgumentException ex) {
		String raw = StringUtils.trimToEmpty(ex.getMessage());
		String message = containsChinese(raw) ? raw : ErrorCode.REQUEST_ARGUMENT_INVALID.message;
		log.warn("IllegalArgumentException uri={} actor={} ip={} message={}", request.getRequestURI(),
				org.slf4j.MDC.get("actor"), cn.surveyking.server.core.uitls.IPUtils.getClientIpAddress(request), raw);
		return ResponseEntity.status(HttpStatus.BAD_REQUEST)
				.body(new ApiResponse<>(ErrorCode.REQUEST_ARGUMENT_INVALID.code, message));
	}

	@ExceptionHandler(MissingServletRequestParameterException.class)
	public ResponseEntity<ApiResponse<String>> handleMissingServletRequestParameterException(HttpServletRequest request,
			MissingServletRequestParameterException ex) {
		String message = "缺少必填参数：" + ex.getParameterName();
		log.warn("MissingServletRequestParameterException uri={} param={} message={}", request.getRequestURI(),
				ex.getParameterName(), ex.getMessage());
		return ResponseEntity.status(HttpStatus.BAD_REQUEST)
				.body(new ApiResponse<>(ErrorCode.REQUEST_PARAM_MISSING.code, message));
	}

	@ExceptionHandler(MethodArgumentTypeMismatchException.class)
	public ResponseEntity<ApiResponse<String>> handleMethodArgumentTypeMismatchException(HttpServletRequest request,
			MethodArgumentTypeMismatchException ex) {
		String expected = expectedTypeHint(ex.getRequiredType());
		String message = "参数 " + ex.getName() + " 类型不正确" + (StringUtils.isNotBlank(expected) ? "（" + expected + "）" : "");
		log.warn("MethodArgumentTypeMismatchException uri={} param={} requiredType={} message={}",
				request.getRequestURI(), ex.getName(), ex.getRequiredType(), ex.getMessage());
		return ResponseEntity.status(HttpStatus.BAD_REQUEST)
				.body(new ApiResponse<>(ErrorCode.REQUEST_PARAM_TYPE_MISMATCH.code, message));
	}

	@ExceptionHandler(MethodArgumentNotValidException.class)
	public ResponseEntity<ApiResponse<String>> handleMethodArgumentNotValidException(HttpServletRequest request,
			MethodArgumentNotValidException ex) {
		List<FieldError> fieldErrors = ex.getBindingResult().getFieldErrors();
		String detail = fieldErrors.stream().limit(3).map(GlobalExceptionHandler::formatFieldError)
				.collect(Collectors.joining("；"));
		String message = StringUtils.isNotBlank(detail) ? "参数校验失败：" + detail : ErrorCode.REQUEST_VALIDATION_FAILED.message;
		log.warn("MethodArgumentNotValidException uri={} message={}", request.getRequestURI(), message);
		return ResponseEntity.status(HttpStatus.BAD_REQUEST)
				.body(new ApiResponse<>(ErrorCode.REQUEST_VALIDATION_FAILED.code, message));
	}

	/** 请求体不是合法 JSON / 反序列化失败：识别客户端中断并解析具体字段与格式原因。 */
	@ExceptionHandler(HttpMessageNotReadableException.class)
	public ResponseEntity<ApiResponse<String>> handleHttpMessageNotReadableException(HttpServletRequest request,
			HttpMessageNotReadableException ex) {
		if (isClientAbort(ex)) {
			log.warn("HttpMessageNotReadableException client abort uri={} actor={} ip={}", request.getRequestURI(),
					org.slf4j.MDC.get("actor"), cn.surveyking.server.core.uitls.IPUtils.getClientIpAddress(request));
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(new ApiResponse<>(ErrorCode.REQUEST_BODY_MALFORMED.code, "请求传输中断，请重试"));
		}

		log.warn("HttpMessageNotReadableException uri={} message={}", request.getRequestURI(), ex.getMessage());

		InvalidFormatException ife = findCause(ex, InvalidFormatException.class);
		if (ife != null) {
			String field = extractJacksonPath(ife.getPath());
			String message = formatInvalidFieldMessage(field, ife.getTargetType());
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(new ApiResponse<>(ErrorCode.REQUEST_FIELD_FORMAT_ERROR.code, message));
		}

		MismatchedInputException mie = findCause(ex, MismatchedInputException.class);
		if (mie != null) {
			String field = extractJacksonPath(mie.getPath());
			if (StringUtils.isNotBlank(field)) {
				return ResponseEntity.status(HttpStatus.BAD_REQUEST)
						.body(new ApiResponse<>(ErrorCode.REQUEST_FIELD_FORMAT_ERROR.code, "字段 " + field + " 类型不匹配"));
			}
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(new ApiResponse<>(ErrorCode.REQUEST_BODY_MALFORMED.code, "请求体结构不正确，请检查提交的数据格式"));
		}

		StreamReadException sre = findCause(ex, StreamReadException.class);
		if (sre != null) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(new ApiResponse<>(ErrorCode.REQUEST_BODY_MALFORMED.code, "请求体 JSON 语法错误"));
		}

		if (ex.getMessage() != null && ex.getMessage().contains("Required request body is missing")) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(new ApiResponse<>(ErrorCode.REQUEST_BODY_MALFORMED.code, "缺少请求体数据"));
		}

		return ResponseEntity.status(HttpStatus.BAD_REQUEST)
				.body(new ApiResponse<>(ErrorCode.REQUEST_BODY_MALFORMED.code, "请求体格式无法解析，请检查提交的参数"));
	}

	@ExceptionHandler(MaxUploadSizeExceededException.class)
	public ResponseEntity<ApiResponse<String>> handleMaxUploadSizeExceededException(HttpServletRequest request,
			MaxUploadSizeExceededException ex) {
		log.warn("MaxUploadSizeExceededException uri={} message={}", request.getRequestURI(), ex.getMessage());
		return ResponseEntity.status(HttpStatus.valueOf(413))
				.body(new ApiResponse<>(ErrorCode.REQUEST_UPLOAD_TOO_LARGE.code, ErrorCode.REQUEST_UPLOAD_TOO_LARGE.message));
	}

	private static boolean isClientAbort(Throwable ex) {
		Throwable cur = ex;
		while (cur != null) {
			String name = cur.getClass().getSimpleName();
			if ("ClientAbortException".equals(name) || cur instanceof java.io.EOFException
					|| cur instanceof java.net.SocketTimeoutException) {
				return true;
			}
			cur = cur.getCause();
		}
		return false;
	}

	private static <T extends Throwable> T findCause(Throwable ex, Class<T> targetType) {
		Throwable cur = ex;
		while (cur != null) {
			if (targetType.isInstance(cur)) {
				return targetType.cast(cur);
			}
			if (cur.getCause() == cur) {
				break;
			}
			cur = cur.getCause();
		}
		return null;
	}

	private static String extractJacksonPath(List<JacksonException.Reference> path) {
		if (path == null || path.isEmpty()) {
			return "";
		}
		StringBuilder sb = new StringBuilder();
		for (JacksonException.Reference ref : path) {
			if (ref == null) {
				continue;
			}
			if (StringUtils.isNotBlank(ref.getPropertyName())) {
				if (sb.length() > 0) {
					sb.append('.');
				}
				sb.append(ref.getPropertyName());
			}
			else if (ref.getIndex() >= 0) {
				sb.append('[').append(ref.getIndex()).append(']');
			}
		}
		return sb.toString();
	}

	private static String formatInvalidFieldMessage(String field, Class<?> targetType) {
		String prefix = StringUtils.isNotBlank(field) ? "字段 " + field + " " : "请求参数";
		if (targetType == null) {
			return prefix + "格式不正确";
		}
		if (Date.class.isAssignableFrom(targetType) || LocalDateTime.class.equals(targetType)) {
			return prefix + "日期时间格式错误（期望 yyyy-MM-dd HH:mm:ss）";
		}
		if (LocalDate.class.equals(targetType)) {
			return prefix + "日期格式错误（期望 yyyy-MM-dd）";
		}
		if (LocalTime.class.equals(targetType)) {
			return prefix + "时间格式错误（期望 HH:mm:ss）";
		}
		if (targetType == Integer.class || targetType == int.class || targetType == Long.class
				|| targetType == long.class || targetType == Short.class || targetType == short.class) {
			return prefix + "必须为整数";
		}
		if (Number.class.isAssignableFrom(targetType) || targetType == double.class || targetType == float.class) {
			return prefix + "必须为数字";
		}
		if (targetType == Boolean.class || targetType == boolean.class) {
			return prefix + "必须为布尔值";
		}
		if (targetType.isEnum()) {
			return prefix + "取值不在允许范围内";
		}
		return prefix + "格式不正确";
	}

	private static String expectedTypeHint(Class<?> requiredType) {
		if (requiredType == null) {
			return "";
		}
		if (requiredType == Integer.class || requiredType == int.class || requiredType == Long.class
				|| requiredType == long.class) {
			return "期望为整数";
		}
		if (Number.class.isAssignableFrom(requiredType) || requiredType == double.class || requiredType == float.class) {
			return "期望为数字";
		}
		if (requiredType == Boolean.class || requiredType == boolean.class) {
			return "期望为布尔值";
		}
		if (Date.class.isAssignableFrom(requiredType) || LocalDateTime.class.equals(requiredType)) {
			return "期望日期时间格式 yyyy-MM-dd HH:mm:ss";
		}
		if (LocalDate.class.equals(requiredType)) {
			return "期望日期格式 yyyy-MM-dd";
		}
		return "";
	}

	private static String formatFieldError(FieldError err) {
		String msg = StringUtils.trimToEmpty(err.getDefaultMessage());
		if (StringUtils.isBlank(msg)) {
			return err.getField() + " 格式不正确";
		}
		if (msg.contains(err.getField()) || containsChinese(msg)) {
			return msg;
		}
		return err.getField() + "：" + msg;
	}

	private static String formatConstraintViolation(ConstraintViolation<?> violation) {
		String msg = StringUtils.trimToEmpty(violation.getMessage());
		if (containsChinese(msg)) {
			return msg;
		}
		String path = violation.getPropertyPath() != null ? violation.getPropertyPath().toString() : "";
		int dot = path.lastIndexOf('.');
		String leaf = dot >= 0 ? path.substring(dot + 1) : path;
		return StringUtils.isNotBlank(leaf) ? leaf + "：" + msg : msg;
	}

	private static boolean containsChinese(String text) {
		if (StringUtils.isBlank(text)) {
			return false;
		}
		for (int i = 0; i < text.length(); i++) {
			char c = text.charAt(i);
			if (c >= 0x4E00 && c <= 0x9FA5) {
				return true;
			}
		}
		return false;
	}

	@ExceptionHandler(HttpRequestMethodNotSupportedException.class)
	public ResponseEntity<ApiResponse<String>> handleHttpRequestMethodNotSupportedException(HttpServletRequest request,
			HttpRequestMethodNotSupportedException ex) {
		log.warn("HttpRequestMethodNotSupportedException uri={} method={}", request.getRequestURI(), ex.getMethod());
		return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
				.body(new ApiResponse<>(HttpStatus.METHOD_NOT_ALLOWED.value(), "不支持的请求方式：" + ex.getMethod()));
	}

	@ExceptionHandler(HttpMediaTypeNotSupportedException.class)
	public ResponseEntity<ApiResponse<String>> handleHttpMediaTypeNotSupportedException(HttpServletRequest request,
			HttpMediaTypeNotSupportedException ex) {
		log.warn("HttpMediaTypeNotSupportedException uri={} contentType={}", request.getRequestURI(),
				ex.getContentType());
		return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE)
				.body(new ApiResponse<>(HttpStatus.UNSUPPORTED_MEDIA_TYPE.value(),
						"不支持的请求内容类型：" + ex.getContentType()));
	}

	@ExceptionHandler(AccessDeniedException.class)
	public ResponseEntity<ApiResponse<String>> handleAccessDeniedException(HttpServletRequest request,
			AccessDeniedException ex) {
		log.warn("AccessDeniedException uri={} actor={} ip={} message={}", request.getRequestURI(),
				org.slf4j.MDC.get("actor"), cn.surveyking.server.core.uitls.IPUtils.getClientIpAddress(request),
				ex.getMessage());
		String raw = StringUtils.trimToEmpty(ex.getMessage());
		String message = containsChinese(raw) ? raw : ErrorCode.PERMISSION_DENIED.message;
		return ResponseEntity.status(HttpStatus.FORBIDDEN)
				.body(new ApiResponse<>(ResponseCode.FORBIDDEN.code, message));
	}

	@ExceptionHandler(OperationRestrictedException.class)
	public ResponseEntity<ApiResponse<String>> handleOperationRestrictedException(HttpServletRequest request,
			OperationRestrictedException ex) {
		String message = StringUtils.defaultIfBlank(ex.getMessage(), ErrorCode.OPERATION_RESTRICTED.message);
		log.info("OperationRestrictedException uri={} method={} actor={} message={}", request.getRequestURI(),
				request.getMethod(), org.slf4j.MDC.get("actor"), message);
		return ResponseEntity.status(HttpStatus.FORBIDDEN)
				.body(new ApiResponse<>(ex.getCode(), message));
	}

	@ExceptionHandler(ResponseStatusException.class)
	public ResponseEntity<ApiResponse<String>> handleResponseStatusException(HttpServletRequest request,
			ResponseStatusException ex) {
		int statusCode = ex.getStatusCode().value();
		String message = StringUtils.defaultIfBlank(ex.getReason(), ex.getMessage());
		log.warn("ResponseStatusException uri={} method={} status={} message={}", request.getRequestURI(),
				request.getMethod(), statusCode, message);
		return ResponseEntity.status(ex.getStatusCode()).body(new ApiResponse<>(statusCode, message));
	}

	@ExceptionHandler(ErrorCodeException.class)
	public ResponseEntity<ApiResponse<String>> handleErrorCodeException(HttpServletRequest request,
			ErrorCodeException ex) {
		ErrorCode errorCode = ex.getErrorCode();
		String errorMessage = StringUtils.defaultIfBlank(ex.getMessage(), errorCode.message);
		log.warn("ErrorCodeException uri={} errorCode={} actor={} ip={} message={}", request.getRequestURI(),
				errorCode.code, org.slf4j.MDC.get("actor"),
				cn.surveyking.server.core.uitls.IPUtils.getClientIpAddress(request), errorMessage);
		return ResponseEntity.status(statusFor(errorCode)).body(new ApiResponse<>(errorCode.code, errorMessage));
	}

	@ExceptionHandler(Exception.class)
	public ResponseEntity<ApiResponse<String>> handleInternalServerError(HttpServletRequest request, Exception ex) {
		String requestId = org.slf4j.MDC.get("requestId");
		String traceId = StringUtils.isNotBlank(requestId) ? requestId
				: java.util.UUID.randomUUID().toString().substring(0, 8);
		log.error("handleInternalServerError traceId={} uri={} method={}", traceId, request.getRequestURI(),
				request.getMethod(), ex);
		String reason = ex instanceof InternalServerError ? ex.getMessage() : readableReason(ex);
		String message = "服务处理失败（编号 " + traceId + "）"
				+ (StringUtils.isNotBlank(reason) ? "：" + reason : "")
				+ "。把编号告诉管理员即可在服务端日志里查到完整原因";
		return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
				.body(new ApiResponse<>(ResponseCode.INTERNAL_SERVER_ERROR.code, message));
	}

	/** 把未预期异常压成一句「用户看得懂、又不泄露内部细节」的原因 */
	private static String readableReason(Throwable ex) {
		if (ex == null) {
			return null;
		}
		Throwable root = ex;
		while (root.getCause() != null && root.getCause() != root) {
			root = root.getCause();
		}
		String type = root.getClass().getSimpleName();
		String raw = root.getMessage();
		if (StringUtils.isBlank(raw)) {
			return type;
		}
		String first = raw.split("\\R", 2)[0].trim();

		java.util.regex.Matcher missingColumn = java.util.regex.Pattern
				.compile("Unknown column '([^']+)'", java.util.regex.Pattern.CASE_INSENSITIVE).matcher(first);
		if (missingColumn.find()) {
			return "数据库缺少列 " + missingColumn.group(1) + "：说明数据库结构没有升级到当前程序版本。"
					+ "重启服务会自动补；也可以在「系统设置 → 系统与更新」点「检查并升级数据库结构」。";
		}
		java.util.regex.Matcher missingTable = java.util.regex.Pattern
				.compile("Table '([^']+)' doesn't exist", java.util.regex.Pattern.CASE_INSENSITIVE).matcher(first);
		if (missingTable.find()) {
			return "数据库缺少表 " + missingTable.group(1) + "：说明数据库结构没有升级到当前程序版本。"
					+ "重启服务会自动补；也可以在「系统设置 → 系统与更新」点「检查并升级数据库结构」。";
		}
		if (first.matches("(?i).*(select|insert|update|delete)\\s+.*|.*jdbc.*|.*sqlstate.*|.*sqlexception.*")) {
			return "数据库读写失败（" + type + "），请稍后重试或把编号告诉管理员";
		}
		if (first.length() > 120) {
			first = first.substring(0, 120) + "…";
		}
		return type + "：" + first;
	}

	/** 业务错误码 → HTTP 状态 */
	private static HttpStatus statusFor(ErrorCode errorCode) {
		switch (errorCode) {
			case PermVerifyFailed:
			case OPERATION_RESTRICTED:
			case PERMISSION_DENIED:
			case RESOURCE_FORBIDDEN:
			case SOURCE_RESTRICTED:
				return HttpStatus.FORBIDDEN;
			case UsernameOrPasswordError:
			case AUTH_REQUIRED:
			case AUTH_TOKEN_EXPIRED:
			case AUTH_ACCOUNT_UNAVAILABLE:
			case AUTH_CREDENTIALS_EXPIRED:
				return HttpStatus.UNAUTHORIZED;
			case ProjectNotFound:
			case FileNotExists:
			case QueryNotExist:
			case QueryDisabled:
				return HttpStatus.NOT_FOUND;
			case DATA_DUPLICATE:
			case DATA_INTEGRITY_VIOLATION:
			case DATA_CONCURRENCY_CONFLICT:
			case STATE_CONFLICT:
				return HttpStatus.CONFLICT;
			case REQUEST_UPLOAD_TOO_LARGE:
				return HttpStatus.valueOf(413);
			case TOO_MANY_REQUESTS:
				return HttpStatus.TOO_MANY_REQUESTS;
			case SERVICE_BUSY:
				return HttpStatus.SERVICE_UNAVAILABLE;
			default:
				return HttpStatus.BAD_REQUEST;
		}
	}

}
