// 学员「我的课表」服务接口。
package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.StudentScheduleItemDetailView;
import cn.surveyking.server.domain.dto.StudentScheduleItemView;

import java.util.List;

public interface ScheduleStudentService {

	/** 查询当前学员所在全部已发布班级的周课表课次 */
	List<StudentScheduleItemView> listWeek(String startDate, String endDate);

	/** 查询单个课次的学员学习详情（资料、题库、随堂考试） */
	StudentScheduleItemDetailView getItemDetail(String itemId);

}
