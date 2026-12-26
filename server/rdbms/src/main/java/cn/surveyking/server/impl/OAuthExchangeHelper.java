// OAuth 第三方平台（企业微信/钉钉/QQ/飞书）令牌与身份信息交换辅助类（含企微/飞书 Token 缓存、业务码校验与真实凭证探活）。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.domain.dto.OAuthSetting;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

final class OAuthExchangeHelper {

	private static final Logger LOGGER = LoggerFactory.getLogger(OAuthExchangeHelper.class);

	private static final TypeReference<Map<String, Object>> JSON_MAP_TYPE = new TypeReference<Map<String, Object>>() {
	};

	private static final String WECOM_TOKEN_URL = "https://qyapi.weixin.qq.com/cgi-bin/gettoken";
	private static final String WECOM_USERINFO_URL = "https://qyapi.weixin.qq.com/cgi-bin/auth/getuserinfo";
	private static final String WECOM_USER_DETAIL_URL = "https://qyapi.weixin.qq.com/cgi-bin/user/get";
	private static final String DINGTALK_TOKEN_URL = "https://api.dingtalk.com/v1.0/oauth2/userAccessToken";
	private static final String DINGTALK_USERINFO_URL = "https://api.dingtalk.com/v1.0/contact/users/me";
	private static final String QQ_TOKEN_URL = "https://graph.qq.com/oauth2.0/token";
	private static final String QQ_OPENID_URL = "https://graph.qq.com/oauth2.0/me";
	private static final String QQ_USERINFO_URL = "https://graph.qq.com/user/get_user_info";
	private static final String FEISHU_APP_TOKEN_URL = "https://open.feishu.cn/open-apis/auth/v3/app_access_token/internal";
	private static final String FEISHU_USER_TOKEN_URL = "https://open.feishu.cn/open-apis/authen/v1/oidc/access_token";
	private static final String FEISHU_USERINFO_URL = "https://open.feishu.cn/open-apis/authen/v1/user_info";

	private static final long TOKEN_SAFETY_MARGIN_MS = 300_000L;
	private static final long DEFAULT_TOKEN_TTL_SEC = 7200L;

	private final RestTemplate restTemplate;

	private final ObjectMapper objectMapper;

	private final Map<String, CachedToken> appTokenCache = new ConcurrentHashMap<>();

	OAuthExchangeHelper(RestTemplate restTemplate, ObjectMapper objectMapper) {
		this.restTemplate = restTemplate;
		this.objectMapper = objectMapper;
	}

	private record CachedToken(String token, long expiresAtMs) {
		boolean isValid(long nowMs) {
			return StringUtils.isNotBlank(token) && nowMs < expiresAtMs;
		}
	}

	record ExchangedIdentity(String authType, String account, String fallbackAccount, String openId, String nickname,
			String avatarUrl, String email) {
	}

	static final class ExchangeException extends RuntimeException {
		final String error;

		ExchangeException(String error) {
			this.error = error;
		}

		ExchangeException(String error, String detail) {
			super(detail);
			this.error = error;
		}
	}

	/** 探测企业微信 CorpID + Secret 是否有效，有效返回 null，否则返回可读错误原因。 */
	String probeWecomCredentials(String corpId, String secret) {
		try {
			fetchWecomAccessToken(corpId, secret, false);
			return null;
		}
		catch (ExchangeException ex) {
			return ex.getMessage() != null ? ex.getMessage() : "企业微信凭证校验失败";
		}
	}

	/** 探测飞书 App ID + App Secret 是否有效，有效返回 null，否则返回可读错误原因。 */
	String probeFeishuCredentials(String appId, String appSecret) {
		try {
			fetchFeishuAppAccessToken(appId, appSecret, false);
			return null;
		}
		catch (ExchangeException ex) {
			return ex.getMessage() != null ? ex.getMessage() : "飞书凭证校验失败";
		}
	}

