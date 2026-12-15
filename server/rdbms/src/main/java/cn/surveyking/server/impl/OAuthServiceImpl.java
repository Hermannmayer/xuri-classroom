package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.CacheConsts;
import cn.surveyking.server.domain.dto.OAuthBindingView;
import cn.surveyking.server.domain.dto.OAuthCallbackResult;
import cn.surveyking.server.domain.dto.OAuthRegistrationView;
import cn.surveyking.server.domain.dto.OAuthSetting;
import cn.surveyking.server.domain.dto.OAuthStartResponse;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.RegisterRequest;
import cn.surveyking.server.domain.dto.SurveyWechatIdentity;
import cn.surveyking.server.domain.dto.SystemInfo;
import cn.surveyking.server.domain.model.Account;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.mapper.AccountMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.OAuthService;
import cn.surveyking.server.service.ProjectService;
import cn.surveyking.server.service.SystemService;
import cn.surveyking.server.service.UserService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.restclient.RestTemplateBuilder;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionAspectSupport;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import jakarta.validation.ValidationException;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;



















@Service
@Transactional(rollbackFor = Exception.class)
public class OAuthServiceImpl implements OAuthService {

	private static final Logger LOGGER = LoggerFactory.getLogger(OAuthServiceImpl.class);

	private static final TypeReference<Map<String, Object>> JSON_MAP_TYPE = new TypeReference<Map<String, Object>>() {
	};

	private static final String WECHAT_WEB_AUTHORIZATION_URL = "https://open.weixin.qq.com/connect/qrconnect";

	private static final String WECHAT_OFFICIAL_AUTHORIZATION_URL = "https://open.weixin.qq.com/connect/oauth2/authorize";

	private static final String WECHAT_TOKEN_URL = "https://api.weixin.qq.com/sns/oauth2/access_token";

	private static final String WECHAT_USERINFO_URL = "https://api.weixin.qq.com/sns/userinfo";

	private static final String WECOM_QR_URL = "https://login.work.weixin.qq.com/wwlogin/sso/login";

	private static final String WECOM_OAUTH_URL = "https://open.weixin.qq.com/connect/oauth2/authorize";

	private static final String WECOM_TOKEN_URL = "https://qyapi.weixin.qq.com/cgi-bin/gettoken";

	private static final String WECOM_USERINFO_URL = "https://qyapi.weixin.qq.com/cgi-bin/auth/getuserinfo";

	private static final String WECOM_USER_DETAIL_URL = "https://qyapi.weixin.qq.com/cgi-bin/user/get";

	private static final String DINGTALK_AUTHORIZATION_URL = "https://login.dingtalk.com/oauth2/auth";

	private static final String DINGTALK_TOKEN_URL = "https://api.dingtalk.com/v1.0/oauth2/userAccessToken";

	private static final String DINGTALK_USERINFO_URL = "https://api.dingtalk.com/v1.0/contact/users/me";

	private static final String QQ_AUTHORIZATION_URL = "https://graph.qq.com/oauth2.0/authorize";

	private static final String QQ_TOKEN_URL = "https://graph.qq.com/oauth2.0/token";

	private static final String QQ_OPENID_URL = "https://graph.qq.com/oauth2.0/me";

	private static final String QQ_USERINFO_URL = "https://graph.qq.com/user/get_user_info";

	private static final String FEISHU_AUTHORIZATION_URL = "https://accounts.feishu.cn/open-apis/authen/v1/authorize";

	private static final String FEISHU_APP_TOKEN_URL = "https://open.feishu.cn/open-apis/auth/v3/app_access_token/internal";

	private static final String FEISHU_USER_TOKEN_URL = "https://open.feishu.cn/open-apis/authen/v1/oidc/access_token";

	private static final String FEISHU_USERINFO_URL = "https://open.feishu.cn/open-apis/authen/v1/user_info";

	private static final String MODE_REDIRECT = "redirect";

	private static final String MODE_WECHAT_QR = "wechat_qr";

	private static final String REGISTRATION_TICKET_PREFIX = "register:";

	private final SystemService systemService;

	private final AccountMapper accountMapper;

	private final UserMapper userMapper;

	private final ProjectService projectService;

	private final UserService userService;

	private final UserDeptMembershipService userDeptMembershipService;

	private final CacheManager cacheManager;

	private final RestTemplate restTemplate;

	private final ObjectMapper objectMapper;

	private final SecureRandom secureRandom = new SecureRandom();

	public OAuthServiceImpl(SystemService systemService, AccountMapper accountMapper, UserMapper userMapper,
			ProjectService projectService, UserService userService,
			UserDeptMembershipService userDeptMembershipService, CacheManager cacheManager,
			RestTemplateBuilder restTemplateBuilder, ObjectMapper objectMapper) {
		this.systemService = systemService;
		this.accountMapper = accountMapper;
		this.userMapper = userMapper;
		this.projectService = projectService;
		this.userService = userService;
		this.userDeptMembershipService = userDeptMembershipService;
		this.cacheManager = cacheManager;
		this.objectMapper = objectMapper;

		SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
		requestFactory.setConnectTimeout(Duration.ofSeconds(5));
		requestFactory.setReadTimeout(Duration.ofSeconds(10));
		this.restTemplate = restTemplateBuilder.requestFactory(() -> requestFactory).build();
	}

	@Override
	public OAuthStartResponse startLogin(String provider, String redirect, String userAgent) {
		return start(provider, true, null, redirect, userAgent);
	}

	@Override
	public OAuthStartResponse startBind(String provider, String redirect, String userAgent, String userId) {
		if (!StringUtils.isNotBlank(userId)) {
			throw new ValidationException("请先登录后再绑定第三方账号");
		}
		return start(provider, false, userId, redirect, userAgent);
	}

