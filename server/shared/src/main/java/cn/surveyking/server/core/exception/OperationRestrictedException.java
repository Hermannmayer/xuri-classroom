package cn.surveyking.server.core.exception;

import cn.surveyking.server.core.constant.ErrorCode;

/**
 * 运行环境操作受限异常：由全局异常处理器转换为 HTTP 403 + 业务码 40301。
 */
public class OperationRestrictedException extends RuntimeException {

	private final int code;

	public OperationRestrictedException() {
		super(ErrorCode.OPERATION_RESTRICTED.message);
		this.code = ErrorCode.OPERATION_RESTRICTED.code;
	}

	public OperationRestrictedException(String message) {
		super(message);
		this.code = ErrorCode.OPERATION_RESTRICTED.code;
	}

	public int getCode() {
		return code;
	}

}
