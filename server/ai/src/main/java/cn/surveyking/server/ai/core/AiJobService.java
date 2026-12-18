// AI 异步长任务调度与生命周期管理服务：优先通过 AiJobStore 持久化到 t_ai_job，无 Store 时降级为内存 Map。
package cn.surveyking.server.ai.core;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import tools.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import jakarta.annotation.PreDestroy;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;

@Service
@Slf4j
public class AiJobService {

	public static final String STATUS_QUEUED = "queued";

	public static final String STATUS_RUNNING = "running";

	public static final String STATUS_PARTIAL = "partial";

	public static final String STATUS_DONE = "done";

	public static final String STATUS_FAILED = "failed";

	public static final String STATUS_CANCELED = "canceled";

	private static final long TTL_MILLIS = 7L * 24L * 60L * 60L * 1000L;

	private static final int MAX_ACTIVE_JOBS = 20;

	private static final int POOL_SIZE = 2;

	private static final int QUEUE_CAPACITY = 8;

	private static final int BATCH_EXECUTOR_SIZE = 4;

	private static final int BATCH_QUEUE_CAPACITY = 128;

	private static final int JOB_LOCK_STRIPES = 64;

	private static final ConcurrentHashMap<String, LocalJob> JOBS = new ConcurrentHashMap<>();

	private final Object[] jobLocks = initJobLocks();

	private final ConcurrentHashMap<String, RetryTaskHandler> retryHandlers = new ConcurrentHashMap<>();

	private final ThreadPoolExecutor pool = new ThreadPoolExecutor(POOL_SIZE, POOL_SIZE, 60L, TimeUnit.SECONDS,
			new ArrayBlockingQueue<>(QUEUE_CAPACITY), runnable -> {
				Thread thread = new Thread(runnable, "ai-job");
				thread.setDaemon(true);
				return thread;
			}, new ThreadPoolExecutor.AbortPolicy());

	private final ThreadPoolExecutor batchExecutor = new ThreadPoolExecutor(BATCH_EXECUTOR_SIZE, BATCH_EXECUTOR_SIZE,
			60L, TimeUnit.SECONDS, new ArrayBlockingQueue<>(BATCH_QUEUE_CAPACITY), runnable -> {
				Thread thread = new Thread(runnable, "ai-batch-worker");
				thread.setDaemon(true);
				return thread;
			}, new ThreadPoolExecutor.CallerRunsPolicy());

	private static Object[] initJobLocks() {
		Object[] locks = new Object[JOB_LOCK_STRIPES];
		for (int i = 0; i < JOB_LOCK_STRIPES; i++) {
			locks[i] = new Object();
		}
		return locks;
	}

	private Object jobLock(String jobId) {
		return jobLocks[Math.floorMod(jobId == null ? 0 : jobId.hashCode(), JOB_LOCK_STRIPES)];
	}

	@PreDestroy
	public void shutdown() {
		shutdownExecutor(pool, "ai-job");
		shutdownExecutor(batchExecutor, "ai-batch-worker");
	}

	private void shutdownExecutor(ExecutorService executor, String name) {
		executor.shutdown();
		try {
			if (!executor.awaitTermination(5, TimeUnit.SECONDS)) {
				executor.shutdownNow();
			}
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			executor.shutdownNow();
			log.warn("关闭线程池 {} 被中断", name);
		}
	}

	private final AiJobStore jobStore;

	private final ObjectMapper objectMapper;

	public AiJobService() {
		this(Optional.empty(), Optional.empty());
	}

	@Autowired
	public AiJobService(Optional<AiJobStore> jobStore, Optional<ObjectMapper> objectMapper) {
		this.jobStore = jobStore == null ? null : jobStore.orElse(null);
		this.objectMapper = objectMapper != null && objectMapper.isPresent() ? objectMapper.get() : new ObjectMapper();
	}

	public ExecutorService getBatchExecutor() {
		return batchExecutor;
	}

	public void registerRetryHandler(String scene, RetryTaskHandler handler) {
		if (StringUtils.hasText(scene) && handler != null) {
			retryHandlers.put(scene.trim(), handler);
		}
	}

	/** 提交一个长任务；返回 任务 id */
	public String submit(String scene, String ownerId, JobTask task) {
		return submit(scene, null, ownerId, null, task);
	}

