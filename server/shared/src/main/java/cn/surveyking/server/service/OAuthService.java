package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.OAuthBindingView;
import cn.surveyking.server.domain.dto.OAuthCallbackResult;
import cn.surveyking.server.domain.dto.OAuthRegistrationView;
import cn.surveyking.server.domain.dto.OAuthSettingRequest;
import cn.surveyking.server.domain.dto.OAuthStartResponse;
import cn.surveyking.server.domain.dto.RegisterRequest;

import java.util.Collections;
import java.util.List;

public interface OAuthService {

	OAuthStartResponse startLogin(String provider, String redirect, String userAgent);

	OAuthStartResponse startBind(String provider, String redirect, String userAgent, String userId);

	OAuthStartResponse startSurveyWechat(String projectId, String redirect, String userAgent);

	OAuthCallbackResult handleCallback(String channel, String code, String state, String providerError,
			String flowCookie, String currentUserId);

	OAuthRegistrationView getRegistration(String ticket);

	OAuthCallbackResult completeRegistration(String ticket, RegisterRequest request);

	List<OAuthBindingView> getBindings(String userId);

	void unbind(String bindingId, String userId);

	/** 对支持服务端直连验权的渠道（企业微信/飞书）执行真实凭证探活，返回异常描述列表。 */
	default List<String> probeCredentials(OAuthSettingRequest request) {
		return Collections.emptyList();
	}

}