	ExchangedIdentity exchangeWecom(OAuthSetting setting, String code) {
		OAuthSetting.WecomClient client = setting.getWecom();
		String accessToken = fetchWecomAccessToken(client.getCorpId(), client.getSecret(), true);
		URI userUri = UriComponentsBuilder.fromUriString(WECOM_USERINFO_URL)
				.queryParam("access_token", accessToken)
				.queryParam("code", code)
				.build().encode().toUri();
		Map<String, Object> userInfo = requestJson(userUri, HttpMethod.GET, null, null, "wecom");
		String userErrcode = OAuthFlowSupport.stringValue(userInfo, "errcode");
		if (userErrcode != null && !"0".equals(userErrcode)) {
			if ("40014".equals(userErrcode) || "42001".equals(userErrcode)) {
				evictToken("wecom", client.getCorpId(), client.getSecret());
				accessToken = fetchWecomAccessToken(client.getCorpId(), client.getSecret(), false);
				URI retryUri = UriComponentsBuilder.fromUriString(WECOM_USERINFO_URL)
						.queryParam("access_token", accessToken)
						.queryParam("code", code)
						.build().encode().toUri();
				userInfo = requestJson(retryUri, HttpMethod.GET, null, null, "wecom");
				userErrcode = OAuthFlowSupport.stringValue(userInfo, "errcode");
			}
		}
		if (userErrcode != null && !"0".equals(userErrcode)) {
			LOGGER.warn("WeCom auth/getuserinfo rejected, errcode={}, errmsg={}",
					userErrcode, OAuthFlowSupport.stringValue(userInfo, "errmsg"));
			throw new ExchangeException("provider_error");
		}
		String userId = OAuthFlowSupport.stringValue(userInfo, "userid");
		if (!StringUtils.isNotBlank(userId)) userId = OAuthFlowSupport.stringValue(userInfo, "UserId");
		String openId = OAuthFlowSupport.stringValue(userInfo, "openid");
		if (!StringUtils.isNotBlank(openId)) openId = OAuthFlowSupport.stringValue(userInfo, "OpenId");
		if (!StringUtils.isNotBlank(userId) && !StringUtils.isNotBlank(openId)) {
			throw new ExchangeException("invalid_identity");
		}
		String nickname = null;
		String avatar = null;
		String email = null;
		if (StringUtils.isNotBlank(userId)) {
			try {
				URI detailUri = UriComponentsBuilder.fromUriString(WECOM_USER_DETAIL_URL)
						.queryParam("access_token", accessToken)
						.queryParam("userid", userId)
						.build().encode().toUri();
				Map<String, Object> detail = requestJson(detailUri, HttpMethod.GET, null, null, "wecom-detail");
				if ("0".equals(OAuthFlowSupport.stringValue(detail, "errcode"))) {
					nickname = OAuthFlowSupport.stringValue(detail, "name");
					avatar = OAuthFlowSupport.stringValue(detail, "avatar");
					email = OAuthFlowSupport.stringValue(detail, "email");
				}
			}
			catch (ExchangeException ignored) {
			}
		}
		String accountKey = client.getCorpId() + ":" + (StringUtils.isNotBlank(userId) ? "u:" + userId : "o:" + openId);
		return new ExchangedIdentity(AppConsts.AUTH_TYPE.WECOM.name(), accountKey, null, openId, nickname, avatar, email);
	}