	/** 提交一个带业务归属与参数快照的长任务；返回任务 id */
	public String submit(String scene, String bizId, String ownerId, String paramsJson, JobTask task) {
		if (task == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "AI 任务内容为空");
		}
		pruneExpired();
		long activeCount = JOBS.values().stream()
				.filter(item -> STATUS_QUEUED.equals(item.status) || STATUS_RUNNING.equals(item.status))
				.count();
		if (activeCount >= MAX_ACTIVE_JOBS) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "当前 AI 任务过多，请稍后再试");
		}
		LocalJob job = new LocalJob(UUID.randomUUID().toString().replace("-", ""), scene, bizId, ownerId, paramsJson);
		JOBS.put(job.id, job);
		persistInsert(job);
		try {
			pool.execute(() -> run(job, task));
		}
		catch (RejectedExecutionException rejected) {
			JOBS.remove(job.id);
			job.status = STATUS_FAILED;
			job.error = "AI 任务排队已满，请稍后再试";
			job.errorCode = "QUEUE_FULL";
			job.finishedAt = System.currentTimeMillis();
			persistUpdate(job);
			throw new ErrorCodeException(ErrorCode.ValidationError, "AI 任务排队已满，请稍后再试");
		}
		log.info("创建 AI 任务: jobId={}, scene={}, bizId={}, operator={}", job.id, scene, bizId, ownerId);
		return job.id;
	}

	/** 查任务（带归属校验：只能看自己发起的，管理员除外） */
	public Map<String, Object> describe(String jobId) {
		LocalJob job = loadJob(jobId);
		assertOwner(job);
		return toDetailView(job);
	}

	/** 列出我发起的某个场景的任务（新的在前） */
	public List<Map<String, Object>> listMine(String scene, String ownerId, int limit) {
		return listMine(scene, null, ownerId, limit);
	}

	/** 列出我发起的某个场景/业务对象的任务（新的在前） */
	public List<Map<String, Object>> listMine(String scene, String bizId, String ownerId, int limit) {
		pruneExpired();
		boolean admin = SecurityContextUtils.isAdmin();
		int safeLimit = Math.max(1, Math.min(50, limit));
		if (jobStore != null) {
			return jobStore.listJobs(scene, bizId, ownerId, admin, safeLimit).stream()
					.map(this::fromRecord)
					.map(this::toSummaryView)
					.collect(Collectors.toList());
		}
		return JOBS.values().stream()
				.filter(job -> !StringUtils.hasText(scene) || scene.equals(job.scene))
				.filter(job -> !StringUtils.hasText(bizId) || bizId.equals(job.bizId))
				.filter(job -> admin || Objects.equals(job.ownerId, ownerId))
				.sorted((left, right) -> Long.compare(right.createdAt, left.createdAt))
				.limit(safeLimit)
				.map(this::toSummaryView)
				.collect(Collectors.toList());
	}

	/** 软取消任务：设置 cancelFlag，等待运行中任务在下一个检查点中止；若还在排队直接置为 canceled */
	public Map<String, Object> cancel(String jobId) {
		LocalJob job = loadJob(jobId);
		assertOwner(job);
		if (STATUS_DONE.equals(job.status) || STATUS_PARTIAL.equals(job.status) || STATUS_FAILED.equals(job.status) || STATUS_CANCELED.equals(job.status)) {
			return toDetailView(job);
		}
		job.cancelFlag = true;
		if (STATUS_QUEUED.equals(job.status)) {
			job.status = STATUS_CANCELED;
			job.errorCode = "CANCELED";
			job.error = "任务已取消";
			job.finishedAt = System.currentTimeMillis();
		}
		if (jobStore != null) {
			jobStore.markCancelRequested(jobId);
			persistUpdate(job);
		}
		return toDetailView(job);
	}

	/** 重试失败任务（重置失败子项并按原参数重新投递执行） */
	public Map<String, Object> retryFailed(String jobId) {
		LocalJob job;
		RetryTaskHandler handler;
		synchronized (jobLock(jobId)) {
			job = loadJob(jobId);
			assertOwner(job);
			handler = retryHandlers.get(job.scene);
			if (handler == null || !StringUtils.hasText(job.paramsJson)) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "该任务类型暂不支持断点重试，请重新发起");
			}
			if (STATUS_QUEUED.equals(job.status) || STATUS_RUNNING.equals(job.status)) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "任务正在执行中，请勿重复重试");
			}
			if (jobStore != null && jobStore.resetFailedItems(jobId) < 0) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "任务正在执行中，请勿重复重试");
			}
			job.status = STATUS_QUEUED;
			job.cancelFlag = false;
			job.error = null;
			job.errorCode = null;
			job.finishedAt = 0L;
			JOBS.put(job.id, job);
			persistUpdate(job);
		}
		org.springframework.security.core.Authentication callerAuth = org.springframework.security.core.context.SecurityContextHolder
				.getContext().getAuthentication();
		try {
			final LocalJob targetJob = job;
			final RetryTaskHandler targetHandler = handler;
			pool.execute(() -> {
				org.springframework.security.core.context.SecurityContext secCtx = org.springframework.security.core.context.SecurityContextHolder
						.createEmptyContext();
				secCtx.setAuthentication(callerAuth);
				org.springframework.security.core.context.SecurityContextHolder.setContext(secCtx);
				run(targetJob, ctx -> targetHandler.retry(ctx, targetJob.paramsJson, targetJob.ownerId));
			});
		}
		catch (RejectedExecutionException rejected) {
			job.status = STATUS_FAILED;
			job.errorCode = "QUEUE_FULL";
			job.error = "AI 任务排队已满，请稍后再试";
			job.finishedAt = System.currentTimeMillis();
			persistUpdate(job);
			throw new ErrorCodeException(ErrorCode.ValidationError, "AI 任务排队已满，请稍后再试");
		}
		return toDetailView(job);
	}

	private LocalJob loadJob(String jobId) {
		LocalJob job = JOBS.get(jobId);
		if (job == null && jobStore != null) {
			AiJobStore.JobRecord record = jobStore.findJob(jobId);
			if (record != null) {
				job = fromRecord(record);
			}
		}
		if (job == null) {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound, "AI 任务不存在或已过期，请重新发起");
		}
		return job;
	}

	private Map<String, Object> toDetailView(LocalJob job) {
		Map<String, Object> view = new LinkedHashMap<>();
		view.put("jobId", job.id);
		view.put("scene", job.scene);
		view.put("bizId", job.bizId);
		view.put("status", job.status);
		view.put("progress", Integer.valueOf(job.progress));
		view.put("totalItems", Integer.valueOf(job.totalItems.get()));
		view.put("doneItems", Integer.valueOf(job.doneItems.get()));
		view.put("failedItems", Integer.valueOf(job.failedItems.get()));
		view.put("cancelFlag", Boolean.valueOf(job.cancelFlag));
		view.put("errorCode", job.errorCode);
		view.put("error", job.error);
		view.put("result", job.result);
		view.put("createdAt", Long.valueOf(job.createdAt));
		view.put("finishedAt", Long.valueOf(job.finishedAt));
		return view;
	}

	private Map<String, Object> toSummaryView(LocalJob job) {
		Map<String, Object> view = new LinkedHashMap<>();
		view.put("jobId", job.id);
		view.put("scene", job.scene);
		view.put("bizId", job.bizId);
		view.put("status", job.status);
		view.put("progress", Integer.valueOf(job.progress));
		view.put("totalItems", Integer.valueOf(job.totalItems.get()));
		view.put("doneItems", Integer.valueOf(job.doneItems.get()));
		view.put("failedItems", Integer.valueOf(job.failedItems.get()));
		view.put("errorCode", job.errorCode);
		view.put("error", job.error);
		view.put("createdAt", Long.valueOf(job.createdAt));
		view.put("finishedAt", Long.valueOf(job.finishedAt));
		return view;
	}

	/** ====== 任务执行 ====== */

	private void run(LocalJob job, JobTask task) {
		if (job.cancelFlag || STATUS_CANCELED.equals(job.status)) {
			job.status = STATUS_CANCELED;
			job.finishedAt = System.currentTimeMillis();
			persistUpdate(job);
			return;
		}
		job.status = STATUS_RUNNING;
		persistUpdate(job);
		long start = System.currentTimeMillis();
		try {
			task.run(new JobContext(job, this));
			if (job.cancelFlag || STATUS_CANCELED.equals(job.status)) {
				job.status = STATUS_CANCELED;
				if (!StringUtils.hasText(job.error)) {
					job.errorCode = "CANCELED";
					job.error = "任务已取消";
				}
			}
			else if (STATUS_PARTIAL.equals(job.status)) {
				job.progress = 100;
			}
			else if (!STATUS_FAILED.equals(job.status)) {
				job.progress = 100;
				job.status = job.failedItems.get() > 0 && job.doneItems.get() > 0 ? STATUS_PARTIAL : STATUS_DONE;
			}
			log.info("AI 任务结束: jobId={}, scene={}, status={}, costMs={}", job.id, job.scene, job.status,
					System.currentTimeMillis() - start);
		}
		catch (ErrorCodeException e) {
			job.error = e.getMessage();
			job.errorCode = e.getErrorCode() != null ? e.getErrorCode().name() : "VALIDATION_ERROR";
			job.status = STATUS_FAILED;
			log.warn("AI 任务失败: jobId={}, scene={}, {}", job.id, job.scene, e.getMessage());
		}
		catch (Exception e) {
			job.errorCode = "INTERNAL_ERROR";
			job.error = "AI 任务执行失败：" + (StringUtils.hasText(e.getMessage()) ? e.getMessage() : e.getClass().getSimpleName());
			job.status = STATUS_FAILED;
			log.error("AI 任务异常: jobId={}, scene={}", job.id, job.scene, e);
		}
		finally {
			org.springframework.security.core.context.SecurityContextHolder.clearContext();
			job.finishedAt = System.currentTimeMillis();
			persistUpdate(job);
			JOBS.remove(job.id);
		}
	}

	@Value("${sk.ai.job-retention-days:7}")
	private long jobRetentionDays;

	/** 应用启动时回收因重启中断的 queued/running 任务 */
	@EventListener(ApplicationReadyEvent.class)
	public void recoverInterruptedJobsOnStartup() {
		if (jobStore != null) {
			try {
				int recovered = jobStore.markInterruptedOnStartup();
				if (recovered > 0) {
					log.info("启动回收中断的 AI 任务数: {}", recovered);
				}
			}
			catch (Exception ex) {
				log.warn("启动回收 AI 任务失败: {}", ex.getMessage());
			}
		}
	}

	/** 每小时清一次超过 7 天的已完成任务记录 */
	@Scheduled(cron = "0 23 * * * ?")
	public void cleanupExpiredJobs() {
		pruneExpired();
	}

	private void pruneExpired() {
		long retentionMillis = Math.max(1L, jobRetentionDays) * 24L * 3600L * 1000L;
		long deadline = System.currentTimeMillis() - retentionMillis;
		for (LocalJob job : new ArrayList<>(JOBS.values())) {
			if (job.finishedAt > 0L && job.finishedAt < deadline) {
				JOBS.remove(job.id);
			}
		}
		if (jobStore != null) {
			try {
				jobStore.deleteExpiredJobs(deadline);
			}
			catch (Exception ex) {
				log.warn("清理过期 AI 任务记录失败: {}", ex.getMessage());
			}
		}
	}

	private void persistInsert(LocalJob job) {
		if (jobStore == null) {
			return;
		}
		try {
			jobStore.insertJob(toRecord(job));
		}
		catch (Exception ex) {
			log.warn("持久化新建 AI 任务失败: jobId={}, {}", job.id, ex.getMessage());
		}
	}

	private void persistUpdate(LocalJob job) {
		if (jobStore == null) {
			return;
		}
		try {
			jobStore.updateJob(toRecord(job));
		}
		catch (Exception ex) {
			log.warn("持久化更新 AI 任务失败: jobId={}, {}", job.id, ex.getMessage());
		}
	}

	private AiJobStore.JobRecord toRecord(LocalJob job) {
		AiJobStore.JobRecord record = new AiJobStore.JobRecord();
		record.setId(job.id);
		record.setScene(job.scene);
		record.setBizId(job.bizId);
		record.setOwnerId(job.ownerId);
		record.setStatus(job.status);
		record.setProgress(job.progress);
		record.setTotalItems(job.totalItems.get());
		record.setDoneItems(job.doneItems.get());
		record.setFailedItems(job.failedItems.get());
		record.setCancelFlag(job.cancelFlag);
		record.setParamsJson(job.paramsJson);
		record.setResultJson(serializeResult(job.result));
		record.setErrorCode(job.errorCode);
		record.setErrorMessage(job.error);
		record.setCreateAt(job.createdAt);
		record.setFinishedAt(job.finishedAt > 0L ? Long.valueOf(job.finishedAt) : null);
		return record;
	}

	private LocalJob fromRecord(AiJobStore.JobRecord record) {
		LocalJob job = new LocalJob(record.getId(), record.getScene(), record.getBizId(), record.getOwnerId(),
				record.getParamsJson(), record.getCreateAt());
		job.status = record.getStatus();
		job.progress = record.getProgress();
		job.totalItems.set(record.getTotalItems());
		job.doneItems.set(record.getDoneItems());
		job.failedItems.set(record.getFailedItems());
		job.cancelFlag = record.isCancelFlag();
		job.errorCode = record.getErrorCode();
		job.error = record.getErrorMessage();
		job.finishedAt = record.getFinishedAt() != null ? record.getFinishedAt().longValue() : 0L;
		job.result = deserializeResult(record.getResultJson());
		return job;
	}

	private String serializeResult(Object result) {
		if (result == null) {
			return null;
		}
		if (result instanceof String str) {
			return str;
		}
		try {
			return objectMapper.writeValueAsString(result);
		}
		catch (Exception ex) {
			log.warn("序列化 AI 任务结果失败: {}", ex.getMessage());
			return null;
		}
	}

	private Object deserializeResult(String resultJson) {
		if (!StringUtils.hasText(resultJson)) {
			return null;
		}
		try {
			return objectMapper.readValue(resultJson, Object.class);
		}
		catch (Exception ex) {
			return resultJson;
		}
	}

	/** ====== 归属校验 ====== */

	private void assertOwner(LocalJob job) {
		if (SecurityContextUtils.isAdmin()) {
			return;
		}
		String current = SecurityContextUtils.isAuthenticated() ? SecurityContextUtils.getUserId() : null;
		if (current == null || job.ownerId == null || !Objects.equals(job.ownerId, current)) {
			throw new org.springframework.security.access.AccessDeniedException("无权访问该 AI 任务");
		}
	}

	public interface JobTask {

		void run(JobContext context) throws Exception;

	}

	@FunctionalInterface
	public interface RetryTaskHandler {

		void retry(JobContext context, String paramsJson, String ownerId) throws Exception;

	}

	public static final class JobContext {

		private final LocalJob job;

		private final AiJobService service;

		private JobContext(LocalJob job, AiJobService service) {
			this.job = job;
			this.service = service;
		}

		public String getJobId() {
			return job.id;
		}

		public boolean isCanceled() {
			if (job.cancelFlag) {
				return true;
			}
			if (service != null && service.jobStore != null && service.jobStore.isCancelRequested(job.id)) {
				job.cancelFlag = true;
				return true;
			}
			return false;
		}

		public void setTotalItems(int totalItems) {
			job.totalItems.set(Math.max(0, totalItems));
			if (service != null) {
				service.persistUpdate(job);
			}
		}

		public void incrementDone(int delta) {
			if (delta > 0) {
				job.doneItems.addAndGet(delta);
			}
		}

		public void incrementFailed(int delta) {
			if (delta > 0) {
				job.failedItems.addAndGet(delta);
			}
		}

		public void markPartial(String message) {
			job.status = STATUS_PARTIAL;
			if (StringUtils.hasText(message)) {
				job.error = message;
			}
			if (service != null) {
				service.persistUpdate(job);
			}
		}

		/** 进度只进不退：前端进度条不会往回抖 */
		public void progress(int percent) {
			int next = Math.max(job.progress, Math.min(99, Math.max(0, percent)));
			if (next != job.progress) {
				job.progress = next;
				if (service != null) {
					service.persistUpdate(job);
				}
			}
		}

		public void result(Object result) {
			job.result = result;
			if (service != null) {
				service.persistUpdate(job);
			}
		}

		/** 业务上不算异常但也不该给结果的场景 */
		public void fail(String message) {
			job.error = message;
			job.status = STATUS_FAILED;
			if (service != null) {
				service.persistUpdate(job);
			}
		}

	}

	private static final class LocalJob {

		private final String id;

		private final String scene;

		private final String bizId;

		private final String ownerId;

		private final String paramsJson;

		private final long createdAt;

		private volatile String status = STATUS_QUEUED;

		private volatile int progress;

		private final AtomicInteger totalItems = new AtomicInteger();

		private final AtomicInteger doneItems = new AtomicInteger();

		private final AtomicInteger failedItems = new AtomicInteger();

		private volatile boolean cancelFlag;

		private volatile String errorCode;

		private volatile String error;

		private volatile Object result;

		private volatile long finishedAt;

		private LocalJob(String id, String scene, String bizId, String ownerId, String paramsJson) {
			this(id, scene, bizId, ownerId, paramsJson, System.currentTimeMillis());
		}

		private LocalJob(String id, String scene, String bizId, String ownerId, String paramsJson, long createdAt) {
			this.id = id;
			this.scene = scene;
			this.bizId = bizId;
			this.ownerId = ownerId;
			this.paramsJson = paramsJson;
			this.createdAt = createdAt;
		}

	}

}
