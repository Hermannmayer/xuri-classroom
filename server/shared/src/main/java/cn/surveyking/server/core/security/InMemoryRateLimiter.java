package cn.surveyking.server.core.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;

@Component
public class InMemoryRateLimiter implements RateLimiter {

	private static final long MAX_BUCKETS = 50_000L;

	private final Cache<String, Deque<Long>> windows = Caffeine.newBuilder()
		.maximumSize(MAX_BUCKETS)
		.expireAfterAccess(Duration.ofMinutes(2))
		.build();

	@Override
	public boolean tryAcquire(String key, int limit, long windowMillis) {
		if (key == null || limit <= 0 || windowMillis <= 0) {
			return false;
		}
		long now = System.currentTimeMillis();
		Deque<Long> window = windows.get(key, k -> new ArrayDeque<>());
		synchronized (window) {
			while (!window.isEmpty() && now - window.peekFirst() > windowMillis) {
				window.pollFirst();
			}
			if (window.size() >= limit) {
				return false;
			}
			window.addLast(now);
			return true;
		}
	}

}
