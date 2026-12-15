// 基于 MyBatis 的 AiJobStore 实现：负责 t_ai_job/t_ai_job_item 持久化、软取消与启动僵尸任务自愈。
package cn.surveyking.server.impl;

import cn.surveyking.server.ai.core.AiJobStore;
import cn.surveyking.server.domain.model.AiJobEntity;
import cn.surveyking.server.domain.model.AiJobItemEntity;
import cn.surveyking.server.mapper.AiJobItemMapper;
import cn.surveyking.server.mapper.AiJobMapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.stream.Collectors;

@Component
@RequiredArgsConstructor
@Slf4j
public class DbAiJobStore implements AiJobStore {

	private final AiJobMapper aiJobMapper;

	private final AiJobItemMapper aiJobItemMapper;

	@EventListener(ApplicationReadyEvent.class)
	public void recoverInterruptedJobsOnStartup() {
		try {
			int recovered = markInterruptedOnStartup();
			if (recovered > 0) {
				log.info("启动自愈：已将 {} 个因服务重启中断的 AI 任务标记为可重试失败态", recovered);
			}
		}
		catch (Exception ex) {
			log.warn("AI 任务启动自愈跳过: {}", ex.getMessage());
		}
	}

	@Override
	public void insertJob(JobRecord record) {
		aiJobMapper.insert(toEntity(record));
	}

	@Override
	public void updateJob(JobRecord record) {
		if (record == null || !StringUtils.hasText(record.getId())) {
			return;
		}
		aiJobMapper.update(null, Wrappers.<AiJobEntity>lambdaUpdate()
				.eq(AiJobEntity::getId, record.getId())
				.set(AiJobEntity::getStatus, record.getStatus())
				.set(AiJobEntity::getProgress, Integer.valueOf(record.getProgress()))
				.set(AiJobEntity::getTotalItems, Integer.valueOf(record.getTotalItems()))
				.set(AiJobEntity::getDoneItems, Integer.valueOf(record.getDoneItems()))
				.set(AiJobEntity::getFailedItems, Integer.valueOf(record.getFailedItems()))
				.set(AiJobEntity::getParamsJson, record.getParamsJson())
				.set(AiJobEntity::getResultJson, record.getResultJson())
				.set(AiJobEntity::getErrorCode, truncate(record.getErrorCode(), 32))
				.set(AiJobEntity::getErrorMessage, truncate(record.getErrorMessage(), 500))
				.set(AiJobEntity::getFinishedAt,
						record.getFinishedAt() != null ? new Date(record.getFinishedAt().longValue()) : null));
	}

	@Override
	public JobRecord findJob(String jobId) {
		AiJobEntity entity = aiJobMapper.selectById(jobId);
		return entity == null ? null : toRecord(entity);
	}

	@Override
	public List<JobRecord> listJobs(String scene, String bizId, String ownerId, boolean isAdmin, int limit) {
		if (!isAdmin && !StringUtils.hasText(ownerId)) {
			return java.util.Collections.emptyList();
		}
		List<AiJobEntity> list = aiJobMapper.selectList(Wrappers.<AiJobEntity>lambdaQuery()
				.eq(StringUtils.hasText(scene), AiJobEntity::getScene, scene)
				.eq(StringUtils.hasText(bizId), AiJobEntity::getBizId, bizId)
				.eq(!isAdmin && StringUtils.hasText(ownerId), AiJobEntity::getOwnerId, ownerId)
				.orderByDesc(AiJobEntity::getCreateAt)
				.last("LIMIT " + Math.max(1, limit)));
		return list.stream().map(this::toRecord).collect(Collectors.toList());
	}

	@Override
	public void markCancelRequested(String jobId) {
		aiJobMapper.update(null, Wrappers.<AiJobEntity>lambdaUpdate()
				.set(AiJobEntity::getCancelFlag, Boolean.TRUE)
				.eq(AiJobEntity::getId, jobId));
	}

