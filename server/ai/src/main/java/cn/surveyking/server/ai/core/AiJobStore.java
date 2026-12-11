// AI 异步任务持久化存储抽象接口，由 rdbms 模块实现，支持任务状态落库、取消标记、增量结果及重启自愈。
package cn.surveyking.server.ai.core;

import lombok.Data;

import java.util.List;

public interface AiJobStore {

	void insertJob(JobRecord record);

	void updateJob(JobRecord record);

	JobRecord findJob(String jobId);

	List<JobRecord> listJobs(String scene, String bizId, String ownerId, boolean isAdmin, int limit);

	void markCancelRequested(String jobId);

	boolean isCancelRequested(String jobId);

	int markInterruptedOnStartup();

	void deleteExpiredJobs(long finishedBeforeEpochMillis);

	void insertItems(List<JobItemRecord> items);

	List<JobItemRecord> listItems(String jobId);

	void updateItem(JobItemRecord item);

	int resetFailedItems(String jobId);

	@Data
	class JobRecord {

		private String id;

		private String scene;

		private String bizId;

		private String ownerId;

		private String status;

		private int progress;

		private int totalItems;

		private int doneItems;

		private int failedItems;

		private boolean cancelFlag;

		private String paramsJson;

		private String resultJson;

		private String errorCode;

		private String errorMessage;

		private long createAt;

		private long updateAt;

		private Long finishedAt;

	}

	@Data
	class JobItemRecord {

		private String id;

		private String jobId;

		private int batchNo;

		private String targetId;

		private String targetTitle;

		private String status;

		private int retryCount;

		private String payloadJson;

		private String errorCode;

		private String errorMessage;

	}

}
