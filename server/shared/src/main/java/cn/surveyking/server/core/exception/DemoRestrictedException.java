package cn.surveyking.server.core.exception;

import cn.surveyking.server.core.constant.ErrorCode;

/**
 * 演示环境操作受限异常：统一由全局异常处理器转换为 HTTP 403 + 业务码 40301。
 */
public class DemoRestrictedException extends RuntimeException {

	private final int code;

	public DemoRestrictedException() {
		super(ErrorCode.DEMO_RESTRICTED.message);
		this.code = ErrorCode.DEMO_RESTRICTED.code;
	}

	public DemoRestrictedException(String message) {
		super(message);
		this.code = ErrorCode.DEMO_RESTRICTED.code;
	}

	public int getCode() {
		return code;
	}

}
