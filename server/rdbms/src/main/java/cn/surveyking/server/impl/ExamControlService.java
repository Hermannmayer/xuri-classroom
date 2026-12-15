package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.security.CookieSigner;
import cn.surveyking.server.core.uitls.ContextHelper;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.AnswerMetaInfo;
import cn.surveyking.server.domain.dto.AnswerRequest;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.PublicSwitchScreenRequest;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.service.AnonymousIdentityService;
import cn.surveyking.server.service.ProjectService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import org.springframework.util.CollectionUtils;

import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Objects;
import java.util.Set;

import static org.apache.commons.lang3.StringUtils.isBlank;
import static org.apache.commons.lang3.StringUtils.isNotBlank;

@Component
@RequiredArgsConstructor
public class ExamControlService {

	private final ProjectService projectService;

	private final AnswerServiceImpl answerService;

	private final CookieSigner cookieSigner;

	private final AnonymousIdentityService anonymousIdentityService;

	private final Cache<String, Object> switchScreenLocks = Caffeine.newBuilder()
		.maximumSize(20_000L)
		.expireAfterAccess(Duration.ofHours(4))
		.build();

	private final Cache<String, Long> examStartTimes = Caffeine.newBuilder()
		.maximumSize(50_000L)
		.expireAfterAccess(Duration.ofHours(12))
		.build();

	/**
	 * 记录或读取当前作答者的服务端首次开考时间（毫秒时间戳）；不允许在未交卷前重置已有活跃计时
	 * @param projectId 项目ID
	 * @param reset 保留签名兼容，活跃计时仅在正式交卷 evict 后才重新开始
	 * @return 开考时间
	 */
	public Long recordOrGetExamStartTime(String projectId, boolean reset) {
		if (isBlank(projectId)) {
			return System.currentTimeMillis();
		}
		String userId = SecurityContextUtils.getUserId();
		if (isNotBlank(userId)) {
			String key = projectId + ":u:" + userId;
			return examStartTimes.get(key, k -> System.currentTimeMillis());
		}
		// 匿名考生：确保签发匿名主体 Cookie，同时绑定 IP 兜底键，防止清空 Cookie 重置计时
		String anonKey = ensureAnonymousStartKey(projectId);
		String ipKey = anonymousIpStartKey(projectId);
		Long existing = anonKey != null ? examStartTimes.getIfPresent(anonKey) : null;
		Long ipExisting = ipKey != null ? examStartTimes.getIfPresent(ipKey) : null;
		Long startedAt = earliest(existing, ipExisting);
		if (startedAt == null) {
			startedAt = System.currentTimeMillis();
		}
		if (anonKey != null) {
			examStartTimes.put(anonKey, startedAt);
		}
		if (ipKey != null) {
			examStartTimes.put(ipKey, startedAt);
		}
		return startedAt;
	}

	/** 读取已记录的服务端开考时间，未记录返回 null */
	public Long getExamStartTime(String projectId) {
		if (isBlank(projectId)) {
			return null;
		}
		String userId = SecurityContextUtils.getUserId();
		if (isNotBlank(userId)) {
			return examStartTimes.getIfPresent(projectId + ":u:" + userId);
		}
		String anon = ContextHelper.getCookie(AnonymousIdentityServiceImpl.COOKIE_NAME);
		Long anonStart = isNotBlank(anon) ? examStartTimes.getIfPresent(projectId + ":a:" + anon) : null;
		String ipKey = anonymousIpStartKey(projectId);
		Long ipStart = ipKey != null ? examStartTimes.getIfPresent(ipKey) : null;
		return earliest(anonStart, ipStart);
	}

	/** 交卷后清理服务端开考时间记录，便于重考重新计时 */
	public void evictExamStartTime(String projectId) {
		if (isBlank(projectId)) {
			return;
		}
		String userId = SecurityContextUtils.getUserId();
		if (isNotBlank(userId)) {
			examStartTimes.invalidate(projectId + ":u:" + userId);
			return;
		}
		String anon = ContextHelper.getCookie(AnonymousIdentityServiceImpl.COOKIE_NAME);
		if (isNotBlank(anon)) {
			examStartTimes.invalidate(projectId + ":a:" + anon);
		}
		String ipKey = anonymousIpStartKey(projectId);
		if (ipKey != null) {
			examStartTimes.invalidate(ipKey);
		}
	}

