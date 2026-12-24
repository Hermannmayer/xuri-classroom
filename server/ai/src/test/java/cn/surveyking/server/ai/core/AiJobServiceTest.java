package cn.surveyking.server.ai.core;

import cn.surveyking.server.domain.dto.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 验证 AiJobService 的异步任务状态机、持久化回调、失败记录与跨用户隔离（零 flaky 内存 Store）。 */
class AiJobServiceTest {

	private final InMemoryJobStore store = new InMemoryJobStore();

	private final AiJobService service = new AiJobService(Optional.of(store), Optional.of(new ObjectMapper()));

	@AfterEach
	void cleanup() {
		SecurityContextHolder.clearContext();
		service.shutdown();
	}

	@Test
	void executesJobToDoneAndBlocksOtherUsers() throws Exception {
		CountDownLatch finished = new CountDownLatch(1);
		String jobId = service.submit("paper", "u1", ctx -> {
			ctx.progress(50);
			ctx.result(Map.of("count", 5));
			finished.countDown();
		});
		assertTrue(finished.await(3, TimeUnit.SECONDS));
		waitUntilStoredTerminal(jobId);

		authAs("u1", "ai:use");
		Map<String, Object> view = service.describe(jobId);
		assertEquals(AiJobService.STATUS_DONE, view.get("status"));

		authAs("u2", "ai:use");
		assertThrows(RuntimeException.class, () -> service.describe(jobId));
	}

	@Test
	void recordsFailedStatusWhenTaskThrows() throws Exception {
		String jobId = service.submit("paper", "u1", ctx -> {
			throw new IllegalStateException("模型超时");
		});
		waitUntilStoredTerminal(jobId);

		authAs("u1", "ai:use");
		Map<String, Object> view = service.describe(jobId);
		assertEquals(AiJobService.STATUS_FAILED, view.get("status"));
		assertTrue(String.valueOf(view.get("error")).contains("模型超时"));
	}

	private void waitUntilStoredTerminal(String jobId) throws InterruptedException {
		long deadline = System.currentTimeMillis() + 3000;
		while (System.currentTimeMillis() < deadline) {
			AiJobStore.JobRecord record = store.findJob(jobId);
			if (record != null && (AiJobService.STATUS_DONE.equals(record.getStatus())
					|| AiJobService.STATUS_FAILED.equals(record.getStatus())
					|| AiJobService.STATUS_CANCELED.equals(record.getStatus()))) {
				return;
			}
			Thread.sleep(10);
		}
	}

	private static void authAs(String userId, String role) {
		UserInfo user = new UserInfo(userId);
		user.setUserId(userId);
		user.setAuthorityList(new ArrayList<>(List.of(role)));
		user.setAuthorities(Set.of(new SimpleGrantedAuthority(role)));
		SecurityContextHolder.getContext()
			.setAuthentication(new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
	}

	private static final class InMemoryJobStore implements AiJobStore {

		private final Map<String, JobRecord> jobs = new ConcurrentHashMap<>();

		@Override
		public void insertJob(JobRecord record) {
			jobs.put(record.getId(), record);
		}

		@Override
		public void updateJob(JobRecord record) {
			jobs.put(record.getId(), record);
		}

		@Override
		public JobRecord findJob(String jobId) {
			return jobs.get(jobId);
		}

		@Override
		public List<JobRecord> listJobs(String scene, String bizId, String ownerId, boolean isAdmin, int limit) {
			return new ArrayList<>(jobs.values());
		}

		@Override
		public void markCancelRequested(String jobId) {
			JobRecord r = jobs.get(jobId);
			if (r != null) {
				r.setCancelFlag(true);
			}
		}

		@Override
		public boolean isCancelRequested(String jobId) {
			JobRecord r = jobs.get(jobId);
			return r != null && r.isCancelFlag();
		}

		@Override
		public int markInterruptedOnStartup() {
			return 0;
		}

		@Override
		public void deleteExpiredJobs(long finishedBeforeEpochMillis) {
		}

		@Override
		public void insertItems(List<JobItemRecord> items) {
		}

		@Override
		public List<JobItemRecord> listItems(String jobId) {
			return List.of();
		}

		@Override
		public void updateItem(JobItemRecord item) {
		}

		@Override
		public int resetFailedItems(String jobId) {
			return 0;
		}

	}

}
