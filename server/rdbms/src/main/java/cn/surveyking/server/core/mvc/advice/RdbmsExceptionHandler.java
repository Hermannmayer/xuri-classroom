package cn.surveyking.server.core.mvc.advice;

import cn.surveyking.server.core.common.ApiResponse;
import cn.surveyking.server.core.constant.ErrorCode;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.bind.annotation.ExceptionHandler;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 数据库约束与并发冲突全局兜底：避免唯一键冲突、字段超长、外键或锁冲突误报 500。 */
@Order(Ordered.HIGHEST_PRECEDENCE)
@ControllerAdvice
@Slf4j
public class RdbmsExceptionHandler {

	private static final Pattern DATA_TOO_LONG = Pattern.compile("Data too long for column '([^']+)'",
			Pattern.CASE_INSENSITIVE);

	private static final Pattern CANNOT_BE_NULL = Pattern.compile("Column '([^']+)' cannot be null",
			Pattern.CASE_INSENSITIVE);

	@ExceptionHandler(DuplicateKeyException.class)
	public ResponseEntity<ApiResponse<String>> handleDuplicateKeyException(HttpServletRequest request,
			DuplicateKeyException ex) {
		log.warn("DuplicateKeyException uri={} actor={} ip={} message={}", request.getRequestURI(),
				org.slf4j.MDC.get("actor"), cn.surveyking.server.core.uitls.IPUtils.getClientIpAddress(request),
				rootMessage(ex));
		return ResponseEntity.status(HttpStatus.CONFLICT)
				.body(new ApiResponse<>(ErrorCode.DATA_DUPLICATE.code, ErrorCode.DATA_DUPLICATE.message));
	}

	@ExceptionHandler(DataIntegrityViolationException.class)
	public ResponseEntity<ApiResponse<String>> handleDataIntegrityViolationException(HttpServletRequest request,
			DataIntegrityViolationException ex) {
		String raw = rootMessage(ex);
		log.warn("DataIntegrityViolationException uri={} actor={} ip={} message={}", request.getRequestURI(),
				org.slf4j.MDC.get("actor"), cn.surveyking.server.core.uitls.IPUtils.getClientIpAddress(request), raw);

		Matcher tooLong = DATA_TOO_LONG.matcher(raw);
		if (tooLong.find()) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ApiResponse<>(
					ErrorCode.DATA_INTEGRITY_VIOLATION.code, "字段 " + tooLong.group(1) + " 内容过长，请精简后重试"));
		}

		Matcher notNull = CANNOT_BE_NULL.matcher(raw);
		if (notNull.find()) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ApiResponse<>(
					ErrorCode.DATA_INTEGRITY_VIOLATION.code, "必填字段 " + notNull.group(1) + " 不能为空"));
		}

		if (raw.toLowerCase().contains("foreign key constraint")) {
			return ResponseEntity.status(HttpStatus.CONFLICT).body(new ApiResponse<>(
					ErrorCode.DATA_INTEGRITY_VIOLATION.code, "存在关联数据，无法执行该操作"));
		}

		return ResponseEntity.status(HttpStatus.CONFLICT).body(
				new ApiResponse<>(ErrorCode.DATA_INTEGRITY_VIOLATION.code, ErrorCode.DATA_INTEGRITY_VIOLATION.message));
	}

	@ExceptionHandler(ConcurrencyFailureException.class)
	public ResponseEntity<ApiResponse<String>> handleConcurrencyFailureException(HttpServletRequest request,
			ConcurrencyFailureException ex) {
		log.warn("ConcurrencyFailureException uri={} actor={} ip={} message={}", request.getRequestURI(),
				org.slf4j.MDC.get("actor"), cn.surveyking.server.core.uitls.IPUtils.getClientIpAddress(request),
				rootMessage(ex));
		return ResponseEntity.status(HttpStatus.CONFLICT).body(new ApiResponse<>(
				ErrorCode.DATA_CONCURRENCY_CONFLICT.code, ErrorCode.DATA_CONCURRENCY_CONFLICT.message));
	}

	private static String rootMessage(Throwable ex) {
		Throwable cur = ex;
		while (cur != null && cur.getCause() != null && cur.getCause() != cur) {
			cur = cur.getCause();
		}
		return cur != null ? StringUtils.defaultString(cur.getMessage()) : "";
	}

}
