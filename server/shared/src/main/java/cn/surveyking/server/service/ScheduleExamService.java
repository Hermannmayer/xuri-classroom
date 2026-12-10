// 课表定时发卷服务接口。
package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.ScheduleExamBindingView;
import cn.surveyking.server.domain.dto.ScheduleExamDispatchRequest;
import cn.surveyking.server.domain.dto.ScheduleSelectableExamView;

import java.util.List;

public interface ScheduleExamService {

	/** 列出当前用户可安排的试卷候选 */
	List<ScheduleSelectableExamView> listSelectable(String courseId, String keyword);

	/** 列出指定课次的发卷任务与实时交卷统计 */
	List<ScheduleExamBindingView> listByItem(String scheduleItemId);

	/** 新增立即或定时发卷任务 */
	ScheduleExamBindingView dispatch(ScheduleExamDispatchRequest request);

	/** 取消待发任务或关闭已派发窗口 */
	void cancel(String bindingId);

	/** 重试失败的发卷任务 */
	void retry(String bindingId);

}
