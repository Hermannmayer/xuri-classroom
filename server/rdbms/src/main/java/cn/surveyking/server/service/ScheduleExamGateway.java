// 课表发卷与考试模块解耦网关接口。
package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.ScheduleSelectableExamView;
import cn.surveyking.server.domain.dto.StudentExamProgressView;
import cn.surveyking.server.domain.model.ScheduleExamBinding;
import cn.surveyking.server.domain.model.ScheduleItem;
import lombok.Data;

import java.util.List;
import java.util.Map;

public interface ScheduleExamGateway {

	/** 列出当前老师可选的试卷列表 */
	List<ScheduleSelectableExamView> listSelectableExams(String userId, String courseId, String keyword);

	/** 校验操作者是否有权使用该试卷 */
	void assertCanUseExam(String userId, String projectId);

	/** 向班级实际派发试卷、场次与可选班级公告 */
	DispatchResult dispatchExamToClass(ScheduleExamBinding binding, ScheduleItem item, String operatorId);

	/** 关闭已派发的班级试卷窗口 */
	void closeDispatchedExam(ScheduleExamBinding binding);

	/** 查询指定学员在多份试卷上的作答进度 */
	Map<String, StudentExamProgressView> queryStudentProgress(String studentId, String classId, List<String> projectIds);

	@Data
	class DispatchResult {

		private String classResourceId;

		private String sessionId;

	}

}
