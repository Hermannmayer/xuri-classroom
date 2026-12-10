package cn.surveyking.server.core.security;

/** 登录失败计数与锁定策略接口：单机默认使用内存缓存，多实例可替换为 Redis 实现 */
public interface LoginAttemptStore {

	/** 判断当前账号与来源地址是否允许继续尝试登录 */
	boolean isAllowed(String username, String clientAddress);

	/** 记录一次登录失败 */
	void recordFailure(String username, String clientAddress);

	/** 登录成功后清理失败计数 */
	void recordSuccess(String username, String clientAddress);

}
