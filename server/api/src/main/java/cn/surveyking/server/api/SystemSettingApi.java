package cn.surveyking.server.api;

import cn.surveyking.server.ai.core.AiGateway;
import cn.surveyking.server.core.uitls.OutboundUrlGuard;
import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.service.AiUsageService;
import cn.surveyking.server.service.OAuthService;
import cn.surveyking.server.service.SystemService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 系统基础设置、AI 模型与第三方 OAuth 配置接口。
 */
@RestController
@RequestMapping("${api.prefix}/system")
@RequiredArgsConstructor
public class SystemSettingApi {

	private final SystemService systemService;

	private final AiGateway aiGateway;

	private final SystemUpdateApi systemUpdateApi;

	private final OAuthService oauthService;

	/** 返回当前系统信息 */
	@GetMapping
	public SystemInfo getSystemInfo() {
		return systemService.getSystemInfo();
	}

	@GetMapping("/aiSetting")
	@PreAuthorize("hasRole('admin') or hasAuthority('system:setting:update')")
	public SystemInfo.AiSetting getSystemAiSetting() {
		SystemInfo.AiSetting storedSetting = systemService.getSystemAiSetting();
		if (storedSetting == null) {
			return null;
		}
		SystemInfo.AiSetting response = new SystemInfo.AiSetting();
		response.setEnabled(storedSetting.getEnabled());
		response.setProvider(storedSetting.getProvider());
		response.setDisplayName(storedSetting.getDisplayName());
		response.setBaseUrl(storedSetting.getBaseUrl());
		response.setModels(storedSetting.getModels());
		response.setModelMeta(storedSetting.getModelMeta());
		response.setDefaultModel(storedSetting.getDefaultModel());
		response.setSceneModels(storedSetting.getSceneModels());
		response.setPrompt(storedSetting.getPrompt());
		response.setDailyTokenLimit(storedSetting.getDailyTokenLimit() == null
				? Integer.valueOf(AiUsageService.DEFAULT_DAILY_TOKEN_LIMIT) : storedSetting.getDailyTokenLimit());
		response.setPerUserDailyLimit(storedSetting.getPerUserDailyLimit() == null
				? Integer.valueOf(AiUsageService.DEFAULT_PER_USER_TOKEN_LIMIT) : storedSetting.getPerUserDailyLimit());
		response.setMaxChatTurns(storedSetting.getMaxChatTurns() == null
				? Integer.valueOf(AiUsageService.DEFAULT_MAX_CHAT_TURNS) : storedSetting.getMaxChatTurns());
		response.setMaxTurnChars(storedSetting.getMaxTurnChars() == null
				? Integer.valueOf(AiUsageService.DEFAULT_MAX_TURN_CHARS) : storedSetting.getMaxTurnChars());
		response.setRateLimitPerMinute(storedSetting.getRateLimitPerMinute() == null
				? Integer.valueOf(AiUsageService.DEFAULT_RATE_LIMIT_PER_MINUTE) : storedSetting.getRateLimitPerMinute());
		if (!StringUtils.hasText(response.getBaseUrl()) && !StringUtils.hasText(storedSetting.getApiKey())
				&& StringUtils.hasText(storedSetting.getToken())) {
			response.setBaseUrl("https://api.siliconflow.cn/v1");
		}
		return response;
	}

	/** 拉取服务商支持的模型列表，供系统设置 → AI 的「从服务商获取」按钮使用 */
	@PostMapping("/aiModels")
	@PreAuthorize("hasRole('admin') or hasAuthority('system:setting:update')")
	public Map<String, Object> aiModels(@RequestBody(required = false) SystemInfo.AiSetting preview) {
		List<String> models = aiGateway.listModels(preview);
		Map<String, Object> result = new LinkedHashMap<>();
		SystemInfo.AiSetting stored = systemService.getSystemAiSetting();
		result.put("baseUrl", preview != null && StringUtils.hasText(preview.getBaseUrl()) ? preview.getBaseUrl().trim()
				: (stored == null ? null : stored.getBaseUrl()));
		result.put("models", models);
		result.put("count", Integer.valueOf(models.size()));
		return result;
	}

	@GetMapping("/oauthSetting")
	@PreAuthorize("hasRole('admin')")
	public OAuthSettingView getOAuthSetting() {
		return systemService.getOAuthSettingView();
	}

	@PostMapping("/oauthSetting")
	@PreAuthorize("hasRole('admin')")
	public void updateOAuthSetting(@RequestBody OAuthSettingRequest request) {
		systemService.updateOAuthSetting(request);
	}

