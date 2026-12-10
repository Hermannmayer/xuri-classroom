package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.AnswerRequest;
import cn.surveyking.server.domain.dto.AnswerView;

/** 交卷幂等存储接口：单机默认使用内存锁与短窗缓存，多实例可替换为分布式实现 */
public interface SubmitIdempotencyStore {

	Object lockFor(String idempotencyKey);

	void releaseLock(String idempotencyKey, Object lock);

	String buildSubmitIdempotencyKey(AnswerRequest request);

	AnswerView replayRecentSubmit(String idempotencyKey);

	void rememberSubmit(String idempotencyKey, AnswerView created);

}
