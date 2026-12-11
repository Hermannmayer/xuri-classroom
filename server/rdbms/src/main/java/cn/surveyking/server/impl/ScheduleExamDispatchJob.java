// 课表定时发卷多实例安全扫描与派发任务。
package cn.surveyking.server.impl;

import cn.surveyking.server.domain.model.ClassSchedule;
import cn.surveyking.server.domain.model.ScheduleExamBinding;
import cn.surveyking.server.domain.model.ScheduleItem;
import cn.surveyking.server.mapper.ClassScheduleMapper;
import cn.surveyking.server.mapper.ScheduleExamBindingMapper;
import cn.surveyking.server.mapper.ScheduleItemMapper;
import cn.surveyking.server.service.ScheduleExamGateway;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.Date;
import java.util.List;

@Slf4j
@Component
@RequiredArgsConstructor
public class ScheduleExamDispatchJob {

	private final ScheduleExamBindingMapper bindingMapper;

	private final ScheduleItemMapper scheduleItemMapper;

	private final ClassScheduleMapper classScheduleMapper;

	private final ScheduleExamGateway examGateway;

	private final PlatformTransactionManager transactionManager;

	/** 每 30 秒扫描一次到期的定时发卷绑定记录 */
	@Scheduled(initialDelay = 30_000L, fixedDelay = 30_000L)
	public void scanAndDispatch() {
		Date now = new Date();
		Date staleBefore = new Date(now.getTime() - 5 * 60_000L);
		bindingMapper.update(null,
				Wrappers.<ScheduleExamBinding>lambdaUpdate()
					.eq(ScheduleExamBinding::getDispatchStatus, "PROCESSING")
					.lt(ScheduleExamBinding::getUpdateAt, staleBefore)
					.set(ScheduleExamBinding::getDispatchStatus, "FAILED")
					.set(ScheduleExamBinding::getErrorMsg, "派发超时，系统自动回收"));
		List<ScheduleExamBinding> dueList = bindingMapper.selectList(Wrappers.<ScheduleExamBinding>lambdaQuery()
			.eq(ScheduleExamBinding::getDispatchStatus, "PENDING")
			.le(ScheduleExamBinding::getTriggerAt, now)
			.orderByAsc(ScheduleExamBinding::getTriggerAt)
			.last("limit 50"));
		for (ScheduleExamBinding binding : dueList) {
			dispatchWithLock(binding.getId());
		}
	}

	/** 乐观锁抢占单条 PENDING 记录并在独立事务中执行派发 */
	public void dispatchWithLock(String bindingId) {
		int locked = bindingMapper.update(null,
				Wrappers.<ScheduleExamBinding>lambdaUpdate()
					.eq(ScheduleExamBinding::getId, bindingId)
					.eq(ScheduleExamBinding::getDispatchStatus, "PENDING")
					.set(ScheduleExamBinding::getDispatchStatus, "PROCESSING"));
		if (locked == 0) {
			return;
		}
		TransactionTemplate template = new TransactionTemplate(transactionManager);
		template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
		try {
			template.executeWithoutResult(status -> executeSingleDispatch(bindingId));
		}
		catch (Exception ex) {
			log.warn("课表定时发卷失败 bindingId={}", bindingId, ex);
			markFailed(bindingId, ex.getMessage());
		}
	}

	private void executeSingleDispatch(String bindingId) {
		ScheduleExamBinding binding = bindingMapper.selectById(bindingId);
		if (binding == null) {
			return;
		}
		ScheduleItem item = scheduleItemMapper.selectById(binding.getScheduleItemId());
		ClassSchedule schedule = item != null ? classScheduleMapper.selectById(item.getScheduleId()) : null;
		if (item == null || schedule == null || "CANCELLED".equals(item.getStatus())
				|| "ARCHIVED".equals(schedule.getStatus())) {
			bindingMapper.update(null,
					Wrappers.<ScheduleExamBinding>lambdaUpdate()
						.eq(ScheduleExamBinding::getId, bindingId)
						.eq(ScheduleExamBinding::getDispatchStatus, "PROCESSING")
						.set(ScheduleExamBinding::getDispatchStatus, "CANCELLED")
						.set(ScheduleExamBinding::getErrorMsg, "关联课次已停课、删除或课表已归档"));
			return;
		}
		if (!"PUBLISHED".equals(schedule.getStatus())) {
			bindingMapper.update(null,
					Wrappers.<ScheduleExamBinding>lambdaUpdate()
						.eq(ScheduleExamBinding::getId, bindingId)
						.eq(ScheduleExamBinding::getDispatchStatus, "PROCESSING")
						.set(ScheduleExamBinding::getDispatchStatus, "PENDING"));
			return;
		}
		String operatorId = StringUtils.isNotBlank(binding.getCreateBy()) ? binding.getCreateBy() : "system";
		ScheduleExamGateway.DispatchResult result = examGateway.dispatchExamToClass(binding, item, operatorId);
		bindingMapper.update(null,
				Wrappers.<ScheduleExamBinding>lambdaUpdate()
					.eq(ScheduleExamBinding::getId, bindingId)
					.eq(ScheduleExamBinding::getDispatchStatus, "PROCESSING")
					.set(ScheduleExamBinding::getClassResourceId, result.getClassResourceId())
					.set(ScheduleExamBinding::getSessionId, result.getSessionId())
					.set(ScheduleExamBinding::getDispatchedAt, new Date())
					.set(ScheduleExamBinding::getDispatchStatus, "DISPATCHED")
					.set(ScheduleExamBinding::getErrorMsg, null));
	}

	private void markFailed(String bindingId, String rawMsg) {
		String err = StringUtils.left(StringUtils.defaultIfBlank(rawMsg, "派发失败"), 500);
		bindingMapper.update(null,
				Wrappers.<ScheduleExamBinding>lambdaUpdate()
					.eq(ScheduleExamBinding::getId, bindingId)
					.set(ScheduleExamBinding::getDispatchStatus, "FAILED")
					.set(ScheduleExamBinding::getErrorMsg, err));
	}

}
