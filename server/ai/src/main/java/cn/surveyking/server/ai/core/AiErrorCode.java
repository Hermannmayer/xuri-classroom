package cn.surveyking.server.ai.core;

/**
 * AI 调用统一错误分类，区分是否可重试及面向用户的中文提示。
 */
public enum AiErrorCode {

	AUTH_FAILED(false, "API Key 无效或无权限，请检查系统设置"),
	QUOTA_EXCEEDED(false, "AI 额度或服务商余额不足，任务已中止"),
	MODEL_UNAVAILABLE(false, "所选 AI 模型不可用或不存在，请检查系统设置"),
	RATE_LIMITED(true, "模型服务触发限流，系统已降速重试"),
	TIMEOUT(true, "模型响应超时，建议减小单批题数或换用快模型"),
	JSON_TRUNCATED(true, "模型输出超长被截断，已尝试拆小批次重跑"),
	JSON_INVALID(true, "模型未按约定格式返回合法 JSON"),
	NETWORK_ERROR(true, "网络或上游模型服务异常，请稍后重试");

	private final boolean retryable;
	private final String userMessage;

	AiErrorCode(boolean retryable, String userMessage) {
		this.retryable = retryable;
		this.userMessage = userMessage;
	}

	public boolean isRetryable() {
		return retryable;
	}

	public String getUserMessage() {
		return userMessage;
	}
}
