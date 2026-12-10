package cn.surveyking.server.core.lock;

import java.util.function.Supplier;

/** 分布式锁抽象：单机默认走 MySQL GET_LOCK，多实例可按需替换为 Redis 实现 */
public interface DistributedLock {

	/** 获取锁并执行有返回值操作；超时或获取失败时抛出异常 */
	<T> T withLock(String lockName, int waitSeconds, Supplier<T> action);

	/** 尝试获取锁并执行无返回值操作；未获取到锁时返回 false */
	boolean tryRunWithLock(String lockName, int waitSeconds, Runnable action);

}
