package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.security.CookieSigner;
import cn.surveyking.server.core.uitls.ContextHelper;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.AnswerQuery;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.service.AnonymousIdentityService;
import cn.surveyking.server.service.AnswerService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

import java.util.Objects;

import static org.apache.commons.lang3.StringUtils.isBlank;
import static org.apache.commons.lang3.StringUtils.isNotBlank;

@Component
@RequiredArgsConstructor
public class AnswerLookup {

	private final AnswerService answerService;

	private final AnswerMapper answerMapper;

	private final CookieSigner cookieSigner;

	private final AnonymousIdentityService anonymousIdentityService;

	public AnswerView getAnswerForProject(String projectId, String answerId) {
		return getAnswerForProject(projectId, answerId, false);
	}

	/** 取历史答卷：查不到或已被删除返回 null，由调用方按「没有历史答卷」降级；存在但不属于当前访问者仍抛越权异常，避免把异常吞进事务导致提交失败 */
	public AnswerView findAnswerForProject(String projectId, String answerId) {
		if (isBlank(answerId) || answerMapper.selectById(answerId) == null) {
			return null;
		}
		return getAnswerForProject(projectId, answerId);
	}

	public AnswerView getAnswerForProject(String projectId, String answerId, boolean rankEnabled) {
		if (isBlank(projectId) || isBlank(answerId)) {
			throw new AccessDeniedException("无权限访问该答案");
		}
		AnswerQuery answerQuery = new AnswerQuery();
		answerQuery.setId(answerId);
		AnswerView answerView = answerService.getAnswer(answerQuery);
		if (answerView == null || !Objects.equals(projectId, answerView.getProjectId())) {
			throw new AccessDeniedException("无权限访问该答案");
		}

		assertAnswerOwnership(answerView);
		if (rankEnabled) {
			answerQuery.setRankEnabled(true);
			return answerService.getAnswer(answerQuery);
		}
		return answerView;
	}

	/** 答卷归属校验：实名答卷严格匹配登录用户，匿名答卷仅认当前匿名主体或有效签名 Cookie。 */
	private void assertAnswerOwnership(AnswerView answerView) {
		if (isNotBlank(answerView.getCreateBy())) {
			String userId = SecurityContextUtils.getUserId();
			if (isNotBlank(userId) && Objects.equals(userId, answerView.getCreateBy())) {
				return;
			}
			throw new AccessDeniedException("无权访问该答卷");
		}

		String subjectId = anonymousIdentityService.currentSubjectId();
		if (isNotBlank(subjectId) && Objects.equals(subjectId, answerView.getAnonymousSubjectId())) {
			return;
		}

		String projectId = answerView.getProjectId();
		String randomCookie = ContextHelper.getCookie(AppConsts.COOKIE_RANDOM_PROJECT_PREFIX + projectId);
		if (cookieSigner.verify("random", projectId, randomCookie)
			.map(verifiedId -> Objects.equals(verifiedId, answerView.getId()))
			.orElse(false)) {
			return;
		}

		String resultCookie = ContextHelper.getCookie(AppConsts.COOKIE_RESULT_PREFIX + projectId);
		if (cookieSigner.verify("result", projectId, resultCookie)
			.map(verifiedId -> Objects.equals(verifiedId, answerView.getId()))
			.orElse(false)) {
			return;
		}

		throw new AccessDeniedException("无权访问该答卷");
	}

}
