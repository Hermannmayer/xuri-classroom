package cn.surveyking.server.core.extension.event;

/** 班级/部门删除领域事件，供扩展模块清理自身关联数据 */
public record ClassDeletedEvent(String classId) {
}