	private String ensureAnonymousStartKey(String projectId) {
		String anon = ContextHelper.getCookie(AnonymousIdentityServiceImpl.COOKIE_NAME);
		if (isBlank(anon)) {
			HttpServletRequest req = ContextHelper.getCurrentHttpRequest();
			HttpServletResponse resp = ContextHelper.getCurrentHttpResponse();
			if (req != null && resp != null) {
				anon = anonymousIdentityService.ensureSubject(req, resp);
			}
		}
		return isNotBlank(anon) ? projectId + ":a:" + anon : null;
	}

	private String anonymousIpStartKey(String projectId) {
		HttpServletRequest req = ContextHelper.getCurrentHttpRequest();
		if (req == null) {
			return null;
		}
		String ip = req.getHeader("X-Forwarded-For");
		if (isNotBlank(ip)) {
			int comma = ip.indexOf(',');
			ip = (comma > 0 ? ip.substring(0, comma) : ip).trim();
		}
		else {
			ip = req.getRemoteAddr();
		}
		return isNotBlank(ip) ? projectId + ":ip:" + ip : null;
	}

	private static Long earliest(Long a, Long b) {
		if (a == null) {
			return b;
		}
		if (b == null) {
			return a;
		}
		return Math.min(a, b);
	}

	/** 切屏计数落库：累加到答卷 metaInfo.switchScreenTimes */
	public Integer recordSwitchScreen(PublicSwitchScreenRequest request) {
		if (request == null || isBlank(request.getProjectId())) {
			throw new IllegalArgumentException("缺少问卷标识");
		}
		ProjectView project = projectService.getProject(request.getProjectId());
		if (project == null) {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound);
		}
		Answer answer = null;
		if (isNotBlank(request.getAnswerId())) {
			answer = answerService.getById(request.getAnswerId());
			if (answer == null || !Objects.equals(request.getProjectId(), answer.getProjectId())) {
				throw new AccessDeniedException("无权限访问该答案");
			}

			String userId = SecurityContextUtils.getUserId();
			boolean owned = isNotBlank(userId) && Objects.equals(userId, answer.getCreateBy());
			if (!owned && isBlank(answer.getCreateBy())) {
				String targetAnswerId = answer.getId();
				String rawCookie = ContextHelper
					.getCookie(AppConsts.COOKIE_RANDOM_PROJECT_PREFIX + answer.getProjectId());
				owned = cookieSigner.verify("random", answer.getProjectId(), rawCookie)
					.map(verifiedId -> Objects.equals(verifiedId, targetAnswerId))
					.orElse(false);
			}
			if (!owned) {
				throw new AccessDeniedException("无权限访问该答案");
			}
		}
		else if (SecurityContextUtils.getUserId() != null) {
			answer = answerService.getOne(Wrappers.<Answer>lambdaQuery()
				.eq(Answer::getProjectId, request.getProjectId())
				.eq(Answer::getCreateBy, SecurityContextUtils.getUserId())
				.orderByDesc(Answer::getCreateAt)
				.last("limit 1"));
		}
		if (answer == null) {
			return 0;
		}

