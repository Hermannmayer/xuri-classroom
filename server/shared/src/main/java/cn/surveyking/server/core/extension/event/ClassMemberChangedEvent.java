// 班级成员变动事务提交后发布的领域事件。
package cn.surveyking.server.core.extension.event;

/** 标识学员加入或移出班级。 */
public record ClassMemberChangedEvent(String classId, String userId, String action) {
}