	private String fetchWecomAccessToken(String corpId, String secret, boolean useCache) {
		String cacheKey = tokenCacheKey("wecom", corpId, secret);
		long nowMs = System.currentTimeMillis();
		if (useCache) {
			CachedToken cached = appTokenCache.get(cacheKey);
			if (cached != null && cached.isValid(nowMs)) {
				return cached.token();
			}
		}
		URI tokenUri = UriComponentsBuilder.fromUriString(WECOM_TOKEN_URL)
				.queryParam("corpid", corpId)
				.queryParam("corpsecret", secret)
				.build().encode().toUri();
		Map<String, Object> token = requestJson(tokenUri, HttpMethod.GET, null, null, "wecom-token");
		String errcode = OAuthFlowSupport.stringValue(token, "errcode");
		String errmsg = OAuthFlowSupport.stringValue(token, "errmsg");
		if (errcode != null && !"0".equals(errcode)) {
			LOGGER.warn("WeCom gettoken rejected, errcode={}, errmsg={}", errcode, errmsg);
			throw detailedExchangeError("provider_error", "企业微信返回错误(" + errcode + ")：" + StringUtils.defaultString(errmsg));
		}
		String accessToken = OAuthFlowSupport.stringValue(token, "access_token");
		if (!StringUtils.isNotBlank(accessToken)) {
			LOGGER.warn("WeCom gettoken returned empty access_token");
			throw detailedExchangeError("provider_error", "企业微信未返回有效 access_token");
		}
		long ttlSec = parsePositiveLong(token.get("expires_in"), DEFAULT_TOKEN_TTL_SEC);
		long expiresAtMs = nowMs + Math.max(60_000L, ttlSec * 1000L - TOKEN_SAFETY_MARGIN_MS);
		appTokenCache.put(cacheKey, new CachedToken(accessToken, expiresAtMs));
		return accessToken;
	}

	ExchangedIdentity exchangeDingtalk(OAuthSetting setting, String code) {
		OAuthSetting.AppClient client = setting.getDingtalk();
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("clientId", client.getAppId());
		body.put("clientSecret", client.getAppSecret());
		body.put("code", code);
		body.put("grantType", "authorization_code");
		HttpHeaders tokenHeaders = new HttpHeaders();
		tokenHeaders.setContentType(MediaType.APPLICATION_JSON);
		Map<String, Object> token = requestJson(URI.create(DINGTALK_TOKEN_URL), HttpMethod.POST, body, tokenHeaders, "dingtalk");
		String accessToken = OAuthFlowSupport.stringValue(token, "accessToken");
		if (!StringUtils.isNotBlank(accessToken)) {
			LOGGER.warn("DingTalk userAccessToken rejected, code={}, message={}",
					OAuthFlowSupport.stringValue(token, "code"), OAuthFlowSupport.stringValue(token, "message"));
			throw new ExchangeException("provider_error");
		}
		HttpHeaders infoHeaders = new HttpHeaders();
		infoHeaders.set("x-acs-dingtalk-access-token", accessToken);
		Map<String, Object> info = requestJson(URI.create(DINGTALK_USERINFO_URL), HttpMethod.GET, null, infoHeaders, "dingtalk");
		String unionId = OAuthFlowSupport.stringValue(info, "unionId");
		String openId = OAuthFlowSupport.stringValue(info, "openId");
		if (!StringUtils.isNotBlank(unionId) && !StringUtils.isNotBlank(openId)) {
			LOGGER.warn("DingTalk users/me returned no unionId/openId, code={}, message={}",
					OAuthFlowSupport.stringValue(info, "code"), OAuthFlowSupport.stringValue(info, "message"));
			throw new ExchangeException("invalid_identity");
		}
		String accountKey = StringUtils.isNotBlank(unionId) ? "unionid:" + unionId : "openid:" + client.getAppId() + ":" + openId;
		return new ExchangedIdentity(AppConsts.AUTH_TYPE.DINGTALK.name(), accountKey, null, openId,
				OAuthFlowSupport.stringValue(info, "nick"), OAuthFlowSupport.stringValue(info, "avatarUrl"),
				OAuthFlowSupport.stringValue(info, "email"));
	}

