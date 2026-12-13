package cn.surveyking.server.demo;

import cn.surveyking.server.core.extension.spi.DemoExtensionProvider;
import cn.surveyking.server.core.security.AuthenticationCookieService;
import cn.surveyking.server.core.uitls.IPUtils;
import cn.surveyking.server.domain.dto.UserInfo;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.UserService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpCookie;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 独立演示体验接口：仅在 xuri.demo.enabled=true 时加载，生产环境关闭后零注册。
 */
@Slf4j
@RestController
@RequiredArgsConstructor
@RequestMapping("${api.prefix}/demo")
@ConditionalOnProperty(name = "xuri.demo.enabled", havingValue = "true")
public class DemoApi {

	private static final ZoneId RESET_ZONE = ZoneId.of("Asia/Shanghai");

	private static final int SWITCH_RATE_LIMIT_PER_MIN = 20;

	private static final long RATE_WINDOW_MS = 60_000L;

	private static final List<String> RESTRICTED_ACTIONS = List.of(
			"system.setting",
			"system.role",
			"system.backup",
			"system.protection",
			"system.token",
			"account.password",
			"ai.real_model");

	private static final Map<String, String[]> ROLE_ACCOUNTS = Map.of(
			"admin", new String[] { "demo_admin", "demo_admin_id" },
			"teacher", new String[] { "demo_teacher", "demo_teacher_id" },
			"student", new String[] { "demo_student", "demo_student_id" });

	private final Instant startedAt = Instant.now();

	private final ConcurrentHashMap<String, Deque<Long>> switchBuckets = new ConcurrentHashMap<>();

	private final UserService userService;

	private final UserMapper userMapper;

	private final AuthenticationCookieService authenticationCookieService;

	private final DemoExtensionProvider demoExtensionProvider;

	@Value("${xuri.demo.reset-schedule-text:每日 04:00 自动重置}")
	private String resetScheduleText;

	@Value("${xuri.demo.reset-hour:4}")
	private int resetHour;

	@Value("${xuri.demo.last-reset-file:/app/files/.demo_last_reset}")
	private String lastResetFile;

	@GetMapping("/status")
	public Map<String, Object> status(@RequestParam(value = "ref", required = false) String ref) {
		Map<String, Object> result = new LinkedHashMap<>();
		result.put("enabled", true);
		result.put("resetScheduleText", resetScheduleText);
		result.put("lastResetAt", resolveLastResetAt().toString());
		result.put("nextResetAt", resolveNextResetAt().toInstant().toString());
		result.put("demoAccounts", List.of(
				accountCard("admin", "demo_admin", "管理员", "全景数据大屏、班级学员管理、题库与防拷贝水印配置"),
				accountCard("teacher", "demo_teacher", "讲师", "待批改答卷阅卷、班级排课表、AI 辅助出题与批改"),
				accountCard("student", "demo_student", "学员", "随堂测验答题、交卷解析与错题本巩固练习")));
		result.put("restrictedActions", RESTRICTED_ACTIONS);
		result.put("extra", demoExtensionProvider.extraStatus(ref));
		return result;
	}

	@PostMapping("/switch-role")
	public ResponseEntity<UserInfo> switchRole(@RequestBody(required = false) SwitchRoleRequest request,
			HttpServletRequest httpRequest) {
		String clientIp = IPUtils.getClientIpAddress(httpRequest);
		checkSwitchRateLimit(clientIp);

		String role = request == null || request.getRole() == null ? "" : request.getRole().trim().toLowerCase();
		String[] target = ROLE_ACCOUNTS.get(role);
		if (target == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "仅支持切换到 admin、teacher 或 student 演示角色");
		}

		String username = target[0];
		String fallbackUserId = target[1];
		User userEntity = userMapper.getUser(null, username);
		String userId = userEntity != null && StringUtils.hasText(userEntity.getId()) ? userEntity.getId()
				: fallbackUserId;
		UserInfo user = userService.loadUserById(userId);
		if (user == null) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "内置演示账号尚未初始化：" + username);
		}

		String token = authenticationCookieService.createToken(user.getUserId());
		HttpCookie cookie = authenticationCookieService.createCookie(token, httpRequest);
		log.info("Demo 角色切换成功 role={} userId={} ip={}", role, user.getUserId(), clientIp);
		return ResponseEntity.ok()
				.header(HttpHeaders.SET_COOKIE, cookie.toString())
				.header(HttpHeaders.AUTHORIZATION, token)
				.body(user);
	}

	private Map<String, Object> accountCard(String role, String username, String label, String highlight) {
		Map<String, Object> item = new LinkedHashMap<>();
		item.put("role", role);
		item.put("username", username);
		item.put("label", label);
		item.put("highlight", highlight);
		return item;
	}

	private Instant resolveLastResetAt() {
		try {
			Path path = Path.of(lastResetFile);
			if (Files.isRegularFile(path)) {
				String raw = Files.readString(path, StandardCharsets.UTF_8).trim();
				if (StringUtils.hasText(raw)) {
					try {
						return Instant.parse(raw);
					}
					catch (Exception ignored) {
						// 文件内容非 ISO 时间戳时回退文件最后修改时间
					}
				}
				return Files.getLastModifiedTime(path).toInstant();
			}
		}
		catch (Exception ignored) {
			// 忽略文件读取异常，回退应用启动时间
		}
		return startedAt;
	}

	private ZonedDateTime resolveNextResetAt() {
		int hour = Math.max(0, Math.min(23, resetHour));
		ZonedDateTime now = ZonedDateTime.now(RESET_ZONE);
		ZonedDateTime next = now.withHour(hour).withMinute(0).withSecond(0).withNano(0);
		if (!next.isAfter(now)) {
			next = next.plusDays(1);
		}
		return next;
	}

	private void checkSwitchRateLimit(String ip) {
		String key = StringUtils.hasText(ip) ? ip : "unknown";
		long now = System.currentTimeMillis();
		Deque<Long> timestamps = switchBuckets.computeIfAbsent(key, k -> new ArrayDeque<>());
		synchronized (timestamps) {
			while (!timestamps.isEmpty() && now - timestamps.peekFirst() > RATE_WINDOW_MS) {
				timestamps.pollFirst();
			}
			if (timestamps.size() >= SWITCH_RATE_LIMIT_PER_MIN) {
				throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "切换身份过于频繁，请稍后再试");
			}
			timestamps.addLast(now);
		}
	}

	@Data
	public static class SwitchRoleRequest {

		private String role;

	}

}
