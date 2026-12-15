package cn.surveyking.server.impl;

import cn.surveyking.server.core.common.Tuple2;
import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.security.AuthenticationCookieService;
import cn.surveyking.server.core.security.CookieSigner;
import cn.surveyking.server.core.uitls.ContextHelper;
import cn.surveyking.server.core.uitls.CronHelper;
import cn.surveyking.server.core.uitls.IPUtils;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.AnswerQuery;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.service.AnswerService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.web.util.WebUtils;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Date;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

@Component
@RequiredArgsConstructor
@Slf4j
public class AnswerLimitGuard {

	private final AnswerService answerService;

	private final CookieSigner cookieSigner;

	private final AuthenticationCookieService authenticationCookieService;

	private static final int LIMIT_LOCK_STRIPES = 1024;

	private static final long RESERVATION_TTL_MS = 5000L;

	private final Object[] limitLockStripes = initLockStripes();

	private final ConcurrentMap<String, AttemptReservation> attemptReservations = new ConcurrentHashMap<>();

	private static Object[] initLockStripes() {
		Object[] stripes = new Object[LIMIT_LOCK_STRIPES];
		for (int i = 0; i < LIMIT_LOCK_STRIPES; i++) {
			stripes[i] = new Object();
		}
		return stripes;
	}

	public void validateLoginLimit(String projectId, ProjectSetting setting) {
		validateLoginLimit(projectId, setting, false);
	}

	public void validateLoginLimit(String projectId, ProjectSetting setting, boolean isNewAttempt) {
		String userId = SecurityContextUtils.getUserId();
		if (userId == null) {
			log.info("user is empty");
			return;
		}
		AnswerQuery query = new AnswerQuery();
		query.setProjectId(projectId);
		query.setCreateBy(userId);
		doValidate(setting, query, setting.getAnswerSetting().getLoginLimit(), isNewAttempt);
	}

	public void validateCookieLimit(String projectId, ProjectSetting setting) {
		validateCookieLimit(projectId, setting, false);
	}

	public void validateCookieLimit(String projectId, ProjectSetting setting, boolean isNewAttempt) {
		HttpServletRequest request = ContextHelper.getCurrentHttpRequest();
		Cookie limitCookie = WebUtils.getCookie(request, AppConsts.COOKIE_LIMIT_NAME);
		if (limitCookie == null) {
			HttpServletResponse response = ContextHelper.getCurrentHttpResponse();
			if (response != null) {
				ResponseCookie cookie = ResponseCookie.from(AppConsts.COOKIE_LIMIT_NAME, UUID.randomUUID().toString())
					.path("/")
					.httpOnly(true)
					.sameSite("Lax")
					.secure(isSecureRequest(request))
					.maxAge(Duration.ofDays(100L * 360))
					.build();
				response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
			}
			return;
		}
		AnswerQuery query = new AnswerQuery();
		query.setProjectId(projectId);
		query.setCookie(limitCookie.getValue());
		doValidate(setting, query, setting.getAnswerSetting().getCookieLimit(), isNewAttempt);
	}

	public void validateIpLimit(String projectId, ProjectSetting setting) {
		validateIpLimit(projectId, setting, false);
	}

	public void validateIpLimit(String projectId, ProjectSetting setting, boolean isNewAttempt) {
		HttpServletRequest request = ContextHelper.getCurrentHttpRequest();
		String ip = IPUtils.getClientIpAddress(request);
		if (ip == null) {
			log.info("ip is empty");
			return;
		}
		AnswerQuery query = new AnswerQuery();
		query.setProjectId(projectId);
		query.setIp(ip);
		doValidate(setting, query, setting.getAnswerSetting().getIpLimit(), isNewAttempt);
	}

	public void validateWhitelistLimit(String projectId, ProjectSetting setting) {
		validateWhitelistLimit(projectId, setting, false);
	}

	public void validateWhitelistLimit(String projectId, ProjectSetting setting, boolean isNewAttempt) {
		AnswerQuery query = new AnswerQuery();
		query.setProjectId(projectId);
		String createBy = (String) ContextHelper.getCurrentHttpRequest().getAttribute("createBy");
		if (createBy != null) {
			query.setCreateBy(createBy);
			doValidate(setting, query, setting.getAnswerSetting().getWhitelistLimit(), isNewAttempt);
		}
	}

