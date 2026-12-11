package cn.surveyking.server.ai.core;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;

/**
 * AI 调用统一异常：携带 {@link AiErrorCode} 与可读中文提示，兼容既有 {@link ErrorCodeException} 处理链。
 */
public class AiCallException extends ErrorCodeException {

	private final AiErrorCode aiErrorCode;

	public AiCallException(AiErrorCode aiErrorCode, String detail) {
		super(ErrorCode.ValidationError,
				detail == null || detail.isBlank() ? aiErrorCode.getUserMessage() : detail);
		this.aiErrorCode = aiErrorCode;
	}

	public AiCallException(AiErrorCode aiErrorCode, String detail, Throwable cause) {
		this(aiErrorCode, detail);
		if (cause != null) {
			initCause(cause);
		}
	}

	public AiErrorCode getAiErrorCode() {
		return aiErrorCode;
	}

	public boolean isRetryable() {
		return aiErrorCode != null && aiErrorCode.isRetryable();
	}
}
