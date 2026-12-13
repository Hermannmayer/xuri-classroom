// 交卷保存事务提交后发布的领域事件。
package cn.surveyking.server.core.extension.event;

import java.util.Date;

/** 标识一份答卷已提交并落库。 */
public record AfterAnswerSavedEvent(String projectId, String answerId, String userId, String anonymousSubjectId,
		Double examScore, Date submittedAt) {
}