	private void doValidate(ProjectSetting setting, AnswerQuery query, ProjectSetting.UniqueLimitSetting limitSetting,
			boolean isNewAttempt) {
		if (limitSetting == null || limitSetting.getLimitFreq() == null) {
			return;
		}
		CronHelper helper = new CronHelper(limitSetting.getLimitFreq().getCron());
		Tuple2<LocalDateTime, LocalDateTime> currentWindow = helper.currentWindow();
		if (currentWindow != null) {
			query.setStartTime(Date.from(currentWindow.getFirst().atZone(ZoneId.systemDefault()).toInstant()));
			query.setEndTime(Date.from(currentWindow.getSecond().atZone(ZoneId.systemDefault()).toInstant()));
		}
		String lockKey = buildLimitLockKey(query);
		Object stripe = limitLockStripes[Math.floorMod(lockKey.hashCode(), LIMIT_LOCK_STRIPES)];
		synchronized (stripe) {
			long total = answerService.count(query);

			if (!isNewAttempt && setting.getSubmittedSetting() != null
					&& Boolean.TRUE.equals(setting.getSubmittedSetting().getEnableUpdate())) {
				return;
			}
			long now = System.currentTimeMillis();
			AttemptReservation existing = attemptReservations.get(lockKey);
			int inFlight = 0;
			if (existing != null && now - existing.at <= RESERVATION_TTL_MS && total <= existing.baselineDbCount) {
				inFlight = existing.pending;
			}
			else if (existing != null) {
				attemptReservations.remove(lockKey, existing);
			}
			long effectiveTotal = total + inFlight;
			if (limitSetting.getLimitNum() != null && effectiveTotal >= limitSetting.getLimitNum()) {
				throw new ErrorCodeException(ErrorCode.SurveySubmitted);
			}
			if (isNewAttempt && limitSetting.getLimitNum() != null) {
				attemptReservations.put(lockKey, new AttemptReservation(now, total, inFlight + 1));
				if (attemptReservations.size() > 5000) {
					attemptReservations.entrySet().removeIf(e -> now - e.getValue().at > RESERVATION_TTL_MS);
				}
			}
		}
	}

	private String buildLimitLockKey(AnswerQuery query) {
		StringBuilder sb = new StringBuilder();
		sb.append(query.getProjectId()).append('|');
		if (query.getCreateBy() != null) {
			sb.append("u:").append(query.getCreateBy());
		}
		else if (query.getCookie() != null) {
			sb.append("c:").append(query.getCookie());
		}
		else if (query.getIp() != null) {
			sb.append("ip:").append(query.getIp());
		}
		sb.append('|').append(query.getStartTime() == null ? 0L : query.getStartTime().getTime());
		sb.append('|').append(query.getEndTime() == null ? 0L : query.getEndTime().getTime());
		return sb.toString();
	}

	private static final class AttemptReservation {
		private final long at;
		private final long baselineDbCount;
		private final int pending;

		private AttemptReservation(long at, long baselineDbCount, int pending) {
			this.at = at;
			this.baselineDbCount = baselineDbCount;
			this.pending = pending;
		}
	}

	/** 记录「本机已通过某问卷的密码」：HMAC 签名 Cookie，2 小时有效 */
	public void markPasswordPassed(String projectId, String password) {
		try {
			HttpServletResponse response = ContextHelper.getCurrentHttpResponse();
			if (response == null) {
				return;
			}
			String value = cookieSigner.sign("pwd", projectId, sha256(password));
			ResponseCookie cookie = ResponseCookie.from(AppConsts.COOKIE_PWD_PREFIX + projectId, value)
				.path("/")
				.httpOnly(true)
				.sameSite("Lax")
				.secure(isSecureRequest(ContextHelper.getCurrentHttpRequest()))
				.maxAge(Duration.ofHours(2))
				.build();
			response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
		}
		catch (Exception e) {
			log.warn("写入问卷密码通过标记失败: projectId={}", projectId, e);
		}
	}

	public boolean isPasswordPassed(String projectId, String password) {
		try {
			String actual = ContextHelper.getCookie(AppConsts.COOKIE_PWD_PREFIX + projectId);
			String expectedHash = sha256(password);
			return cookieSigner.verify("pwd", projectId, actual).map(expectedHash::equals).orElse(false);
		}
		catch (Exception e) {
			return false;
		}
	}

	private boolean isSecureRequest(HttpServletRequest request) {
		return request != null && authenticationCookieService.isSecure(request);
	}

	private static String sha256(String text) {
		try {
			MessageDigest digest = MessageDigest.getInstance("SHA-256");
			byte[] hash = digest.digest(text.getBytes(StandardCharsets.UTF_8));
			StringBuilder sb = new StringBuilder(hash.length * 2);
			for (byte b : hash) {
				sb.append(String.format("%02x", b));
			}
			return sb.toString();
		}
		catch (Exception e) {
			throw new IllegalStateException(e);
		}
	}

}