		synchronized (switchScreenLocks.get(answer.getId(), k -> new Object())) {
			Answer latest = answerService.getById(answer.getId());
			if (latest == null) {
				return 0;
			}
			AnswerMetaInfo metaInfo = latest.getMetaInfo() == null ? new AnswerMetaInfo() : latest.getMetaInfo();
			int times = metaInfo.getSwitchScreenTimes() == null ? 0 : metaInfo.getSwitchScreenTimes();
			times += 1;
			metaInfo.setSwitchScreenTimes(times);
			java.util.List<Long> switchAt = metaInfo.getSwitchScreenAt() == null ? new java.util.ArrayList<>()
					: new java.util.ArrayList<>(metaInfo.getSwitchScreenAt());
			if (switchAt.size() < 100) {
				switchAt.add(System.currentTimeMillis());
			}
			metaInfo.setSwitchScreenAt(switchAt);

			Answer patch = new Answer();
			patch.setId(latest.getId());
			patch.setMetaInfo(metaInfo);
			answerService.updateById(patch);
			return times;
		}
	}

	/** 闯关模式（passMode）超时裁决：结合客户端上报与服务端真实开考时长兜底校验 */
	public void applyPassModePenalty(ProjectView project, AnswerRequest request, AnswerView answerView) {
		ProjectSetting setting = project.getSetting();
		ProjectSetting.ExamSetting examSetting = setting == null ? null : setting.getExamSetting();
		if (examSetting == null || !Boolean.TRUE.equals(examSetting.getPassMode())) {
			return;
		}
		AnswerMetaInfo metaInfo = request.getMetaInfo();
		Integer limit = examSetting.getPassModePerSeconds();
		Set<String> timeouts = new LinkedHashSet<>();
		if (metaInfo != null && metaInfo.getPassModeTimeouts() != null) {
			timeouts.addAll(metaInfo.getPassModeTimeouts());
		}
		java.util.Map<String, Integer> reportedTimes = metaInfo == null ? null : metaInfo.getPassModeTimes();
		if (limit != null && limit > 0 && reportedTimes != null) {
			reportedTimes.forEach((questionId, spent) -> {
				if (spent != null && spent >= limit) {
					timeouts.add(questionId);
				}
			});
		}

		// 服务端真实耗时校验：防止客户端篡改或省略 passModeTimes/passModeTimeouts 绕过超时扣分
		Long serverStartAt = getExamStartTime(project.getId());
		if (serverStartAt != null && limit != null && limit > 0) {
			java.util.List<String> questionIds = new ArrayList<>();
			if (answerView.getExamInfo() != null && answerView.getExamInfo().getQuestionScore() != null) {
				questionIds.addAll(answerView.getExamInfo().getQuestionScore().keySet());
			}
			else if (request.getAnswer() != null) {
				questionIds.addAll(request.getAnswer().keySet());
			}
			int questionCount = questionIds.size();
			if (questionCount > 0) {
				long serverElapsedSec = Math.max(0L, (System.currentTimeMillis() - serverStartAt) / 1000L);
				long graceSec = Math.max(5L, questionCount * 2L);
				long maxAllowedTotalSec = (long) questionCount * limit + graceSec;
				if (serverElapsedSec > maxAllowedTotalSec) {
					long excessSec = serverElapsedSec - maxAllowedTotalSec;
					int minTimedOutCount = (int) Math.min(questionCount,
							Math.max(1L, (excessSec + limit - 1L) / limit));
					if (timeouts.size() < minTimedOutCount) {
						java.util.List<String> candidates = new ArrayList<>();
						for (String qId : questionIds) {
							if (!timeouts.contains(qId)) {
								candidates.add(qId);
							}
						}
						candidates.sort((a, b) -> {
							Integer sa = reportedTimes == null ? null : reportedTimes.get(a);
							Integer sb = reportedTimes == null ? null : reportedTimes.get(b);
							if (sa == null && sb == null) {
								return 0;
							}
							if (sa == null) {
								return -1;
							}
							if (sb == null) {
								return 1;
							}
							return Integer.compare(sb, sa);
						});
						for (String qId : candidates) {
							if (timeouts.size() >= minTimedOutCount) {
								break;
							}
							timeouts.add(qId);
						}
					}
				}
			}
		}

		if (timeouts.isEmpty() && CollectionUtils.isEmpty(reportedTimes)) {
			return;
		}

		if (ProjectModeEnum.exam.equals(project.getMode()) && answerView.getExamInfo() != null) {
			LinkedHashMap<String, Double> questionScore = answerView.getExamInfo().getQuestionScore();
			if (questionScore != null) {
				timeouts.forEach(questionId -> questionScore.put(questionId, 0.0D));
				double total = questionScore.values()
					.stream()
					.filter(Objects::nonNull)
					.mapToDouble(Double::doubleValue)
					.sum();
				answerView.setExamScore(total);
			}
		}

		Answer saved = answerService.getById(answerView.getId());
		if (saved == null) {
			return;
		}
		AnswerMetaInfo savedMeta = saved.getMetaInfo() == null ? new AnswerMetaInfo() : saved.getMetaInfo();
		if (reportedTimes != null) {
			savedMeta.setPassModeTimes(reportedTimes);
		}
		savedMeta.setPassModeTimeouts(new ArrayList<>(timeouts));
		saved.setMetaInfo(savedMeta);
		if (ProjectModeEnum.exam.equals(project.getMode())) {
			saved.setExamScore(answerView.getExamScore());
			saved.setExamInfo(answerView.getExamInfo());
		}
		answerService.updateById(saved);
	}

	/** 判断考试是否结束，未设置默认为已结束 */
	public boolean examFinished(ProjectSetting.ExamSetting examSetting) {
		if (examSetting.getEndTime() == null || examSetting.getEndTime() < System.currentTimeMillis()) {
			return true;
		}
		return false;
	}

}
