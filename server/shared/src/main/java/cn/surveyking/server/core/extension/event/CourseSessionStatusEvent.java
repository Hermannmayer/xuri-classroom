// 课程场次状态变更事务提交后发布的领域事件。
package cn.surveyking.server.core.extension.event;

/** 标识班级课程或考试场次状态发生变化。 */
public record CourseSessionStatusEvent(String classId, String sessionId, String oldStatus, String newStatus) {
}