	@Override
	public OAuthStartResponse startSurveyWechat(String projectId, String redirect, String userAgent) {
		if (!isWechat(userAgent)) {
			throw new ValidationException("请在微信中打开问卷");
		}
		ProjectView project = projectService.getProject(projectId);
		ProjectSetting.AnswerSetting answerSetting = project == null || project.getSetting() == null ? null
				: project.getSetting().getAnswerSetting();
		if (answerSetting == null || !Boolean.TRUE.equals(answerSetting.getWechatOnly())) {
			throw new ValidationException("当前问卷未开启微信填写限制");
		}

		OAuthSetting setting = systemService.getSystemOAuthSetting();
		ensureChannelEnabled(setting, "wechat-official");
		OAuthFlowTransaction transaction = new OAuthFlowTransaction();
		transaction.state = randomToken();
		transaction.flowCookie = randomToken();
		transaction.surveyWechat = true;
		transaction.projectId = projectId;
		transaction.collectWechatUserInfo = Boolean.TRUE.equals(answerSetting.getWechatUserInfo());
		transaction.channel = "wechat-official";
		transaction.redirect = safeRedirect(redirect, "/s/" + projectId);
		flowCache().put(transaction.state, transaction);

		OAuthStartResponse response = new OAuthStartResponse();
		response.setFlowCookie(transaction.flowCookie);
		response.setMode(MODE_REDIRECT);
		response.setAuthorizationUrl(buildWechatOfficialAuthorizationUrl(setting.getWechatOfficial(),
				callbackUrl(setting, transaction.channel), transaction.state,
				transaction.collectWechatUserInfo ? "snsapi_userinfo" : "snsapi_base"));
		return response;
	}

	private OAuthStartResponse start(String provider, boolean login, String userId, String redirect, String userAgent) {
		String channel = resolveChannel(provider, userAgent);

		OAuthSetting setting = systemService.getSystemOAuthSetting();
		ensureChannelEnabled(setting, channel);
		OAuthFlowTransaction transaction = new OAuthFlowTransaction();
		transaction.state = randomToken();
		transaction.flowCookie = randomToken();
		transaction.login = login;
		transaction.userId = userId;
		transaction.channel = channel;
		transaction.redirect = safeRedirect(redirect, login ? "/" : "/account/settings?tab=security");
		flowCache().put(transaction.state, transaction);

		String callback = callbackUrl(setting, channel);
		OAuthStartResponse response = new OAuthStartResponse();
		response.setFlowCookie(transaction.flowCookie);
		if ("wechat-official".equals(channel)) {
			response.setMode(MODE_REDIRECT);
			response.setAuthorizationUrl(buildWechatOfficialAuthorizationUrl(setting.getWechatOfficial(), callback,
					transaction.state, "snsapi_userinfo"));
		}
		else if ("wechat-web".equals(channel)) {
			response.setMode(MODE_WECHAT_QR);
			OAuthStartResponse.WechatQr qr = new OAuthStartResponse.WechatQr();
			qr.setAppId(setting.getWechatWeb().getAppId());
			qr.setScope("snsapi_login");
			qr.setRedirectUri(urlEncode(callback));
			qr.setState(transaction.state);
			response.setQr(qr);
		}
		else {
			response.setMode(MODE_REDIRECT);
			response.setAuthorizationUrl(buildProviderAuthorizationUrl(setting, channel, callback, transaction.state, userAgent));
		}
		return response;
	}

	private String resolveChannel(String provider, String userAgent) {
		String normalized = StringUtils.defaultString(provider).toLowerCase(Locale.ROOT);
		switch (normalized) {
			case "wechat":
				return isWechat(userAgent) ? "wechat-official" : "wechat-web";
			case "wecom":
			case "dingtalk":
			case "qq":
			case "feishu":
				return normalized;
			default:
				throw new ValidationException("不支持的第三方登录方式");
		}
	}

	@Override
	public OAuthCallbackResult handleCallback(String channel, String code, String state, String providerError,
			String flowCookie, String currentUserId) {
		OAuthFlowTransaction transaction = StringUtils.isNotBlank(state)
				? flowCache().get(state, OAuthFlowTransaction.class) : null;
		if (transaction == null) {
			return OAuthCallbackResult.failure(true, "invalid_state", loginErrorRedirect("invalid_state", "/"));
		}
		flowCache().evict(state);
		if (!channel.equals(transaction.channel) || !constantTimeEquals(transaction.state, state)
				|| !constantTimeEquals(transaction.flowCookie, flowCookie)) {
			return failure(transaction, "invalid_state");
		}
		if (!transaction.login && !transaction.surveyWechat && !StringUtils.equals(transaction.userId, currentUserId)) {
			return failure(transaction, "session_expired");
		}
		if (StringUtils.isNotBlank(providerError) || !StringUtils.isNotBlank(code)
				|| "authdeny".equalsIgnoreCase(code)) {
			return failure(transaction, "access_denied");
		}

		try {
			OAuthSetting setting = systemService.getSystemOAuthSetting();
			ensureChannelEnabled(setting, channel);
			OAuthIdentity identity = exchangeIdentity(setting, channel, code, transaction.collectWechatUserInfo);
			if (transaction.surveyWechat) {
				SurveyWechatIdentity surveyIdentity = new SurveyWechatIdentity(transaction.projectId, identity.openId,
						identity.nickname, identity.avatarUrl, transaction.collectWechatUserInfo);
				return OAuthCallbackResult.surveyWechatSuccess(surveyIdentity, transaction.redirect);
			}
			if (transaction.login) {
				Account account = resolveIdentityAccount(identity);
				if (account == null) {
					if (!isRegistrationEnabled()) {
						return failure(transaction, "not_bound");
					}
					String ticket = createRegistrationTicket(identity, transaction.redirect);
					return OAuthCallbackResult.pendingRegistration(registrationRedirect(ticket));
				}
				User user = userMapper.selectById(account.getUserId());
				if (user == null || user.getStatus() == null || user.getStatus() != AppConsts.USER_STATUS.VALID) {
					return failure(transaction, "user_disabled");
				}
				try {
					userDeptMembershipService.assertDeptValid(user.getId());
				}
				catch (org.springframework.security.access.AccessDeniedException ex) {
					return failure(transaction, "user_disabled");
				}
				if (identity.fallbackAccount != null) {
					bindIdentity(user.getId(), identity);
				}
				return OAuthCallbackResult.success(true, user.getId(), transaction.redirect);
			}

			User user = userMapper.selectById(transaction.userId);
			if (user == null || user.getStatus() == null || user.getStatus() != AppConsts.USER_STATUS.VALID) {
				return failure(transaction, "user_disabled");
			}
			bindIdentity(transaction.userId, identity);
			return OAuthCallbackResult.success(false, transaction.userId,
					"/account/settings?tab=security&oauthBind=success");
		}
		catch (OAuthFlowException ex) {
			TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
			return failure(transaction, ex.error);
		}
		catch (Exception ex) {
			TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
			LOGGER.warn("OAuth callback failed unexpectedly, channel={}, exception={}", channel,
					ex.getClass().getSimpleName());
			return failure(transaction, "provider_error");
		}
	}