	/** 校验 OAuth 回调地址格式与已启用渠道的必填凭证完整性 */
	@PostMapping("/oauthSetting/test")
	@PreAuthorize("hasRole('admin')")
	public Map<String, Object> testOAuthSetting(@RequestBody(required = false) OAuthSettingRequest request) {
		OAuthSettingView stored = systemService.getOAuthSettingView();
		String baseUrl = request != null && StringUtils.hasText(request.getPublicBaseUrl())
				? request.getPublicBaseUrl().trim()
				: (stored == null ? null : stored.getPublicBaseUrl());

		List<String> issues = new ArrayList<>();
		if (!StringUtils.hasText(baseUrl)) {
			issues.add("未配置系统外部访问地址（publicBaseUrl）");
		} else {
			try {
				OutboundUrlGuard.requirePublicHttpUrl(baseUrl);
			} catch (Exception e) {
				issues.add("外部访问地址格式或安全性校验未通过：" + e.getMessage());
			}
		}

		checkOAuthWechat("微信网页登录", request == null ? null : request.getWechatWeb(),
				stored == null ? null : stored.getWechatWeb(), issues);
		checkOAuthWechat("微信服务号登录", request == null ? null : request.getWechatOfficial(),
				stored == null ? null : stored.getWechatOfficial(), issues);
		checkOAuthApp("钉钉登录", request == null ? null : request.getDingtalk(),
				stored == null ? null : stored.getDingtalk(), issues);
		checkOAuthApp("QQ 登录", request == null ? null : request.getQq(),
				stored == null ? null : stored.getQq(), issues);
		checkOAuthApp("飞书登录", request == null ? null : request.getFeishu(),
				stored == null ? null : stored.getFeishu(), issues);

		OAuthSettingRequest.WecomClient wecomReq = request == null ? null : request.getWecom();
		OAuthSettingView.WecomClient wecomStored = stored == null ? null : stored.getWecom();
		boolean wecomEnabled = wecomReq != null && wecomReq.getEnabled() != null ? wecomReq.getEnabled()
				: (wecomStored != null && Boolean.TRUE.equals(wecomStored.getEnabled()));
		if (wecomEnabled) {
			String corpId = wecomReq != null && StringUtils.hasText(wecomReq.getCorpId()) ? wecomReq.getCorpId()
					: (wecomStored == null ? null : wecomStored.getCorpId());
			String agentId = wecomReq != null && StringUtils.hasText(wecomReq.getAgentId()) ? wecomReq.getAgentId()
					: (wecomStored == null ? null : wecomStored.getAgentId());
			boolean hasSecret = (wecomReq != null && StringUtils.hasText(wecomReq.getSecret()))
					|| (wecomStored != null && Boolean.TRUE.equals(wecomStored.getSecretConfigured())
							&& (wecomReq == null || !Boolean.TRUE.equals(wecomReq.getClearSecret())));
			if (!StringUtils.hasText(corpId) || !StringUtils.hasText(agentId) || !hasSecret) {
				issues.add("企业微信已启用，但缺少 CorpId、AgentId 或 Secret");
			}
		}

		if (issues.isEmpty()) {
			issues.addAll(oauthService.probeCredentials(request));
		}

		Map<String, Object> result = new LinkedHashMap<>();
		result.put("ok", issues.isEmpty());
		result.put("issues", issues);
		result.put("message", issues.isEmpty() ? "回调地址与已启用渠道凭证校验通过（企微/飞书已通过实时探活）" : String.join("；", issues));
		return result;
	}

	private void checkOAuthWechat(String label, OAuthSettingRequest.WechatClient req,
			OAuthSettingView.WechatClient stored, List<String> issues) {
		checkOAuthChannel(label, req == null ? null : req.getEnabled(), req == null ? null : req.getAppId(),
				req == null ? null : req.getAppSecret(), req == null ? null : req.getClearSecret(),
				stored == null ? null : stored.getEnabled(), stored == null ? null : stored.getAppId(),
				stored == null ? null : stored.getSecretConfigured(), issues);
	}

	private void checkOAuthApp(String label, OAuthSettingRequest.AppClient req, OAuthSettingView.AppClient stored,
			List<String> issues) {
		checkOAuthChannel(label, req == null ? null : req.getEnabled(), req == null ? null : req.getAppId(),
				req == null ? null : req.getAppSecret(), req == null ? null : req.getClearSecret(),
				stored == null ? null : stored.getEnabled(), stored == null ? null : stored.getAppId(),
				stored == null ? null : stored.getSecretConfigured(), issues);
	}

	private void checkOAuthChannel(String label, Boolean reqEnabled, String reqAppId, String reqSecret,
			Boolean reqClearSecret, Boolean storedEnabled, String storedAppId, Boolean storedSecretConfigured,
			List<String> issues) {
		boolean enabled = reqEnabled != null ? reqEnabled : Boolean.TRUE.equals(storedEnabled);
		if (!enabled) {
			return;
		}
		String appId = StringUtils.hasText(reqAppId) ? reqAppId : storedAppId;
		boolean hasSecret = StringUtils.hasText(reqSecret)
				|| (Boolean.TRUE.equals(storedSecretConfigured) && !Boolean.TRUE.equals(reqClearSecret));
		if (!StringUtils.hasText(appId) || !hasSecret) {
			issues.add(label + "已启用，但缺少 AppID 或 AppSecret");
		}
	}

	/** 更新系统信息 */
	@PostMapping("/update")
	@PreAuthorize("hasRole('admin') or hasAuthority('system:setting:update')")
	public void updateSystemInfo(@RequestBody SystemInfoRequest request) {
		systemService.updateSystemInfo(request);
		systemUpdateApi.invalidateCache();
	}
}
