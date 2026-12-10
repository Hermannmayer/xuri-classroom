// 验证 InMemoryRateLimiter 的时间窗限流与 Caffeine 桶数量上限约束。
package cn.surveyking.server.core.security;

import com.github.benmanes.caffeine.cache.Cache;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class InMemoryRateLimiterTest {

	@Test
	void enforcesLimitWithinWindow() {
		InMemoryRateLimiter limiter = new InMemoryRateLimiter();
		String key = "client:192.0.2.10";

		assertTrue(limiter.tryAcquire(key, 3, 60_000L));
		assertTrue(limiter.tryAcquire(key, 3, 60_000L));
		assertTrue(limiter.tryAcquire(key, 3, 60_000L));
		assertFalse(limiter.tryAcquire(key, 3, 60_000L));
	}

	@Test
	@SuppressWarnings("unchecked")
	void distinctKeysRemainBoundedByMaxBuckets() {
		InMemoryRateLimiter limiter = new InMemoryRateLimiter();
		for (int i = 0; i < 60_000; i++) {
			assertTrue(limiter.tryAcquire("k-" + i, 5, 60_000L));
		}

		Cache<String, ?> windows = (Cache<String, ?>) ReflectionTestUtils.getField(limiter, "windows");
		windows.cleanUp();
		assertTrue(windows.estimatedSize() <= 50_000L);
	}

}
