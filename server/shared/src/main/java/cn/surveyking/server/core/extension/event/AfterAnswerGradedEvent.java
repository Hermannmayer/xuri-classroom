// 答卷评分或批改完成事务提交后发布的领域事件。
package cn.surveyking.server.core.extension.event;

/** 标识一份答卷的总分已由人工或 AI 批改更新。 */
public record AfterAnswerGradedEvent(String projectId, String answerId, Double totalScore, String graderId,
		boolean isAiGraded) {
}
