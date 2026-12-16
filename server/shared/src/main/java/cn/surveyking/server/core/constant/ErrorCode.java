package cn.surveyking.server.core.constant;





public enum ErrorCode {

	/** 账号或者密码错误 */
	UsernameOrPasswordError(1024, "账号或者密码错误"),
	/** 注册失败 */
	RegisterError(1401, "注册失败"),
	/** 账号已存在 */
	UsernameExists(1025, "账号已存在"),
	/** 注册待审核 */
	AccountPendingApproval(1026, "您的注册申请正在审核中，请等待班主任或管理员审核通过后再登录"),
	/** 账号已停用 */
	AccountDisabled(1027, "该账号已被停用或不在有效期内，请联系管理员"),
	/** 暂停回收 */
	SurveySuspend(4000, "问卷已暂停回收"),
	/** 页面不存在 */
	ProjectNotFound(4004, "对不起，你访问的页面不存在"),
	/** 验证失败 */
	ValidationError(4005, "验证失败"),
	/** 权限校验失败 */
	PermVerifyFailed(4006, "没有权限访问本问卷"),
	/** 停止收集 */
	ExceededMaxAnswers(4010, "已达到回收上限，问卷停止收集"),
	/** 停止收集 */
	ExceededEndTime(4011, "超出截止时间，问卷停止收集"),
	/** 问卷已提交 */
	SurveySubmitted(4012, "问卷已提交"),
	/** 答案不允许修改 */
	AnswerChangeDisabled(4020, "答案不允许修改"),
	/** 导出密码错误（题库/答卷导出受导出密码保护） */
	ExportPasswordError(4030, "导出密码错误，请向管理员索取导出密码"),
	/** 缺少必填请求参数 */
	REQUEST_PARAM_MISSING(40001, "缺少必填请求参数"),
	/** 请求参数类型不正确 */
	REQUEST_PARAM_TYPE_MISMATCH(40002, "请求参数类型不正确"),
	/** 请求参数校验未通过 */
	REQUEST_VALIDATION_FAILED(40003, "请求参数校验未通过"),
	/** 请求体格式错误（JSON 语法错误、缺失或传输中断） */
	REQUEST_BODY_MALFORMED(40004, "请求体格式错误"),
	/** 请求字段格式或类型错误（如日期时间格式不匹配） */
	REQUEST_FIELD_FORMAT_ERROR(40005, "请求字段格式错误"),
	/** 请求参数不合法 */
	REQUEST_ARGUMENT_INVALID(40006, "请求参数不合法"),

	/** 未登录或缺少认证凭证 */
	AUTH_REQUIRED(40101, "请先登录后再操作"),
	/** 登录已过期或凭证无效 */
	AUTH_TOKEN_EXPIRED(40102, "登录已过期，请重新登录"),
	/** 账号已被停用、锁定或待审核 */
	AUTH_ACCOUNT_UNAVAILABLE(40103, "账号已被停用或暂不可用，请联系管理员"),
	/** 登录凭证已失效（如密码已修改或被强制下线） */
	AUTH_CREDENTIALS_EXPIRED(40104, "登录凭证已失效，请重新登录"),

	/** 演示环境受限操作 */
	OPERATION_RESTRICTED(40301, "当前环境已锁定该操作"),
	/** 角色或功能权限不足 */
	PERMISSION_DENIED(40302, "没有权限执行该操作"),
	/** 数据归属或跨资源越权 */
	RESOURCE_FORBIDDEN(40303, "无权访问该资源"),
	/** 请求来源或 IP 受限 */
	SOURCE_RESTRICTED(40304, "当前访问来源受限"),

	/** 数据已存在（唯一键冲突） */
	DATA_DUPLICATE(40901, "数据已存在，请勿重复提交"),
	/** 数据约束冲突或内容超出长度限制 */
	DATA_INTEGRITY_VIOLATION(40902, "数据约束冲突或内容超出长度限制"),
	/** 数据并发冲突（锁超时或死锁） */
	DATA_CONCURRENCY_CONFLICT(40903, "操作并发冲突，请稍后重试"),
	/** 当前状态不允许执行该操作 */
	STATE_CONFLICT(40904, "当前状态不允许执行该操作"),

	/** 上传文件超出服务器大小限制 */
	REQUEST_UPLOAD_TOO_LARGE(41301, "上传文件超出服务器大小限制"),
	/** 请求过于频繁 */
	TOO_MANY_REQUESTS(42901, "请求过于频繁，请稍后再试"),
	/** 服务繁忙或异步任务队列已满 */
	SERVICE_BUSY(50301, "当前服务繁忙，请稍后再试"),
	/** 附件不存在 */
	FileNotExists(4040, "附件不存在"),
	/** 文件上传失败 */
	FileUploadError(4041, "文件上传失败"),
	/** 文件解析失败 */
	FileParseError(4042, "文件解析失败"),
	/** 文件大小超出限制 */
	FileSizeExceeded(4043, "文件大小超出限制"),
	/** 文件上传过于频繁 */
	FileUploadRateExceeded(4044, "文件上传过于频繁，请稍后再试"),
	/** 项目附件存储空间不足 */
	FileStorageQuotaExceeded(4045, "项目附件存储空间不足"),
	/** 文件引用与当前问卷不匹配 */
	FileReferenceInvalid(4046, "文件引用无效"),

	/** 未配置关联条件 */
	LinkConditionNotFound(4050, "未配置关联条件"),
	/** 关联问题不存在 */
	LinkQuestionNotFound(4051, "关联问题不存在"),
	/** 问题不存在 */
	LinkOptionNotFound(4052, "关联问题不存在"),

	/** 单次统计的答卷数超过服务端保护阈值：统计要把整场答卷读进内存做聚合， 超过阈值先拒绝，让调用方按班级/时间段分批，避免一次请求把堆打满 */
	StatisticsTooLarge(4060, "答卷数量过多，请按班级或时间段筛选后再统计"),

	/** 考试未开始 */
	ExamUnStarted(6000, "考试未开始"),
	/** 考试已结束 */
	ExamFinished(6010, "考试已结束"),

	/** 公开查询链接不存在 */
	QueryNotExist(7000, "该查询链接已失效，请联系项目的发布者"),
	/** 公开查询链接已停止 */
	QueryDisabled(7001, "该查询链接已停止，请联系项目的发布者"),
	/** 公开查询条件不能为空 */
	QueryConditionNull(7002, "查询条件不能为空"),
	/** 查询密码认证失败 */
	QueryPasswordError(7003, "查询密码认证失败"),
	/** 查询条件不存在 */
	QueryConditionNotExist(7004, "查询密码认证失败"),
	/** 公开查询结果不存在 */
	QueryResultNotExist(7010, "没有查询到结果，请确认所填信息正确"),
	/** 公开查询答案更新失败 */
	QueryResultUpdateError(7020, "答案更新失败"),;




	public int code;

	public String message;

	ErrorCode(int code) {
		this.code = code;
	}

	ErrorCode(int code, String message) {
		this.code = code;
		this.message = message;
	}

}