	@Override
	public boolean isCancelRequested(String jobId) {
		AiJobEntity entity = aiJobMapper.selectOne(Wrappers.<AiJobEntity>lambdaQuery()
				.select(AiJobEntity::getCancelFlag)
				.eq(AiJobEntity::getId, jobId));
		return entity != null && Boolean.TRUE.equals(entity.getCancelFlag());
	}

	@Override
	public int markInterruptedOnStartup() {
		return aiJobMapper.update(null, Wrappers.<AiJobEntity>lambdaUpdate()
				.set(AiJobEntity::getStatus, "failed")
				.set(AiJobEntity::getErrorCode, "SERVER_RESTARTED")
				.set(AiJobEntity::getErrorMessage, "服务重启导致任务中断，可点击继续/重试")
				.set(AiJobEntity::getFinishedAt, new Date())
				.in(AiJobEntity::getStatus, List.of("queued", "running")));
	}

	@Override
	@org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
	public void deleteExpiredJobs(long finishedBeforeEpochMillis) {
		Date deadline = new Date(finishedBeforeEpochMillis);
		List<AiJobEntity> expired = aiJobMapper.selectList(Wrappers.<AiJobEntity>lambdaQuery()
				.select(AiJobEntity::getId)
				.isNotNull(AiJobEntity::getFinishedAt)
				.lt(AiJobEntity::getFinishedAt, deadline)
				.last("LIMIT 100"));
		if (expired.isEmpty()) {
			return;
		}
		List<String> ids = expired.stream().map(AiJobEntity::getId).collect(Collectors.toList());
		aiJobItemMapper.delete(Wrappers.<AiJobItemEntity>lambdaQuery().in(AiJobItemEntity::getJobId, ids));
		aiJobMapper.deleteBatchIds(ids);
	}

	@Override
	public void insertItems(List<JobItemRecord> items) {
		if (items == null || items.isEmpty()) {
			return;
		}
		for (JobItemRecord item : items) {
			aiJobItemMapper.insert(toItemEntity(item));
		}
	}

	@Override
	public List<JobItemRecord> listItems(String jobId) {
		if (!StringUtils.hasText(jobId)) {
			return Collections.emptyList();
		}
		return aiJobItemMapper.selectList(Wrappers.<AiJobItemEntity>lambdaQuery()
				.eq(AiJobItemEntity::getJobId, jobId)
				.orderByAsc(AiJobItemEntity::getBatchNo))
				.stream().map(this::toItemRecord).collect(Collectors.toList());
	}

	@Override
	public void updateItem(JobItemRecord item) {
		aiJobItemMapper.updateById(toItemEntity(item));
	}

	@Override
	@org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
	public int resetFailedItems(String jobId) {
		int transitioned = aiJobMapper.update(null, Wrappers.<AiJobEntity>lambdaUpdate()
				.eq(AiJobEntity::getId, jobId)
				.notIn(AiJobEntity::getStatus, List.of("queued", "running"))
				.set(AiJobEntity::getStatus, "queued")
				.set(AiJobEntity::getCancelFlag, Boolean.FALSE)
				.set(AiJobEntity::getErrorCode, null)
				.set(AiJobEntity::getErrorMessage, null)
				.set(AiJobEntity::getFinishedAt, null));
		if (transitioned == 0) {
			return -1;
		}
		return aiJobItemMapper.update(null, Wrappers.<AiJobItemEntity>lambdaUpdate()
				.set(AiJobItemEntity::getStatus, "pending")
				.set(AiJobItemEntity::getErrorCode, null)
				.set(AiJobItemEntity::getErrorMessage, null)
				.setSql("retry_count = retry_count + 1")
				.eq(AiJobItemEntity::getJobId, jobId)
				.eq(AiJobItemEntity::getStatus, "failed"));
	}

