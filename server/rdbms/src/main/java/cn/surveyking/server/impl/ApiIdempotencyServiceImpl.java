package cn.surveyking.server.impl;

import cn.surveyking.server.domain.model.ApiIdempotency;
import cn.surveyking.server.mapper.ApiIdempotencyMapper;
import cn.surveyking.server.service.ApiIdempotencyService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.Date;
import java.util.concurrent.atomic.AtomicLong;

@Slf4j
@Service
@RequiredArgsConstructor
public class ApiIdempotencyServiceImpl implements ApiIdempotencyService {

	private static final int LOCK_STRIPES = 128;

	private static final long PRUNE_INTERVAL_MILLIS = 3600_000L;

	private final Object[] keyLocks = initLocks();

	private final AtomicLong lastPruneAt = new AtomicLong(0L);

	private final ApiIdempotencyMapper apiIdempotencyMapper;

	@Value("${sk.idempotency.ttl-hours:24}")
	private long ttlHours = 24L;

	private static Object[] initLocks() {
		Object[] locks = new Object[LOCK_STRIPES];
		for (int i = 0; i < LOCK_STRIPES; i++) {
			locks[i] = new Object();
		}
		return locks;
	}

	private Object lockFor(String userId, String key) {
		int hash = (userId + ":" + key).hashCode();
		return keyLocks[Math.floorMod(hash, LOCK_STRIPES)];
	}

	@Override
	public String find(String userId, String key) {
		if (!StringUtils.hasText(userId) || !StringUtils.hasText(key)) {
			return null;
		}
		synchronized (lockFor(userId, key)) {
			ApiIdempotency row = apiIdempotencyMapper
					.selectOne(Wrappers.<ApiIdempotency>lambdaQuery().eq(ApiIdempotency::getUserId, userId)
							.eq(ApiIdempotency::getKeyValue, key).last("LIMIT 1"));
			if (row == null) {
				return null;
			}
			if (isExpired(row)) {
				apiIdempotencyMapper.deleteById(row.getId());
				return null;
			}
			return row.getResultJson();
		}
	}

	@Override
	public void remember(String userId, String key, String resultJson) {
		if (!StringUtils.hasText(userId) || !StringUtils.hasText(key)) {
			return;
		}
		maybePruneExpired();
		synchronized (lockFor(userId, key)) {
			ApiIdempotency row = new ApiIdempotency();
			row.setUserId(userId);
			row.setKeyValue(key);
			row.setResultJson(resultJson);
			row.setCreateAt(new Date());
			try {
				apiIdempotencyMapper.insert(row);
			}
			catch (DuplicateKeyException e) {
				ApiIdempotency existing = apiIdempotencyMapper
						.selectOne(Wrappers.<ApiIdempotency>lambdaQuery().eq(ApiIdempotency::getUserId, userId)
								.eq(ApiIdempotency::getKeyValue, key).last("LIMIT 1"));
				if (existing != null && isExpired(existing)) {
					apiIdempotencyMapper.deleteById(existing.getId());
					try {
						apiIdempotencyMapper.insert(row);
						return;
					}
					catch (DuplicateKeyException ignored) {
					}
				}
				log.debug("幂等记录已存在，忽略写入 user={} key={}", userId, key);
			}
		}
	}

	/** 定时清理过期的幂等键记录，防止 t_api_idempotency 无限增长 */
	@Scheduled(cron = "0 17 * * * ?")
	public void pruneExpired() {
		try {
			Date cutoff = expirationCutoff();
			int deleted = apiIdempotencyMapper
					.delete(Wrappers.<ApiIdempotency>lambdaQuery().lt(ApiIdempotency::getCreateAt, cutoff));
			if (deleted > 0) {
				log.info("清理过期幂等记录 {} 条", deleted);
			}
		}
		catch (Exception e) {
			log.warn("清理过期幂等记录失败: {}", e.getMessage());
		}
	}

	private void maybePruneExpired() {
		long now = System.currentTimeMillis();
		long prev = lastPruneAt.get();
		if (now - prev >= PRUNE_INTERVAL_MILLIS && lastPruneAt.compareAndSet(prev, now)) {
			pruneExpired();
		}
	}

	private boolean isExpired(ApiIdempotency row) {
		if (row == null || row.getCreateAt() == null) {
			return false;
		}
		return row.getCreateAt().before(expirationCutoff());
	}

	private Date expirationCutoff() {
		long hours = Math.max(1L, ttlHours);
		return new Date(System.currentTimeMillis() - hours * 3600_000L);
	}

}