	ExchangedIdentity exchangeQq(OAuthSetting setting, String code, String callbackUrl) {
		OAuthSetting.AppClient client = setting.getQq();
		URI tokenUri = UriComponentsBuilder.fromUriString(QQ_TOKEN_URL)
				.queryParam("grant_type", "authorization_code")
				.queryParam("client_id", client.getAppId())
				.queryParam("client_secret", client.getAppSecret())
				.queryParam("code", code)
				.queryParam("redirect_uri", callbackUrl)
				.queryParam("fmt", "json")
				.build().encode().toUri();
		Map<String, Object> token = requestQqJson(tokenUri, "qq-token");
		String accessToken = OAuthFlowSupport.stringValue(token, "access_token");
		if (!StringUtils.isNotBlank(accessToken)) {
			LOGGER.warn("QQ oauth2.0/token rejected, error={}, description={}",
					OAuthFlowSupport.stringValue(token, "error"),
					OAuthFlowSupport.stringValue(token, "error_description"));
			throw new ExchangeException("provider_error");
		}
		URI openIdUri = UriComponentsBuilder.fromUriString(QQ_OPENID_URL)
				.queryParam("access_token", accessToken)
				.queryParam("unionid", "1")
				.queryParam("fmt", "json")
				.build().encode().toUri();
		Map<String, Object> openIdResp = requestQqJson(openIdUri, "qq-me");
		String openId = OAuthFlowSupport.stringValue(openIdResp, "openid");
		String unionId = OAuthFlowSupport.stringValue(openIdResp, "unionid");
		if (!StringUtils.isNotBlank(unionId) && !StringUtils.isNotBlank(openId)) {
			LOGGER.warn("QQ oauth2.0/me rejected, error={}, description={}",
					OAuthFlowSupport.stringValue(openIdResp, "error"),
					OAuthFlowSupport.stringValue(openIdResp, "error_description"));
			throw new ExchangeException("invalid_identity");
		}
		String nickname = null;
		String avatar = null;
		if (StringUtils.isNotBlank(openId)) {
			try {
				URI infoUri = UriComponentsBuilder.fromUriString(QQ_USERINFO_URL)
						.queryParam("access_token", accessToken)
						.queryParam("oauth_consumer_key", client.getAppId())
						.queryParam("openid", openId)
						.build().encode().toUri();
				Map<String, Object> info = requestQqJson(infoUri, "qq-info");
				if ("0".equals(OAuthFlowSupport.stringValue(info, "ret"))) {
					nickname = OAuthFlowSupport.stringValue(info, "nickname");
					avatar = StringUtils.defaultIfBlank(OAuthFlowSupport.stringValue(info, "figureurl_qq_2"),
							OAuthFlowSupport.stringValue(info, "figureurl_qq_1"));
				}
			}
			catch (ExchangeException ignored) {
			}
		}
		String accountKey = StringUtils.isNotBlank(unionId) ? "unionid:" + unionId : "openid:" + client.getAppId() + ":" + openId;
		return new ExchangedIdentity(AppConsts.AUTH_TYPE.QQ.name(), accountKey, null, openId, nickname, avatar, null);
	}

