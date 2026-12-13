package cn.surveyking.server.impl;

import cn.surveyking.server.mapper.AnswerMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;













@Component
@RequiredArgsConstructor
public class AnswerAttemptAllocator {

	private final AnswerMapper answerMapper;

	/** 返回 下一次作答序号；没有历史答卷时从 0 开始 */
	public int next(String projectId, String createBy) {
		Integer max = answerMapper.selectMaxAttemptNo(projectId, createBy);
		return max == null ? 0 : max + 1;
	}

	/** 返回下一次作答序号；匿名答卷按 (projectId, anonymousSubjectId, answererName) 隔离计数，双空时返回 0。 */
	public int next(String projectId, String createBy, String anonymousSubjectId, String answererName) {
		if (org.springframework.util.StringUtils.hasText(createBy)) {
			Integer max = answerMapper.selectMaxAttemptNo(projectId, createBy);
			return max == null ? 0 : max + 1;
		}
		if (org.springframework.util.StringUtils.hasText(anonymousSubjectId)) {
			String normalizedName = answererName == null ? null : answererName.trim();
			if (normalizedName != null && normalizedName.isEmpty()) {
				normalizedName = null;
			}
			Integer max = answerMapper.selectMaxAnonymousAttemptNo(projectId, anonymousSubjectId, normalizedName);
			return max == null ? 0 : max + 1;
		}
		return 0;
	}

}