	@Override
	@Transactional(readOnly = true)
	public OAuthRegistrationView getRegistration(String ticket) {
		OAuthRegistrationTransaction transaction = getRegistrationTransaction(ticket);
		ensureRegistrationEnabled();
		OAuthRegistrationView view = new OAuthRegistrationView();
		view.setName(oauthDisplayName(transaction.identity));
		view.setUsername(oauthUsername(transaction.identity));
		return view;
	}

	@Override
	public OAuthCallbackResult completeRegistration(String ticket, RegisterRequest request) {
		OAuthRegistrationTransaction transaction = getRegistrationTransaction(ticket);
		ensureRegistrationEnabled();
		if (resolveIdentityAccount(transaction.identity) != null) {
			throw new ValidationException("第三方账号已绑定，请重新登录");
		}

		userService.register(request);
		String authAccount = StringUtils.isNotBlank(request.getPhone()) ? request.getPhone().trim()
				: StringUtils.isNotBlank(request.getUsername()) ? request.getUsername().trim() : "";
		Account passwordAccount = accountMapper.selectOne(Wrappers.<Account>lambdaQuery()
				.eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name())
				.eq(Account::getAuthAccount, authAccount));
		if (passwordAccount == null || !StringUtils.isNotBlank(passwordAccount.getUserId())) {
			throw new ValidationException("注册失败，请重试");
		}
		bindIdentity(passwordAccount.getUserId(), transaction.identity);
		applyOAuthProfile(passwordAccount.getUserId(), transaction.identity);
		flowCache().evict(registrationCacheKey(ticket));
		User registeredUser = userMapper.selectById(passwordAccount.getUserId());
		boolean canLoginNow = registeredUser != null && Integer.valueOf(AppConsts.USER_STATUS.VALID).equals(registeredUser.getStatus());
		return OAuthCallbackResult.success(canLoginNow, passwordAccount.getUserId(), transaction.redirect);
	}

	@Override
	@Transactional(readOnly = true)
	public List<OAuthBindingView> getBindings(String userId) {
		if (!StringUtils.isNotBlank(userId)) {
			return Collections.emptyList();
		}
		List<Account> accounts = accountMapper
				.selectList(Wrappers.<Account>lambdaQuery().eq(Account::getUserId, userId).in(Account::getAuthType,
						Arrays.asList(AppConsts.AUTH_TYPE.WECHAT.name(), AppConsts.AUTH_TYPE.WECOM.name(),
								AppConsts.AUTH_TYPE.DINGTALK.name(), AppConsts.AUTH_TYPE.QQ.name(),
								AppConsts.AUTH_TYPE.FEISHU.name())));
		OAuthSetting setting = systemService.getSystemOAuthSetting();
		List<OAuthBindingView> bindings = new ArrayList<>();
		for (Account account : accounts) {
			OAuthBindingView view = new OAuthBindingView();
			view.setId(account.getId());
			if (AppConsts.AUTH_TYPE.WECHAT.name().equals(account.getAuthType())) {
				view.setProvider("wechat");
				if (account.getAuthAccount().startsWith("unionid:")) {
					view.setChannel("unionid");
					view.setCoversWeb(true);
					view.setCoversOfficial(true);
				}
				else {
					String appId = extractWechatAppId(account.getAuthAccount());
					boolean web = setting.getWechatWeb() != null
							&& StringUtils.equals(appId, setting.getWechatWeb().getAppId());
					boolean official = setting.getWechatOfficial() != null
							&& StringUtils.equals(appId, setting.getWechatOfficial().getAppId());
					view.setChannel(web ? "wechat-web" : official ? "wechat-official" : "wechat-unknown");
					view.setCoversWeb(web);
					view.setCoversOfficial(official);
				}
			}
			else {
				String lower = account.getAuthType().toLowerCase(Locale.ROOT);
				view.setProvider(lower);
				view.setChannel(lower);
			}
			bindings.add(view);
		}
		return bindings;
	}

	@Override
	public void unbind(String bindingId, String userId) {
		if (!StringUtils.isNotBlank(bindingId) || !StringUtils.isNotBlank(userId)
				|| accountMapper.physicallyDeleteExternal(bindingId, userId) == 0) {
			throw new ValidationException("绑定记录不存在或不属于当前用户");
		}
	}

	private void bindIdentity(String userId, OAuthIdentity identity) {
		Account existing = selectIdentityAccount(identity.authType, identity.account);
		Account fallback = identity.fallbackAccount == null ? null
				: selectIdentityAccount(identity.authType, identity.fallbackAccount);
		if (fallback != null && !StringUtils.equals(fallback.getUserId(), userId)) {
			throw new OAuthFlowException("identity_conflict");
		}
		if (existing != null) {
			if (!StringUtils.equals(existing.getUserId(), userId)) {
				throw new OAuthFlowException("identity_conflict");
			}
			if (identity.account.startsWith("unionid:")) {
				accountMapper
						.selectList(Wrappers.<Account>lambdaQuery().eq(Account::getUserId, userId)
								.eq(Account::getAuthType, AppConsts.AUTH_TYPE.WECHAT.name()))
						.stream().filter(account -> !StringUtils.equals(existing.getId(), account.getId()))
						.forEach(account -> accountMapper.physicallyDeleteExternal(account.getId(), userId));
			}
			return;
		}

		List<Account> ownAccounts = accountMapper.selectList(Wrappers.<Account>lambdaQuery()
				.eq(Account::getUserId, userId).eq(Account::getAuthType, identity.authType));
		if (!AppConsts.AUTH_TYPE.WECHAT.name().equals(identity.authType)) {
			if (!ownAccounts.isEmpty()) {
				throw new OAuthFlowException("already_bound");
			}
		}
		else if (identity.account.startsWith("unionid:")) {
			for (Account account : ownAccounts) {
				if (account.getAuthAccount().startsWith("unionid:")) {
					throw new OAuthFlowException("already_bound");
				}
			}
			for (Account account : ownAccounts) {
				accountMapper.physicallyDeleteExternal(account.getId(), userId);
			}
		}
		else {
			String targetAppId = extractWechatAppId(identity.account);
			for (Account account : ownAccounts) {
				if (account.getAuthAccount().startsWith("unionid:")
						|| StringUtils.equals(targetAppId, extractWechatAppId(account.getAuthAccount()))) {
					throw new OAuthFlowException("already_bound");
				}
			}
		}

		Account account = new Account();
		account.setUserId(userId);
		account.setUserType(AppConsts.USER_TYPE.SysUser.name());
		account.setAuthType(identity.authType);
		account.setAuthAccount(identity.account);
		account.setStatus(AppConsts.USER_STATUS.VALID);
		try {
			accountMapper.insert(account);
		}
		catch (DuplicateKeyException ex) {
			throw new OAuthFlowException("identity_conflict");
		}
	}

	private boolean isRegistrationEnabled() {
		SystemInfo.RegisterInfo registerInfo = systemService.getSystemInfo().getRegisterInfo();
		return registerInfo != null && Boolean.TRUE.equals(registerInfo.getRegisterEnabled());
	}

	private void applyOAuthProfile(String userId, OAuthIdentity identity) {
		User user = userMapper.selectById(userId);
		if (user == null) {
			throw new ValidationException("注册失败，请重试");
		}
		boolean changed = false;
		if (StringUtils.isBlank(user.getEmail()) && StringUtils.isNotBlank(identity.email)
				&& identity.email.length() <= 50) {
			user.setEmail(identity.email);
			changed = true;
		}
		if (StringUtils.isBlank(user.getAvatar()) && StringUtils.isNotBlank(identity.avatarUrl)
				&& identity.avatarUrl.length() <= 200) {
			user.setAvatar(identity.avatarUrl);
			changed = true;
		}
		if (changed) {
			userMapper.updateById(user);
		}
	}

	private void ensureRegistrationEnabled() {
		if (!isRegistrationEnabled()) {
			throw new ValidationException("系统未开放注册");
		}
	}

	private String createRegistrationTicket(OAuthIdentity identity, String redirect) {
		String ticket = randomToken();
		OAuthRegistrationTransaction transaction = new OAuthRegistrationTransaction();
		transaction.identity = identity;
		transaction.redirect = safeRedirect(redirect, "/");
		flowCache().put(registrationCacheKey(ticket), transaction);
		return ticket;
	}

	private OAuthRegistrationTransaction getRegistrationTransaction(String ticket) {
		OAuthRegistrationTransaction transaction = StringUtils.isNotBlank(ticket)
				? flowCache().get(registrationCacheKey(ticket), OAuthRegistrationTransaction.class) : null;
		if (transaction == null || transaction.identity == null) {
			throw new ValidationException("OAuth 注册信息已失效，请重新登录");
		}
		return transaction;
	}

	private String registrationCacheKey(String ticket) {
		return REGISTRATION_TICKET_PREFIX + StringUtils.defaultString(ticket);
	}

	private String registrationRedirect(String ticket) {
		return UriComponentsBuilder.fromPath("/user/register").queryParam("oauthTicket", ticket).build().encode()
				.toUriString();
	}

	private String oauthUsername(OAuthIdentity identity) {
		String preferred = StringUtils.trim(identity.email);
		if (StringUtils.isNotBlank(preferred) && preferred.length() <= 100 && isUsernameAvailable(preferred)) {
			return preferred;
		}

		String prefix = identity.authType.toLowerCase(Locale.ROOT) + "_";
		String fingerprint = sha256(identity.authType + ":" + identity.account).substring(0, 24);
		String candidate = prefix + fingerprint;
		if (isUsernameAvailable(candidate)) {
			return candidate;
		}
		for (int i = 0; i < 10; i++) {
			candidate = prefix + fingerprint + "_" + randomToken().substring(0, 8);
			if (isUsernameAvailable(candidate)) {
				return candidate;
			}
		}
		throw new OAuthFlowException("provider_error");
	}

	private boolean isUsernameAvailable(String username) {
		return accountMapper.selectCount(Wrappers.<Account>lambdaQuery()
				.eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name()).eq(Account::getAuthAccount, username)) == 0;
	}

	private String oauthDisplayName(OAuthIdentity identity) {
		String fallback;
		switch (identity.authType) {
			case "WECHAT":
				fallback = "微信用户";
				break;
			case "WECOM":
				fallback = "企业微信用户";
				break;
			case "DINGTALK":
				fallback = "钉钉用户";
				break;
			case "QQ":
				fallback = "QQ 用户";
				break;
			case "FEISHU":
				fallback = "飞书用户";
				break;
			default:
				fallback = "第三方用户";
				break;
		}
		String name = StringUtils.defaultIfBlank(identity.nickname, fallback);
		StringBuilder sanitized = new StringBuilder();
		name.codePoints().filter(codePoint -> codePoint <= Character.MAX_VALUE && !Character.isISOControl(codePoint))
				.forEach(sanitized::appendCodePoint);
		return StringUtils.left(StringUtils.defaultIfBlank(StringUtils.trim(sanitized.toString()), "第三方用户"), 50);
	}

	private OAuthIdentity exchangeIdentity(OAuthSetting setting, String channel, String code,
			boolean collectWechatUserInfo) {
		switch (channel) {
			case "wechat-web":
			case "wechat-official":
				return exchangeWechat(setting, channel, code, collectWechatUserInfo);
			case "wecom":
				return exchangeWecom(setting, code);
			case "dingtalk":
				return exchangeDingtalk(setting, code);
			case "qq":
				return exchangeQq(setting, code);
			case "feishu":
				return exchangeFeishu(setting, code);
			default:
				throw new OAuthFlowException("provider_error");
		}
	}

	private OAuthIdentity exchangeWecom(OAuthSetting setting, String code) {
		OAuthSetting.WecomClient client = setting.getWecom();
		URI tokenUri = UriComponentsBuilder.fromUriString(WECOM_TOKEN_URL)
				.queryParam("corpid", client.getCorpId())
				.queryParam("corpsecret", client.getSecret())
				.build().encode().toUri();
		Map<String, Object> token = requestJson(tokenUri, HttpMethod.GET, null, null, "wecom");
		String errcode = stringValue(token, "errcode");
		if (errcode != null && !"0".equals(errcode)) {
			throw new OAuthFlowException("provider_error");
		}
		String accessToken = stringValue(token, "access_token");
		if (!StringUtils.isNotBlank(accessToken)) {
			throw new OAuthFlowException("provider_error");
		}
		URI userUri = UriComponentsBuilder.fromUriString(WECOM_USERINFO_URL)
				.queryParam("access_token", accessToken)
				.queryParam("code", code)
				.build().encode().toUri();
		Map<String, Object> userInfo = requestJson(userUri, HttpMethod.GET, null, null, "wecom");
		String userErrcode = stringValue(userInfo, "errcode");
		if (userErrcode != null && !"0".equals(userErrcode)) {
			throw new OAuthFlowException("provider_error");
		}
		String userId = stringValue(userInfo, "userid");
		if (!StringUtils.isNotBlank(userId)) {
			userId = stringValue(userInfo, "UserId");
		}
		String openId = stringValue(userInfo, "openid");
		if (!StringUtils.isNotBlank(openId)) {
			openId = stringValue(userInfo, "OpenId");
		}
		if (!StringUtils.isNotBlank(userId) && !StringUtils.isNotBlank(openId)) {
			throw new OAuthFlowException("invalid_identity");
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
				if ("0".equals(stringValue(detail, "errcode"))) {
					nickname = stringValue(detail, "name");
					avatar = stringValue(detail, "avatar");
					email = stringValue(detail, "email");
				}
			}
			catch (OAuthFlowException ignored) {
			}
		}
		String accountKey = client.getCorpId() + ":" + (StringUtils.isNotBlank(userId) ? "u:" + userId : "o:" + openId);
		return new OAuthIdentity(AppConsts.AUTH_TYPE.WECOM.name(), accountKey, null, openId, nickname, avatar, email);
	}

	private OAuthIdentity exchangeDingtalk(OAuthSetting setting, String code) {
		OAuthSetting.AppClient client = setting.getDingtalk();
		Map<String, Object> body = new java.util.LinkedHashMap<>();
		body.put("clientId", client.getAppId());
		body.put("clientSecret", client.getAppSecret());
		body.put("code", code);
		body.put("grantType", "authorization_code");
		HttpHeaders tokenHeaders = new HttpHeaders();
		tokenHeaders.setContentType(MediaType.APPLICATION_JSON);
		Map<String, Object> token = requestJson(URI.create(DINGTALK_TOKEN_URL), HttpMethod.POST, body, tokenHeaders, "dingtalk");
		String accessToken = stringValue(token, "accessToken");
		if (!StringUtils.isNotBlank(accessToken)) {
			throw new OAuthFlowException("provider_error");
		}
		HttpHeaders infoHeaders = new HttpHeaders();
		infoHeaders.set("x-acs-dingtalk-access-token", accessToken);
		Map<String, Object> info = requestJson(URI.create(DINGTALK_USERINFO_URL), HttpMethod.GET, null, infoHeaders, "dingtalk");
		String unionId = stringValue(info, "unionId");
		String openId = stringValue(info, "openId");
		if (!StringUtils.isNotBlank(unionId) && !StringUtils.isNotBlank(openId)) {
			throw new OAuthFlowException("invalid_identity");
		}
		String accountKey = StringUtils.isNotBlank(unionId) ? "unionid:" + unionId : "openid:" + client.getAppId() + ":" + openId;
		return new OAuthIdentity(AppConsts.AUTH_TYPE.DINGTALK.name(), accountKey, null, openId,
				stringValue(info, "nick"), stringValue(info, "avatarUrl"), stringValue(info, "email"));
	}

	private OAuthIdentity exchangeQq(OAuthSetting setting, String code) {
		OAuthSetting.AppClient client = setting.getQq();
		URI tokenUri = UriComponentsBuilder.fromUriString(QQ_TOKEN_URL)
				.queryParam("grant_type", "authorization_code")
				.queryParam("client_id", client.getAppId())
				.queryParam("client_secret", client.getAppSecret())
				.queryParam("code", code)
				.queryParam("redirect_uri", callbackUrl(setting, "qq"))
				.queryParam("fmt", "json")
				.build().encode().toUri();
		Map<String, Object> token = requestQqJson(tokenUri, "qq");
		String accessToken = stringValue(token, "access_token");
		if (!StringUtils.isNotBlank(accessToken)) {
			throw new OAuthFlowException("provider_error");
		}
		URI openIdUri = UriComponentsBuilder.fromUriString(QQ_OPENID_URL)
				.queryParam("access_token", accessToken)
				.queryParam("unionid", "1")
				.queryParam("fmt", "json")
				.build().encode().toUri();
		Map<String, Object> openIdResp = requestQqJson(openIdUri, "qq");
		String openId = stringValue(openIdResp, "openid");
		String unionId = stringValue(openIdResp, "unionid");
		if (!StringUtils.isNotBlank(unionId) && !StringUtils.isNotBlank(openId)) {
			throw new OAuthFlowException("invalid_identity");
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
				if ("0".equals(stringValue(info, "ret"))) {
					nickname = stringValue(info, "nickname");
					avatar = StringUtils.defaultIfBlank(stringValue(info, "figureurl_qq_2"), stringValue(info, "figureurl_qq_1"));
				}
			}
			catch (OAuthFlowException ignored) {
			}
		}
		String accountKey = StringUtils.isNotBlank(unionId) ? "unionid:" + unionId : "openid:" + client.getAppId() + ":" + openId;
		return new OAuthIdentity(AppConsts.AUTH_TYPE.QQ.name(), accountKey, null, openId, nickname, avatar, null);
	}

	private OAuthIdentity exchangeFeishu(OAuthSetting setting, String code) {
		OAuthSetting.AppClient client = setting.getFeishu();
		Map<String, Object> appReq = new java.util.LinkedHashMap<>();
		appReq.put("app_id", client.getAppId());
		appReq.put("app_secret", client.getAppSecret());
		HttpHeaders jsonHeaders = new HttpHeaders();
		jsonHeaders.setContentType(MediaType.APPLICATION_JSON);
		Map<String, Object> appResp = requestJson(URI.create(FEISHU_APP_TOKEN_URL), HttpMethod.POST, appReq, jsonHeaders, "feishu");
		String appAccessToken = stringValue(appResp, "app_access_token");
		if (!StringUtils.isNotBlank(appAccessToken)) {
			throw new OAuthFlowException("provider_error");
		}
		Map<String, Object> tokenReq = new java.util.LinkedHashMap<>();
		tokenReq.put("grant_type", "authorization_code");
		tokenReq.put("code", code);
		HttpHeaders bearerHeaders = new HttpHeaders();
		bearerHeaders.setContentType(MediaType.APPLICATION_JSON);
		bearerHeaders.setBearerAuth(appAccessToken);
		Map<String, Object> tokenResp = requestJson(URI.create(FEISHU_USER_TOKEN_URL), HttpMethod.POST, tokenReq, bearerHeaders, "feishu");
		Map<String, Object> tokenData = mapValue(tokenResp, "data");
		String userAccessToken = stringValue(tokenData, "access_token");
		if (!StringUtils.isNotBlank(userAccessToken)) {
			throw new OAuthFlowException("provider_error");
		}
		HttpHeaders userHeaders = new HttpHeaders();
		userHeaders.setBearerAuth(userAccessToken);
		Map<String, Object> infoResp = requestJson(URI.create(FEISHU_USERINFO_URL), HttpMethod.GET, null, userHeaders, "feishu");
		Map<String, Object> info = mapValue(infoResp, "data");
		String unionId = stringValue(info, "union_id");
		String openId = stringValue(info, "open_id");
		if (!StringUtils.isNotBlank(unionId) && !StringUtils.isNotBlank(openId)) {
			throw new OAuthFlowException("invalid_identity");
		}
		String accountKey = StringUtils.isNotBlank(unionId) ? "unionid:" + unionId : "openid:" + client.getAppId() + ":" + openId;
		return new OAuthIdentity(AppConsts.AUTH_TYPE.FEISHU.name(), accountKey, null, openId,
				stringValue(info, "name"), stringValue(info, "avatar_url"), stringValue(info, "email"));
	}

	private Map<String, Object> requestJson(URI uri, HttpMethod method, Object body, HttpHeaders headers, String tag) {
		try {
			HttpEntity<?> entity = body != null || headers != null ? new HttpEntity<>(body, headers) : HttpEntity.EMPTY;
			String resp = restTemplate.exchange(uri, method, entity, String.class).getBody();
			if (!StringUtils.isNotBlank(resp)) {
				throw new OAuthFlowException("provider_error");
			}
			return objectMapper.readValue(resp, JSON_MAP_TYPE);
		}
		catch (RestClientException | JacksonException ex) {
			LOGGER.warn("OAuth request failed, provider={}, exception={}", tag, ex.getClass().getSimpleName());
			throw new OAuthFlowException("provider_error");
		}
	}

	private Map<String, Object> requestQqJson(URI uri, String tag) {
		try {
			String resp = restTemplate.exchange(uri, HttpMethod.GET, HttpEntity.EMPTY, String.class).getBody();
			if (!StringUtils.isNotBlank(resp)) {
				throw new OAuthFlowException("provider_error");
			}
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
			throw new OAuthFlowException("provider_error");
		}
	}

	@SuppressWarnings("unchecked")
	private Map<String, Object> mapValue(Map<String, Object> values, String key) {
		Object value = values == null ? null : values.get(key);
		return value instanceof Map<?, ?> ? (Map<String, Object>) value : Collections.emptyMap();
	}

	private OAuthIdentity exchangeWechat(OAuthSetting setting, String channel, String code,
			boolean collectWechatUserInfo) {
		OAuthSetting.WechatClient client = "wechat-web".equals(channel) ? setting.getWechatWeb()
				: setting.getWechatOfficial();
		URI tokenUri = UriComponentsBuilder.fromUriString(WECHAT_TOKEN_URL).queryParam("appid", client.getAppId())
				.queryParam("secret", client.getAppSecret()).queryParam("code", code)
				.queryParam("grant_type", "authorization_code").build().encode().toUri();
		Map<String, Object> token;
		try {
			token = getWechatJson(tokenUri);
		}
		catch (RestClientException | JacksonException ex) {
			LOGGER.warn("WeChat OAuth token request failed, channel={}, exception={}", channel,
					ex.getClass().getSimpleName());
			throw new OAuthFlowException("provider_error");
		}
		if (token == null) {
			throw new OAuthFlowException("provider_error");
		}
		if (token.containsKey("errcode")) {
			String providerCode = stringValue(token, "errcode");
			LOGGER.warn("WeChat OAuth token exchange rejected, channel={}, errcode={}", channel, providerCode);
			throw new OAuthFlowException(wechatProviderError(providerCode));
		}
		String openId = stringValue(token, "openid");
		String unionId = stringValue(token, "unionid");
		String accessToken = stringValue(token, "access_token");
		String nickname = null;
		String avatarUrl = null;
		if ((collectWechatUserInfo || !StringUtils.isNotBlank(unionId)) && StringUtils.isNotBlank(openId)
				&& StringUtils.isNotBlank(accessToken)) {
			URI userInfoUri = UriComponentsBuilder.fromUriString(WECHAT_USERINFO_URL)
					.queryParam("access_token", accessToken).queryParam("openid", openId).queryParam("lang", "zh_CN")
					.build().encode().toUri();
			try {
				Map<String, Object> userInfo = getWechatJson(userInfoUri);
				if (userInfo != null && !userInfo.containsKey("errcode")) {
					String userInfoUnionId = stringValue(userInfo, "unionid");
					if (StringUtils.isNotBlank(userInfoUnionId)) {
						unionId = userInfoUnionId;
					}
					nickname = stringValue(userInfo, "nickname");
					avatarUrl = stringValue(userInfo, "headimgurl");
				}
				else if (collectWechatUserInfo) {
					throw new OAuthFlowException("provider_error");
				}
			}
			catch (RestClientException | JacksonException ex) {
				if (collectWechatUserInfo) {
					throw new OAuthFlowException("provider_error");
				}

			}
		}
		else if (collectWechatUserInfo) {
			throw new OAuthFlowException("invalid_identity");
		}
		if (StringUtils.isNotBlank(unionId)) {
			String fallbackAccount = StringUtils.isNotBlank(openId) ? "openid:" + client.getAppId() + ":" + openId
					: null;
			return new OAuthIdentity(AppConsts.AUTH_TYPE.WECHAT.name(), "unionid:" + unionId, fallbackAccount, openId,
					nickname, avatarUrl, null);
		}
		if (!StringUtils.isNotBlank(openId)) {
			throw new OAuthFlowException("invalid_identity");
		}
		return new OAuthIdentity(AppConsts.AUTH_TYPE.WECHAT.name(), "openid:" + client.getAppId() + ":" + openId, null,
				openId, nickname, avatarUrl, null);
	}

	private Account resolveIdentityAccount(OAuthIdentity identity) {
		Account primary = selectIdentityAccount(identity.authType, identity.account);
		Account fallback = identity.fallbackAccount == null ? null
				: selectIdentityAccount(identity.authType, identity.fallbackAccount);
		if (primary != null && fallback != null && !StringUtils.equals(primary.getUserId(), fallback.getUserId())) {
			throw new OAuthFlowException("identity_conflict");
		}
		return primary != null ? primary : fallback;
	}

	private Account selectIdentityAccount(String authType, String account) {
		return accountMapper.selectOne(Wrappers.<Account>lambdaQuery().eq(Account::getAuthType, authType)
				.apply("BINARY auth_account = {0}", account));
	}

	private String buildProviderAuthorizationUrl(OAuthSetting setting, String channel, String callback, String state,
			String userAgent) {
		switch (channel) {
			case "wecom": {
				OAuthSetting.WecomClient client = setting.getWecom();
				if (StringUtils.defaultString(userAgent).toLowerCase(Locale.ROOT).contains("wxwork")) {
					return UriComponentsBuilder.fromUriString(WECOM_OAUTH_URL)
							.queryParam("appid", client.getCorpId())
							.queryParam("redirect_uri", callback)
							.queryParam("response_type", "code")
							.queryParam("scope", "snsapi_base")
							.queryParam("agentid", client.getAgentId())
							.queryParam("state", state)
							.fragment("wechat_redirect").build().encode().toUriString();
				}
				return UriComponentsBuilder.fromUriString(WECOM_QR_URL)
						.queryParam("login_type", "CorpApp")
						.queryParam("appid", client.getCorpId())
						.queryParam("agentid", client.getAgentId())
						.queryParam("redirect_uri", callback)
						.queryParam("state", state)
						.build().encode().toUriString();
			}
			case "dingtalk": {
				OAuthSetting.AppClient client = setting.getDingtalk();
				return UriComponentsBuilder.fromUriString(DINGTALK_AUTHORIZATION_URL)
						.queryParam("redirect_uri", callback)
						.queryParam("response_type", "code")
						.queryParam("client_id", client.getAppId())
						.queryParam("scope", "openid")
						.queryParam("state", state)
						.queryParam("prompt", "consent")
						.build().encode().toUriString();
			}
			case "qq": {
				OAuthSetting.AppClient client = setting.getQq();
				return UriComponentsBuilder.fromUriString(QQ_AUTHORIZATION_URL)
						.queryParam("response_type", "code")
						.queryParam("client_id", client.getAppId())
						.queryParam("redirect_uri", callback)
						.queryParam("state", state)
						.queryParam("scope", "get_user_info")
						.build().encode().toUriString();
			}
			case "feishu": {
				OAuthSetting.AppClient client = setting.getFeishu();
				return UriComponentsBuilder.fromUriString(FEISHU_AUTHORIZATION_URL)
						.queryParam("app_id", client.getAppId())
						.queryParam("redirect_uri", callback)
						.queryParam("state", state)
						.build().encode().toUriString();
			}
			default:
				throw new ValidationException("不支持的第三方登录方式");
		}
	}

	private String buildWechatOfficialAuthorizationUrl(OAuthSetting.WechatClient client, String callback, String state,
			String scope) {
		return UriComponentsBuilder.fromUriString(WECHAT_OFFICIAL_AUTHORIZATION_URL)
				.queryParam("appid", client.getAppId()).queryParam("redirect_uri", callback)
				.queryParam("response_type", "code").queryParam("scope", scope).queryParam("state", state)
				.fragment("wechat_redirect").build().encode().toUriString();
	}

	private void ensureChannelEnabled(OAuthSetting setting, String channel) {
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

	private void ensureAppEnabled(OAuthSetting.AppClient client, String message) {
		if (client == null || !Boolean.TRUE.equals(client.getEnabled()) || !StringUtils.isNotBlank(client.getAppId())
				|| !StringUtils.isNotBlank(client.getAppSecret())) {
			throw new ValidationException(message);
		}
	}

	private OAuthCallbackResult failure(OAuthFlowTransaction transaction, String error) {
		String redirect;
		if (transaction.surveyWechat) {
			redirect = UriComponentsBuilder.fromUriString(transaction.redirect)
					.replaceQueryParam("wechatAuthError", error).build().encode().toUriString();
		}
		else if (transaction.login) {
			redirect = loginErrorRedirect(error, transaction.redirect);
		}
		else if ("session_expired".equals(error)) {
			redirect = loginErrorRedirect(error, "/account/settings?tab=security");
		}
		else {
			redirect = "/account/settings?tab=security&oauthBind=error&oauthError=" + urlEncode(error);
		}
		return OAuthCallbackResult.failure(transaction.login, error, redirect);
	}

	private String loginErrorRedirect(String error, String redirect) {
		return UriComponentsBuilder.fromPath("/user/login").queryParam("oauthError", error)
				.queryParam("redirect", safeRedirect(redirect, "/")).build().encode().toUriString();
	}

	private String callbackUrl(OAuthSetting setting, String channel) {
		return setting.getPublicBaseUrl() + "/api/public/oauth/callback/" + channel;
	}

	private String safeRedirect(String redirect, String fallback) {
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

	private Cache flowCache() {
		Cache cache = cacheManager.getCache(CacheConsts.oauthFlowCacheName);
		if (cache == null) {
			throw new IllegalStateException("OAuth flow cache is not configured");
		}
		return cache;
	}

	private String randomToken() {
		byte[] bytes = new byte[32];
		secureRandom.nextBytes(bytes);
		return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
	}

	private String sha256(String value) {
		try {
			return Base64.getUrlEncoder().withoutPadding().encodeToString(
					MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.US_ASCII)));
		}
		catch (NoSuchAlgorithmException ex) {
			throw new IllegalStateException("SHA-256 is unavailable", ex);
		}
	}

	private boolean constantTimeEquals(String expected, String actual) {
		if (expected == null || actual == null) {
			return false;
		}
		return MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8),
				actual.getBytes(StandardCharsets.UTF_8));
	}

	private String stringValue(Map<String, Object> values, String key) {
		Object value = values == null ? null : values.get(key);
		return value == null ? null : String.valueOf(value);
	}

	private Map<String, Object> getWechatJson(URI uri) throws JacksonException {
		String body = restTemplate.exchange(uri, HttpMethod.GET, HttpEntity.EMPTY, String.class).getBody();
		return StringUtils.isNotBlank(body) ? objectMapper.readValue(body, JSON_MAP_TYPE) : null;
	}

	private String wechatProviderError(String providerCode) {
		if (!StringUtils.isNotBlank(providerCode) || !providerCode.matches("\\d+")) {
			return "provider_error";
		}
		return "wechat_error_" + providerCode;
	}

	private String extractWechatAppId(String account) {
		if (account == null || !account.startsWith("openid:")) {
			return null;
		}
		int separator = account.indexOf(':', "openid:".length());
		return separator > 0 ? account.substring("openid:".length(), separator) : null;
	}

	private boolean isWechat(String userAgent) {
		return StringUtils.defaultString(userAgent).toLowerCase(Locale.ROOT).contains("micromessenger");
	}

	private String urlEncode(String value) {
		try {
			return URLEncoder.encode(StringUtils.defaultString(value), "UTF-8");
		}
		catch (Exception ex) {
			throw new IllegalStateException("UTF-8 is unavailable", ex);
		}
	}

	private static final class OAuthFlowTransaction {

		private String state;

		private String flowCookie;

		private boolean login;

		private boolean surveyWechat;

		private boolean collectWechatUserInfo;

		private String projectId;

		private String userId;

		private String channel;

		private String redirect;

	}

	private static final class OAuthRegistrationTransaction {

		private OAuthIdentity identity;

		private String redirect;

	}

	private static final class OAuthIdentity {

		private final String authType;

		private final String account;

		private final String fallbackAccount;

		private final String openId;

		private final String nickname;

		private final String avatarUrl;

		private final String email;

		private OAuthIdentity(String authType, String account, String fallbackAccount, String openId, String nickname,
				String avatarUrl, String email) {
			this.authType = authType;
			this.account = account;
			this.fallbackAccount = fallbackAccount;
			this.openId = openId;
			this.nickname = nickname;
			this.avatarUrl = avatarUrl;
			this.email = email;
		}

	}

	private static final class OAuthFlowException extends RuntimeException {

		private final String error;

		private OAuthFlowException(String error) {
			this.error = error;
		}

	}

}