	ExchangedIdentity exchangeFeishu(OAuthSetting setting, String code) {
		OAuthSetting.AppClient client = setting.getFeishu();
		String appAccessToken = fetchFeishuAppAccessToken(client.getAppId(), client.getAppSecret(), true);
		Map<String, Object> tokenReq = new LinkedHashMap<>();
		tokenReq.put("grant_type", "authorization_code");
		tokenReq.put("code", code);
		HttpHeaders bearerHeaders = new HttpHeaders();
		bearerHeaders.setContentType(MediaType.APPLICATION_JSON);
		bearerHeaders.setBearerAuth(appAccessToken);
		Map<String, Object> tokenResp = requestJson(URI.create(FEISHU_USER_TOKEN_URL), HttpMethod.POST, tokenReq, bearerHeaders, "feishu-oidc");
		String tokenCode = OAuthFlowSupport.stringValue(tokenResp, "code");
		if (tokenCode != null && !"0".equals(tokenCode)) {
			if ("99991663".equals(tokenCode) || "99991664".equals(tokenCode)) {
				evictToken("feishu", client.getAppId(), client.getAppSecret());
				appAccessToken = fetchFeishuAppAccessToken(client.getAppId(), client.getAppSecret(), false);
				bearerHeaders.setBearerAuth(appAccessToken);
				tokenResp = requestJson(URI.create(FEISHU_USER_TOKEN_URL), HttpMethod.POST, tokenReq, bearerHeaders, "feishu-oidc");
				tokenCode = OAuthFlowSupport.stringValue(tokenResp, "code");
			}
		}
		if (tokenCode != null && !"0".equals(tokenCode)) {
			LOGGER.warn("Feishu oidc/access_token rejected, code={}, msg={}",
					tokenCode, OAuthFlowSupport.stringValue(tokenResp, "msg"));
			throw new ExchangeException("provider_error");
		}
		Map<String, Object> tokenData = mapValue(tokenResp, "data");
		String userAccessToken = OAuthFlowSupport.stringValue(tokenData, "access_token");
		if (!StringUtils.isNotBlank(userAccessToken)) {
			LOGGER.warn("Feishu oidc/access_token returned empty access_token");
			throw new ExchangeException("provider_error");
		}
		HttpHeaders userHeaders = new HttpHeaders();
		userHeaders.setBearerAuth(userAccessToken);
		Map<String, Object> infoResp = requestJson(URI.create(FEISHU_USERINFO_URL), HttpMethod.GET, null, userHeaders, "feishu-userinfo");
		String infoCode = OAuthFlowSupport.stringValue(infoResp, "code");
		if (infoCode != null && !"0".equals(infoCode)) {
			LOGGER.warn("Feishu authen/v1/user_info rejected, code={}, msg={}",
					infoCode, OAuthFlowSupport.stringValue(infoResp, "msg"));
			throw new ExchangeException("provider_error");
		}
		Map<String, Object> info = mapValue(infoResp, "data");
		String unionId = OAuthFlowSupport.stringValue(info, "union_id");
		String openId = OAuthFlowSupport.stringValue(info, "open_id");
		if (!StringUtils.isNotBlank(unionId) && !StringUtils.isNotBlank(openId)) {
			throw new ExchangeException("invalid_identity");
		}
		String accountKey = StringUtils.isNotBlank(unionId) ? "unionid:" + unionId : "openid:" + client.getAppId() + ":" + openId;
		return new ExchangedIdentity(AppConsts.AUTH_TYPE.FEISHU.name(), accountKey, null, openId,
				OAuthFlowSupport.stringValue(info, "name"), OAuthFlowSupport.stringValue(info, "avatar_url"),
				OAuthFlowSupport.stringValue(info, "email"));
	}

	private String fetchFeishuAppAccessToken(String appId, String appSecret, boolean useCache) {
		String cacheKey = tokenCacheKey("feishu", appId, appSecret);
		long nowMs = System.currentTimeMillis();
		if (useCache) {
			CachedToken cached = appTokenCache.get(cacheKey);
			if (cached != null && cached.isValid(nowMs)) {
				return cached.token();
			}
		}
		Map<String, Object> appReq = new LinkedHashMap<>();
		appReq.put("app_id", appId);
		appReq.put("app_secret", appSecret);
		HttpHeaders jsonHeaders = new HttpHeaders();
		jsonHeaders.setContentType(MediaType.APPLICATION_JSON);
		Map<String, Object> appResp = requestJson(URI.create(FEISHU_APP_TOKEN_URL), HttpMethod.POST, appReq, jsonHeaders, "feishu-app-token");
		String code = OAuthFlowSupport.stringValue(appResp, "code");
		String msg = OAuthFlowSupport.stringValue(appResp, "msg");
		if (code != null && !"0".equals(code)) {
			LOGGER.warn("Feishu app_access_token rejected, code={}, msg={}", code, msg);
			throw detailedExchangeError("provider_error", "飞书返回错误(" + code + ")：" + StringUtils.defaultString(msg));
		}
		String appAccessToken = OAuthFlowSupport.stringValue(appResp, "app_access_token");
		if (!StringUtils.isNotBlank(appAccessToken)) {
			LOGGER.warn("Feishu app_access_token returned empty token");
			throw detailedExchangeError("provider_error", "飞书未返回有效 app_access_token");
		}
		long ttlSec = parsePositiveLong(appResp.get("expire"), DEFAULT_TOKEN_TTL_SEC);
		long expiresAtMs = nowMs + Math.max(60_000L, ttlSec * 1000L - TOKEN_SAFETY_MARGIN_MS);
		appTokenCache.put(cacheKey, new CachedToken(appAccessToken, expiresAtMs));
		return appAccessToken;
	}