	private AiJobEntity toEntity(JobRecord record) {
		AiJobEntity entity = new AiJobEntity();
		entity.setId(record.getId());
		entity.setScene(record.getScene());
		entity.setBizId(record.getBizId());
		entity.setOwnerId(record.getOwnerId());
		entity.setStatus(record.getStatus());
		entity.setProgress(Integer.valueOf(record.getProgress()));
		entity.setTotalItems(Integer.valueOf(record.getTotalItems()));
		entity.setDoneItems(Integer.valueOf(record.getDoneItems()));
		entity.setFailedItems(Integer.valueOf(record.getFailedItems()));
		entity.setCancelFlag(Boolean.valueOf(record.isCancelFlag()));
		entity.setParamsJson(record.getParamsJson());
		entity.setResultJson(record.getResultJson());
		entity.setErrorCode(truncate(record.getErrorCode(), 32));
		entity.setErrorMessage(truncate(record.getErrorMessage(), 500));
		entity.setCreateAt(record.getCreateAt() > 0L ? new Date(record.getCreateAt()) : new Date());
		entity.setFinishedAt(record.getFinishedAt() != null ? new Date(record.getFinishedAt().longValue()) : null);
		return entity;
	}

	private JobRecord toRecord(AiJobEntity entity) {
		JobRecord record = new JobRecord();
		record.setId(entity.getId());
		record.setScene(entity.getScene());
		record.setBizId(entity.getBizId());
		record.setOwnerId(entity.getOwnerId());
		record.setStatus(entity.getStatus());
		record.setProgress(entity.getProgress() != null ? entity.getProgress().intValue() : 0);
		record.setTotalItems(entity.getTotalItems() != null ? entity.getTotalItems().intValue() : 0);
		record.setDoneItems(entity.getDoneItems() != null ? entity.getDoneItems().intValue() : 0);
		record.setFailedItems(entity.getFailedItems() != null ? entity.getFailedItems().intValue() : 0);
		record.setCancelFlag(Boolean.TRUE.equals(entity.getCancelFlag()));
		record.setParamsJson(entity.getParamsJson());
		record.setResultJson(entity.getResultJson());
		record.setErrorCode(entity.getErrorCode());
		record.setErrorMessage(entity.getErrorMessage());
		record.setCreateAt(entity.getCreateAt() != null ? entity.getCreateAt().getTime() : System.currentTimeMillis());
		record.setUpdateAt(entity.getUpdateAt() != null ? entity.getUpdateAt().getTime() : record.getCreateAt());
		record.setFinishedAt(entity.getFinishedAt() != null ? Long.valueOf(entity.getFinishedAt().getTime()) : null);
		return record;
	}

	private AiJobItemEntity toItemEntity(JobItemRecord item) {
		AiJobItemEntity entity = new AiJobItemEntity();
		entity.setId(item.getId());
		entity.setJobId(item.getJobId());
		entity.setBatchNo(Integer.valueOf(item.getBatchNo()));
		entity.setTargetId(item.getTargetId());
		entity.setTargetTitle(truncate(item.getTargetTitle(), 120));
		entity.setStatus(item.getStatus());
		entity.setRetryCount(Integer.valueOf(item.getRetryCount()));
		entity.setPayloadJson(item.getPayloadJson());
		entity.setErrorCode(truncate(item.getErrorCode(), 32));
		entity.setErrorMessage(truncate(item.getErrorMessage(), 500));
		return entity;
	}

	private static String truncate(String value, int max) {
		if (value == null || value.length() <= max) {
			return value;
		}
		return value.substring(0, max);
	}

	private JobItemRecord toItemRecord(AiJobItemEntity entity) {
		JobItemRecord record = new JobItemRecord();
		record.setId(entity.getId());
		record.setJobId(entity.getJobId());
		record.setBatchNo(entity.getBatchNo() != null ? entity.getBatchNo().intValue() : 0);
		record.setTargetId(entity.getTargetId());
		record.setTargetTitle(entity.getTargetTitle());
		record.setStatus(entity.getStatus());
		record.setRetryCount(entity.getRetryCount() != null ? entity.getRetryCount().intValue() : 0);
		record.setPayloadJson(entity.getPayloadJson());
		record.setErrorCode(entity.getErrorCode());
		record.setErrorMessage(entity.getErrorMessage());
		return record;
	}

}
