// OAuth 第三方平台（企业微信/钉钉/QQ/飞书）令牌与身份信息交换辅助类。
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
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

final class OAuthExchangeHelper {

	private static final Logger LOGGER = LoggerFactory.getLogger(OAuthExchangeHelper.class);

	private static final TypeReference<Map<String, Object>> JSON_MAP_TYPE = new TypeReference<Map<String, Object>>() {
	};

	private static final String WECOM_TOKEN_URL = "https://qyapi.weixin.qq.com/cgi-bin/gettoken";
	private static final String WECOM_USERINFO_URL = "https://qyapi.weixin.qq.com/cgi-bin/user/getuserinfo";
	private static final String WECOM_USER_DETAIL_URL = "https://qyapi.weixin.qq.com/cgi-bin/user/get";
	private static final String DINGTALK_TOKEN_URL = "https://api.dingtalk.com/v1.0/oauth2/userAccessToken";
	private static final String DINGTALK_USERINFO_URL = "https://api.dingtalk.com/v1.0/contact/users/me";
	private static final String QQ_TOKEN_URL = "https://graph.qq.com/oauth2.0/token";
	private static final String QQ_OPENID_URL = "https://graph.qq.com/oauth2.0/me";
	private static final String QQ_USERINFO_URL = "https://graph.qq.com/user/get_user_info";
	private static final String FEISHU_APP_TOKEN_URL = "https://open.feishu.cn/open-apis/auth/v3/app_access_token/internal";
	private static final String FEISHU_USER_TOKEN_URL = "https://open.feishu.cn/open-apis/authen/v1/access_token";
	private static final String FEISHU_USERINFO_URL = "https://open.feishu.cn/open-apis/authen/v1/user_info";

	private final RestTemplate restTemplate;

	private final ObjectMapper objectMapper;

	OAuthExchangeHelper(RestTemplate restTemplate, ObjectMapper objectMapper) {
		this.restTemplate = restTemplate;
		this.objectMapper = objectMapper;
	}

	record ExchangedIdentity(String authType, String account, String fallbackAccount, String openId, String nickname,
			String avatarUrl, String email) {
	}

	static final class ExchangeException extends RuntimeException {
		final String error;

		ExchangeException(String error) {
			this.error = error;
		}
	}

	ExchangedIdentity exchangeWecom(OAuthSetting setting, String code) {
		OAuthSetting.WecomClient client = setting.getWecom();
		URI tokenUri = UriComponentsBuilder.fromUriString(WECOM_TOKEN_URL)
				.queryParam("corpid", client.getCorpId())
				.queryParam("corpsecret", client.getSecret())
				.build().encode().toUri();
		Map<String, Object> token = requestJson(tokenUri, HttpMethod.GET, null, null, "wecom");
		String errcode = OAuthFlowSupport.stringValue(token, "errcode");
		if (errcode != null && !"0".equals(errcode)) throw new ExchangeException("provider_error");
		String accessToken = OAuthFlowSupport.stringValue(token, "access_token");
		if (!StringUtils.isNotBlank(accessToken)) throw new ExchangeException("provider_error");
		URI userUri = UriComponentsBuilder.fromUriString(WECOM_USERINFO_URL)
				.queryParam("access_token", accessToken)
				.queryParam("code", code)
				.build().encode().toUri();
		Map<String, Object> userInfo = requestJson(userUri, HttpMethod.GET, null, null, "wecom");
		String userErrcode = OAuthFlowSupport.stringValue(userInfo, "errcode");
		if (userErrcode != null && !"0".equals(userErrcode)) throw new ExchangeException("provider_error");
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
		if (!StringUtils.isNotBlank(accessToken)) throw new ExchangeException("provider_error");
		HttpHeaders infoHeaders = new HttpHeaders();
		infoHeaders.set("x-acs-dingtalk-access-token", accessToken);
		Map<String, Object> info = requestJson(URI.create(DINGTALK_USERINFO_URL), HttpMethod.GET, null, infoHeaders, "dingtalk");
		String unionId = OAuthFlowSupport.stringValue(info, "unionId");
		String openId = OAuthFlowSupport.stringValue(info, "openId");
		if (!StringUtils.isNotBlank(unionId) && !StringUtils.isNotBlank(openId)) {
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
		Map<String, Object> token = requestQqJson(tokenUri, "qq");
		String accessToken = OAuthFlowSupport.stringValue(token, "access_token");
		if (!StringUtils.isNotBlank(accessToken)) throw new ExchangeException("provider_error");
		URI openIdUri = UriComponentsBuilder.fromUriString(QQ_OPENID_URL)
				.queryParam("access_token", accessToken)
				.queryParam("unionid", "1")
				.queryParam("fmt", "json")
				.build().encode().toUri();
		Map<String, Object> openIdResp = requestQqJson(openIdUri, "qq");
		String openId = OAuthFlowSupport.stringValue(openIdResp, "openid");
		String unionId = OAuthFlowSupport.stringValue(openIdResp, "unionid");
		if (!StringUtils.isNotBlank(unionId) && !StringUtils.isNotBlank(openId)) {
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
		Map<String, Object> appReq = new LinkedHashMap<>();
		appReq.put("app_id", client.getAppId());
		appReq.put("app_secret", client.getAppSecret());
		HttpHeaders jsonHeaders = new HttpHeaders();
		jsonHeaders.setContentType(MediaType.APPLICATION_JSON);
		Map<String, Object> appResp = requestJson(URI.create(FEISHU_APP_TOKEN_URL), HttpMethod.POST, appReq, jsonHeaders, "feishu");
		String appAccessToken = OAuthFlowSupport.stringValue(appResp, "app_access_token");
		if (!StringUtils.isNotBlank(appAccessToken)) throw new ExchangeException("provider_error");
		Map<String, Object> tokenReq = new LinkedHashMap<>();
		tokenReq.put("grant_type", "authorization_code");
		tokenReq.put("code", code);
		HttpHeaders bearerHeaders = new HttpHeaders();
		bearerHeaders.setContentType(MediaType.APPLICATION_JSON);
		bearerHeaders.setBearerAuth(appAccessToken);
		Map<String, Object> tokenResp = requestJson(URI.create(FEISHU_USER_TOKEN_URL), HttpMethod.POST, tokenReq, bearerHeaders, "feishu");
		Map<String, Object> tokenData = mapValue(tokenResp, "data");
		String userAccessToken = OAuthFlowSupport.stringValue(tokenData, "access_token");
		if (!StringUtils.isNotBlank(userAccessToken)) throw new ExchangeException("provider_error");
		HttpHeaders userHeaders = new HttpHeaders();
		userHeaders.setBearerAuth(userAccessToken);
		Map<String, Object> infoResp = requestJson(URI.create(FEISHU_USERINFO_URL), HttpMethod.GET, null, userHeaders, "feishu");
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

	private Map<String, Object> requestJson(URI uri, HttpMethod method, Object body, HttpHeaders headers, String tag) {
		try {
			HttpEntity<?> entity = body != null || headers != null ? new HttpEntity<>(body, headers) : HttpEntity.EMPTY;
			String resp = restTemplate.exchange(uri, method, entity, String.class).getBody();
			if (!StringUtils.isNotBlank(resp)) throw new ExchangeException("provider_error");
			return objectMapper.readValue(resp, JSON_MAP_TYPE);
		}
		catch (RestClientException | JacksonException ex) {
			LOGGER.warn("OAuth request failed, provider={}, exception={}", tag, ex.getClass().getSimpleName());
			throw new ExchangeException("provider_error");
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
