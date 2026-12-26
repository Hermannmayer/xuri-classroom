// OAuth 渠道配置校验、安全重定向与令牌编解码辅助工具。
package cn.surveyking.server.impl;

import cn.surveyking.server.domain.dto.OAuthSetting;
import jakarta.validation.ValidationException;
import org.apache.commons.lang3.StringUtils;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Locale;
import java.util.Map;

final class OAuthFlowSupport {

	private OAuthFlowSupport() {
	}

	static void ensureChannelEnabled(OAuthSetting setting, String channel) {
		if (setting == null || !StringUtils.isNotBlank(setting.getPublicBaseUrl())) {
			throw new ValidationException("第三方登录未配置");
		}
		switch (channel) {
			case "wechat-web":
			case "wechat-official": {
				OAuthSetting.WechatClient client = "wechat-web".equals(channel) ? setting.getWechatWeb()
						: setting.getWechatOfficial();
				if (client == null || !Boolean.TRUE.equals(client.getEnabled())
						|| !StringUtils.isNotBlank(client.getAppId())
						|| !StringUtils.isNotBlank(client.getAppSecret())) {
					throw new ValidationException("微信登录未配置");
				}
				return;
			}
			case "wecom": {
				OAuthSetting.WecomClient client = setting.getWecom();
				if (client == null || !Boolean.TRUE.equals(client.getEnabled())
						|| !StringUtils.isNotBlank(client.getCorpId())
						|| !StringUtils.isNotBlank(client.getAgentId())
						|| !StringUtils.isNotBlank(client.getSecret())) {
					throw new ValidationException("企业微信登录未配置");
				}
				return;
			}
			case "dingtalk":
				ensureAppEnabled(setting.getDingtalk(), "钉钉登录未配置");
				return;
			case "qq":
				ensureAppEnabled(setting.getQq(), "QQ 登录未配置");
				return;
			case "feishu":
				ensureAppEnabled(setting.getFeishu(), "飞书登录未配置");
				return;
			default:
				throw new ValidationException("不支持的第三方登录方式");
		}
	}

	static void ensureAppEnabled(OAuthSetting.AppClient client, String message) {
		if (client == null || !Boolean.TRUE.equals(client.getEnabled()) || !StringUtils.isNotBlank(client.getAppId())
				|| !StringUtils.isNotBlank(client.getAppSecret())) {
			throw new ValidationException(message);
		}
	}

	static String loginErrorRedirect(String error, String redirect) {
		return UriComponentsBuilder.fromPath("/user/login").queryParam("oauthError", error)
				.queryParam("redirect", safeRedirect(redirect, "/")).build().encode().toUriString();
	}

	static String safeRedirect(String redirect, String fallback) {
		if (!StringUtils.isNotBlank(redirect) || !redirect.startsWith("/") || redirect.startsWith("//")
				|| redirect.indexOf('\\') >= 0 || redirect.indexOf('\r') >= 0 || redirect.indexOf('\n') >= 0) {
			return fallback;
		}
		try {
			URI uri = URI.create(redirect);
			return uri.isAbsolute() || uri.getHost() != null ? fallback : redirect;
		}
		catch (IllegalArgumentException ex) {
			return fallback;
		}
	}

	static String randomToken(SecureRandom secureRandom) {
		byte[] bytes = new byte[32];
		secureRandom.nextBytes(bytes);
		return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
	}

	static String sha256(String value) {
		try {
			return Base64.getUrlEncoder().withoutPadding().encodeToString(
					MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.US_ASCII)));
		}
		catch (NoSuchAlgorithmException ex) {
			throw new IllegalStateException("SHA-256 is unavailable", ex);
		}
	}

	static boolean constantTimeEquals(String expected, String actual) {
		if (expected == null || actual == null) {
			return false;
		}
		return MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8),
				actual.getBytes(StandardCharsets.UTF_8));
	}

	static String stringValue(Map<String, Object> values, String key) {
		Object value = values == null ? null : values.get(key);
		return value == null ? null : String.valueOf(value);
	}

	static String wechatProviderError(String providerCode) {
		if (!StringUtils.isNotBlank(providerCode) || !providerCode.matches("\\d+")) {
			return "provider_error";
		}
		return "wechat_error_" + providerCode;
	}

	static String extractWechatAppId(String account) {
		if (account == null || !account.startsWith("openid:")) {
			return null;
		}
		int separator = account.indexOf(':', "openid:".length());
		return separator > 0 ? account.substring("openid:".length(), separator) : null;
	}

	static boolean isWechat(String userAgent) {
		return StringUtils.defaultString(userAgent).toLowerCase(Locale.ROOT).contains("micromessenger");
	}

	static String urlEncode(String value) {
		try {
			return URLEncoder.encode(StringUtils.defaultString(value), "UTF-8");
		}
		catch (Exception ex) {
			throw new IllegalStateException("UTF-8 is unavailable", ex);
		}
	}

}
