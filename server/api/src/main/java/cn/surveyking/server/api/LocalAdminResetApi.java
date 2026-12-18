// 仅限本机回环访问的一次性令牌重置管理员密码接口。
package cn.surveyking.server.api;

import cn.surveyking.server.service.SetupService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ValidationException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 提供仅限 127.0.0.1 / ::1 的管理员密码一次性令牌重置能力。 */
@Slf4j
@RestController
@RequiredArgsConstructor
@RequestMapping("${api.prefix}/system")
public class LocalAdminResetApi {

	private static final Pattern TOKEN_PATTERN = Pattern.compile("\"token\"\\s*:\\s*\"([0-9a-fA-F]{64})\"");

	private static final Pattern EXPIRES_PATTERN = Pattern.compile("\"expiresAt\"\\s*:\\s*(\\d+)");

	private final SetupService setupService;

	@Value("${file-storage.local.root-path:./files}")
	private String storageRootPath;

	/** 校验本机回环来源与 run/reset-token.json 一次性令牌后重置 admin 密码。 */
	@PostMapping("/local-reset-admin")
	public Map<String, Object> localResetAdmin(@RequestBody Map<String, String> body, HttpServletRequest request) {
		String remoteAddr = request == null ? null : request.getRemoteAddr();
		if (!isLoopback(remoteAddr) || hasProxyForwardHeaders(request)) {
			throw new AccessDeniedException("仅允许本机回环地址直接调用");
		}
		String token = body == null ? null : body.get("token");
		String newPassword = body == null ? null : body.get("newPassword");
		if (!StringUtils.hasText(token) || !StringUtils.hasText(newPassword) || !isStrongPassword(newPassword)) {
			throw new ValidationException("请提供有效令牌及强密码（至少 8 位且包含大小写字母和数字）");
		}
		Path tokenFile = resolveTokenFile();
		if (!Files.isRegularFile(tokenFile)) {
			throw new AccessDeniedException("重置令牌不存在或已失效");
		}
		try {
			String content = Files.readString(tokenFile, StandardCharsets.UTF_8);
			Matcher tokenMatcher = TOKEN_PATTERN.matcher(content);
			Matcher expiresMatcher = EXPIRES_PATTERN.matcher(content);
			if (!tokenMatcher.find() || !expiresMatcher.find()) {
				throw new AccessDeniedException("重置令牌格式无效");
			}
			String expectedToken = tokenMatcher.group(1);
			long expiresAt = Long.parseLong(expiresMatcher.group(1));
			if (System.currentTimeMillis() > expiresAt) {
				Files.deleteIfExists(tokenFile);
				throw new AccessDeniedException("重置令牌已过期");
			}
			if (!MessageDigest.isEqual(expectedToken.getBytes(StandardCharsets.UTF_8),
					token.trim().getBytes(StandardCharsets.UTF_8))) {
				throw new AccessDeniedException("重置令牌不匹配");
			}
			setupService.resetAdminPassword(newPassword.trim());
			Files.deleteIfExists(tokenFile);
			log.info("管理员密码已通过本机一次性令牌重置");
			return Map.of("reset", true);
		}
		catch (AccessDeniedException | ValidationException e) {
			throw e;
		}
		catch (Exception e) {
			throw new AccessDeniedException("重置令牌校验失败");
		}
	}

	private Path resolveTokenFile() {
		Path base = Paths.get(storageRootPath == null ? "." : storageRootPath).toAbsolutePath().normalize();
		Path parent = base.getParent() != null ? base.getParent() : base;
		Path candidate = parent.resolve("run").resolve("reset-token.json");
		if (Files.isRegularFile(candidate)) {
			return candidate;
		}
		return Paths.get("run", "reset-token.json").toAbsolutePath().normalize();
	}

	private static boolean isLoopback(String addr) {
		return "127.0.0.1".equals(addr) || "::1".equals(addr) || "0:0:0:0:0:0:0:1".equals(addr);
	}

	private static boolean hasProxyForwardHeaders(HttpServletRequest request) {
		if (request == null) {
			return false;
		}
		return StringUtils.hasText(request.getHeader("X-Forwarded-For"))
				|| StringUtils.hasText(request.getHeader("X-Real-IP"))
				|| StringUtils.hasText(request.getHeader("Forwarded"));
	}

	private static boolean isStrongPassword(String password) {
		String p = password.trim();
		if (p.length() < 8 || "123456".equals(p)) {
			return false;
		}
		boolean upper = false;
		boolean lower = false;
		boolean digit = false;
		for (char c : p.toCharArray()) {
			if (Character.isUpperCase(c)) {
				upper = true;
			}
			else if (Character.isLowerCase(c)) {
				lower = true;
			}
			else if (Character.isDigit(c)) {
				digit = true;
			}
		}
		return upper && lower && digit;
	}

}
