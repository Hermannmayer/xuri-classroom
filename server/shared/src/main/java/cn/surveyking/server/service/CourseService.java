// 课程目录与作息节次服务接口。
package cn.surveyking.server.service;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.domain.dto.CourseQuery;
import cn.surveyking.server.domain.dto.CourseRequest;
import cn.surveyking.server.domain.dto.CourseView;
import cn.surveyking.server.domain.dto.SchedulePeriodRequest;
import cn.surveyking.server.domain.dto.SchedulePeriodView;

import java.util.List;

public interface CourseService {

	/** 分页查询课程目录 */
	PaginationResponse<CourseView> list(CourseQuery query);

	/** 获取单个课程详情 */
	CourseView getById(String id);

	/** 新建课程 */
	CourseView create(CourseRequest request);

	/** 更新课程 */
	CourseView update(CourseRequest request);

	/** 删除课程（被课次引用时拒绝） */
	void delete(String id);

	/** 查询作息节次模板 */
	List<SchedulePeriodView> listPeriods();

	/** 批量保存作息节次模板 */
	void savePeriods(List<SchedulePeriodRequest> requests);

}