	private void evictToken(String provider, String id, String secret) {
		appTokenCache.remove(tokenCacheKey(provider, id, secret));
	}

	private static String tokenCacheKey(String provider, String id, String secret) {
		return provider + ":" + OAuthFlowSupport.sha256(StringUtils.defaultString(id) + ":" + StringUtils.defaultString(secret));
	}

	private static long parsePositiveLong(Object value, long fallback) {
		if (value instanceof Number n && n.longValue() > 0) {
			return n.longValue();
		}
		if (value instanceof String s) {
			try {
				long v = Long.parseLong(s.trim());
				if (v > 0) return v;
			}
			catch (NumberFormatException ignored) {
			}
		}
		return fallback;
	}

	private static ExchangeException detailedExchangeError(String errorCode, String detail) {
		return new ExchangeException(errorCode, detail);
	}

	private Map<String, Object> requestJson(URI uri, HttpMethod method, Object body, HttpHeaders headers, String tag) {
		try {
			HttpEntity<?> entity = body != null || headers != null ? new HttpEntity<>(body, headers) : HttpEntity.EMPTY;
			String resp = restTemplate.exchange(uri, method, entity, String.class).getBody();
			if (!StringUtils.isNotBlank(resp)) throw new ExchangeException("provider_error");
			return objectMapper.readValue(resp, JSON_MAP_TYPE);
		}
		catch (RestClientException | JacksonException ex) {
			LOGGER.warn("OAuth request failed, provider={}, exception={}", tag, ex.getClass().getSimpleName());
			throw detailedExchangeError("provider_error", "请求平台接口失败(" + ex.getClass().getSimpleName() + ")");
		}
	}

	private Map<String, Object> requestQqJson(URI uri, String tag) {
		try {
			String resp = restTemplate.exchange(uri, HttpMethod.GET, HttpEntity.EMPTY, String.class).getBody();
			if (!StringUtils.isNotBlank(resp)) throw new ExchangeException("provider_error");
			String trimmed = resp.trim();
			if (trimmed.startsWith("callback(") && trimmed.endsWith(");")) {
				trimmed = trimmed.substring("callback(".length(), trimmed.length() - 2).trim();
			}
			else if (trimmed.startsWith("callback(") && trimmed.endsWith(")")) {
				trimmed = trimmed.substring("callback(".length(), trimmed.length() - 1).trim();
			}
			if (trimmed.startsWith("{")) {
				return objectMapper.readValue(trimmed, JSON_MAP_TYPE);
			}
			if (trimmed.contains("=")) {
				Map<String, Object> form = new LinkedHashMap<>();
				for (String pair : trimmed.split("&")) {
					int eq = pair.indexOf('=');
					if (eq > 0) {
						String k = URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8);
						String v = URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8);
						form.put(k, v);
					}
				}
				if (!form.isEmpty()) {
					return form;
				}
			}
			return objectMapper.readValue(trimmed, JSON_MAP_TYPE);
		}
		catch (RestClientException | JacksonException ex) {
			LOGGER.warn("QQ OAuth request failed, tag={}, exception={}", tag, ex.getClass().getSimpleName());
			throw new ExchangeException("provider_error");
		}
	}

	@SuppressWarnings("unchecked")
	private static Map<String, Object> mapValue(Map<String, Object> values, String key) {
		Object value = values == null ? null : values.get(key);
		return value instanceof Map<?, ?> ? (Map<String, Object>) value : Collections.emptyMap();
	}

}
