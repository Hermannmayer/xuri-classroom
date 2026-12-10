// 班级课表与排课引擎服务接口。
package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.ClassSchedulePublishRequest;
import cn.surveyking.server.domain.dto.ClassScheduleSaveRequest;
import cn.surveyking.server.domain.dto.ClassScheduleView;
import cn.surveyking.server.domain.dto.ScheduleBatchResultView;
import cn.surveyking.server.domain.dto.ScheduleConflictCheckRequest;
import cn.surveyking.server.domain.dto.ScheduleConflictView;
import cn.surveyking.server.domain.dto.ScheduleImportResultView;
import cn.surveyking.server.domain.dto.ScheduleItemBatchRequest;
import cn.surveyking.server.domain.dto.ScheduleItemQuery;
import cn.surveyking.server.domain.dto.ScheduleItemSaveRequest;
import cn.surveyking.server.domain.dto.ScheduleItemSaveResultView;
import cn.surveyking.server.domain.dto.ScheduleItemStatusRequest;
import cn.surveyking.server.domain.dto.ScheduleItemView;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

public interface ScheduleService {

	/** 查询可见班级课表列表 */
	List<ClassScheduleView> listClassSchedules(String classId);

	/** 新建或编辑班级课表主信息 */
	ClassScheduleView saveClassSchedule(ClassScheduleSaveRequest request);

	/** 发布、归档或转回草稿 */
	ClassScheduleView publishClassSchedule(ClassSchedulePublishRequest request);

	/** 查询课表课次列表 */
	List<ScheduleItemView> listItems(ScheduleItemQuery query);

	/** 预检班级与老师时间冲突 */
	List<ScheduleConflictView> checkConflicts(ScheduleConflictCheckRequest request);

	/** 保存或调整单节排课 */
	ScheduleItemSaveResultView saveItem(ScheduleItemSaveRequest request);

	/** 按周规律批量生成课次 */
	ScheduleBatchResultView batchCreateItems(ScheduleItemBatchRequest request);

	/** 停课或恢复正常 */
	ScheduleItemSaveResultView updateItemStatus(ScheduleItemStatusRequest request);

	/** 逻辑删除课次 */
	void deleteItem(String id);

	/** 生成课表 Excel 导入模板（含系统课程、节次、教职工参考） */
	byte[] buildImportTemplate();

	/** 从 Excel 批量导入课次到指定班级课表 */
	ScheduleImportResultView importItems(String scheduleId, MultipartFile file, String conflictPolicy,
			boolean autoCreateCourse);

}
