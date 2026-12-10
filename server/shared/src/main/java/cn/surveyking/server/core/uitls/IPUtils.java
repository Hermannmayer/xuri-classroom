package cn.surveyking.server.core.uitls;

import jakarta.servlet.http.HttpServletRequest;

import java.net.InetAddress;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Pattern;

public final class IPUtils {

	private static final Pattern IPV4 = Pattern
		.compile("^((25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)$");

	private static final Pattern IPV6 = Pattern.compile("^[0-9a-fA-F:]{2,45}$");

	private static final String DEFAULT_TRUSTED_PROXIES = "127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16";

	private static volatile List<CidrRule> trustedProxyRules = parseTrustedProxies(DEFAULT_TRUSTED_PROXIES);

	private IPUtils() {
	}

	/** 配置受信任代理列表（支持逗号分隔的精确 IP 或 IPv4/IPv6 CIDR）。 */
	public static void configureTrustedProxies(String trustedProxies) {
		trustedProxyRules = parseTrustedProxies(trustedProxies);
	}

	/** 判断给定地址是否属于受信任代理。 */
	public static boolean isTrustedProxy(String ip) {
		if (!isValid(ip)) {
			return false;
		}
		InetAddress address = parseAddress(ip.trim());
		if (address == null) {
			return false;
		}
		for (CidrRule rule : trustedProxyRules) {
			if (rule.matches(address)) {
				return true;
			}
		}
		return false;
	}

	/** 提取客户端真实 IP，仅当直连来源为受信任代理时才解析转发头。 */
	public static String getClientIpAddress(HttpServletRequest request) {
		if (request == null) {
			return null;
		}
		String remoteAddr = request.getRemoteAddr();
		if (!isTrustedProxy(remoteAddr)) {
			return remoteAddr;
		}
		String fromForwarded = extractFromForwardedFor(request.getHeader("X-Forwarded-For"));
		if (fromForwarded != null) {
			return fromForwarded;
		}
		String realIp = request.getHeader("X-Real-IP");
		if (isValid(realIp)) {
			return realIp.trim();
		}
		return remoteAddr;
	}

	private static String extractFromForwardedFor(String forwardedFor) {
		if (forwardedFor == null || forwardedFor.isEmpty()) {
			return null;
		}
		String[] parts = forwardedFor.split(",");
		String leftmostValid = null;
		for (int i = parts.length - 1; i >= 0; i--) {
			if (!isValid(parts[i])) {
				continue;
			}
			String ip = parts[i].trim();
			leftmostValid = ip;
			if (!isTrustedProxy(ip)) {
				return ip;
			}
		}
		return leftmostValid;
	}

	private static boolean isValid(String raw) {
		if (raw == null) {
			return false;
		}
		String ip = raw.trim();
		if (ip.isEmpty() || ip.length() > 45 || "unknown".equalsIgnoreCase(ip)) {
			return false;
		}
		return IPV4.matcher(ip).matches() || IPV6.matcher(ip).matches();
	}

	private static List<CidrRule> parseTrustedProxies(String raw) {
		if (raw == null || raw.trim().isEmpty()) {
			return Collections.emptyList();
		}
		List<CidrRule> rules = new ArrayList<>();
		for (String token : raw.split(",")) {
			CidrRule rule = CidrRule.parse(token);
			if (rule != null) {
				rules.add(rule);
			}
		}
		return Collections.unmodifiableList(rules);
	}

	private static InetAddress parseAddress(String ip) {
		try {
			return InetAddress.ofLiteral(ip);
		}
		catch (IllegalArgumentException e) {
			return null;
		}
	}

	private record CidrRule(byte[] networkBytes, int prefixLength) {

		static CidrRule parse(String token) {
			if (token == null) {
				return null;
			}
			String trimmed = token.trim();
			if (trimmed.isEmpty()) {
				return null;
			}
			int slashIdx = trimmed.indexOf('/');
			String ipPart = slashIdx >= 0 ? trimmed.substring(0, slashIdx).trim() : trimmed;
			if (!isValid(ipPart)) {
				return null;
			}
			InetAddress address = parseAddress(ipPart);
			if (address == null) {
				return null;
			}
			byte[] bytes = address.getAddress();
			int maxPrefix = bytes.length * 8;
			int prefix = maxPrefix;
			if (slashIdx >= 0) {
				try {
					prefix = Integer.parseInt(trimmed.substring(slashIdx + 1).trim());
				}
				catch (NumberFormatException e) {
					return null;
				}
				if (prefix < 0 || prefix > maxPrefix) {
					return null;
				}
			}
			return new CidrRule(bytes, prefix);
		}

		boolean matches(InetAddress candidate) {
			byte[] candidateBytes = candidate.getAddress();
			if (candidateBytes.length != networkBytes.length) {
				return false;
			}
			int fullBytes = prefixLength / 8;
			for (int i = 0; i < fullBytes; i++) {
				if (candidateBytes[i] != networkBytes[i]) {
					return false;
				}
			}
			int remainingBits = prefixLength % 8;
			if (remainingBits == 0) {
				return true;
			}
			int mask = 0xFF << (8 - remainingBits);
			return (candidateBytes[fullBytes] & mask) == (networkBytes[fullBytes] & mask);
		}

	}

}
