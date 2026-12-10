package cn.surveyking.server.impl;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.CacheConsts;
import cn.surveyking.server.core.constant.PermissionEnum;
import cn.surveyking.server.core.uitls.RSAUtils;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.domain.mapper.RoleViewMapper;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.Role;
import cn.surveyking.server.domain.model.SysInfo;
import cn.surveyking.server.domain.model.UserRole;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.DeptRoleMapper;
import cn.surveyking.server.mapper.SysInfoMapper;
import cn.surveyking.server.mapper.UserRoleMapper;
import cn.surveyking.server.service.SystemService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.BeanUtils;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.util.CollectionUtils;

import jakarta.validation.ValidationException;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.List;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import static org.apache.commons.lang3.StringUtils.isNotBlank;





@Service
@Transactional(rollbackFor = Exception.class)
@RequiredArgsConstructor
public class SystemServiceImpl implements SystemService {

	private final RoleServiceImpl roleService;

	private final RoleViewMapper roleViewMapper;

	private final CacheManager cacheManager;

	private final UserRoleMapper userRoleMapper;

	private final SysInfoMapper sysInfoMapper;

	private final DeptMapper deptMapper;

	private final DeptRoleMapper deptRoleMapper;


	@Value("${version:dev}")
	private String buildVersion;

	@Override
	public SystemInfo getSystemInfo() {
		SystemInfo systemInfo = new SystemInfo();
		systemInfo.setPublicKey(RSAUtils.DEFAULT_PUBLIC_KEY);


		SysInfo info = sysInfoMapper.selectById("1");
		if (info != null) {
			BeanUtils.copyProperties(info, systemInfo);
			if (info.getAiSetting() != null) {
				systemInfo.setAiEnabled(info.getAiSetting().getEnabled());
			}
			systemInfo.setOauthProviders(toAvailability(info.getOauthSetting()));
		}
		if (org.springframework.util.StringUtils.hasText(buildVersion)) {
			systemInfo.setVersion(buildVersion);
		}
		if (systemInfo.getOauthProviders() == null) {
			systemInfo.setOauthProviders(new OAuthProviderAvailability());
		}


		if (systemInfo.getRegisterInfo() == null) {
			SystemInfo.RegisterInfo registerInfo = new SystemInfo.RegisterInfo();
			registerInfo.setRegisterEnabled(true);
			systemInfo.setRegisterInfo(registerInfo);
		}
		else if (systemInfo.getRegisterInfo().getRegisterEnabled() == null) {
			systemInfo.getRegisterInfo().setRegisterEnabled(true);
		}


		if (systemInfo.getSetting() != null) {
			systemInfo.getSetting()
					.setExportPasswordEnabled(org.springframework.util.StringUtils.hasText(systemInfo.getSetting().getExportPassword()));
			systemInfo.getSetting().setExportPassword(null);
		}
		return systemInfo;
	}

	@Override
	public void updateSystemInfo(SystemInfoRequest request) {
		SysInfo sysInfo = sysInfoMapper.selectById("1");
		boolean exists = sysInfo != null;
		if (!exists) {
			sysInfo = new SysInfo();
			sysInfo.setId("1");
		}
		mergeSysInfo(sysInfo, request);
		if (exists) {
			sysInfoMapper.updateById(sysInfo);
		}
		else {
			sysInfoMapper.insert(sysInfo);
		}
	}

	@Override
	public SystemInfo.UpdateStatus getUpdateStatus() {
		SysInfo info = sysInfoMapper.selectById("1");
		return info == null || info.getSetting() == null ? null : info.getSetting().getUpdateStatus();
	}

	@Override
	@CacheEvict(value = CacheConsts.commonCacheName, key = "'systemInfo'")
	public void saveUpdateStatus(SystemInfo.UpdateStatus status) {
		SysInfo info = sysInfoMapper.selectById("1");
		if (info == null) {
			return;
		}
		SystemInfo.SystemSetting setting = info.getSetting();
		if (setting == null) {
			setting = new SystemInfo.SystemSetting();
			info.setSetting(setting);
		}
		setting.setUpdateStatus(status);
		sysInfoMapper.updateById(info);
	}

	@Override
	@CacheEvict(value = CacheConsts.commonCacheName, key = "'systemInfo'")
	public void clearUpdateStatus() {
		SysInfo info = sysInfoMapper.selectById("1");
		if (info == null || info.getSetting() == null) {
			return;
		}
		info.getSetting().setUpdateStatus(null);
		sysInfoMapper.updateById(info);
	}

	/** 只更新「内容保护」三项：防复制、水印开关、水印内容（POST /api/system/protection，权限 content:protect） */
	public void updateProtection(SystemInfoRequest request) {
		SystemInfo.SystemSetting source = request == null ? null : request.getSetting();
		if (source == null) {

			return;
		}
		if (source.getCopyProtected() == null && source.getWatermarkEnabled() == null
				&& !isNotBlank(source.getWatermarkMode())) {

			return;
		}

		SystemInfo.SystemSetting whitelisted = new SystemInfo.SystemSetting();
		whitelisted.setCopyProtected(source.getCopyProtected());
		whitelisted.setWatermarkEnabled(source.getWatermarkEnabled());
		whitelisted.setWatermarkMode(source.getWatermarkMode());
		SystemInfoRequest sanitized = new SystemInfoRequest();
		sanitized.setSetting(whitelisted);

		SysInfo sysInfo = sysInfoMapper.selectById("1");
		boolean exists = sysInfo != null;
		if (!exists) {
			sysInfo = new SysInfo();
			sysInfo.setId("1");
		}
		mergeSysInfo(sysInfo, sanitized);
		if (exists) {
			sysInfoMapper.updateById(sysInfo);
		}
		else {
			sysInfoMapper.insert(sysInfo);
		}



		affectedCacheEvict(CacheConsts.commonCacheName);
	}

	@Override
	public PaginationResponse<RoleView> getRoles(RoleQuery query) {
		Page<Role> rolePage = roleService.pageByQuery(query,
				Wrappers.<Role>lambdaQuery().like(isNotBlank(query.getName()), Role::getName, query.getName()));
		return new PaginationResponse<>(rolePage.getTotal(),
				rolePage.getRecords().stream().map(x -> roleViewMapper.toView(x)).collect(Collectors.toList()));
	}

	@Override
	public List<RoleOptionView> getRoleOptions() {


		return roleService.list().stream().filter(Objects::nonNull).map(role -> {
			RoleOptionView view = new RoleOptionView();
			view.setId(role.getId());
			view.setName(role.getName());
			view.setCode(role.getCode());
			view.setStatus(role.getStatus());
			return view;
		}).collect(Collectors.toList());
	}

	@Override
	public void createRole(RoleRequest request) {

		if (!SecurityContextUtils.isAdmin()) {
			throw new AccessDeniedException("只有管理员可以创建自定义角色");
		}
		assertRoleMutationAllowed(null, request);
		if (request.getStatus() == null) {
			request.setStatus(AppConsts.USER_STATUS.VALID);
		}
		roleService.save(roleViewMapper.fromRequest(request));
	}

	@Override
	public void updateRole(RoleRequest request) {
		Role role = roleService.getById(request.getId());
		if (role == null) {
			throw new AccessDeniedException("角色不存在");
		}
		assertRoleMutationAllowed(role, request);
		assertBuiltinAdminAuthorityKept(role, request);
		if (!CollectionUtils.isEmpty(request.getUserIds())) {

			for (String userId : request.getUserIds()) {
				UserRole userRole = new UserRole();
				userRole.setUserId(userId);
				userRole.setRoleId(request.getId());
				userRoleMapper.insert(userRole);
			}
			evictUsers(request.getUserIds());
		}
		else if (!CollectionUtils.isEmpty(request.getEvictUserIds())) {

			userRoleMapper.delete(Wrappers.<UserRole>lambdaUpdate().eq(UserRole::getRoleId, request.getId())
					.in(UserRole::getUserId, request.getEvictUserIds()));
			evictUsers(request.getEvictUserIds());
		}
		else {
			Role updates = roleViewMapper.fromRequest(request);


			if (request.getAuthorities() != null && request.getAuthorities().isEmpty()) {
				updates.setAuthority("");
			}
			roleService.updateById(updates);



			evictAllUserCache();

			evictDeptCache();
		}
	}

	@Override
	public void deleteRole(RoleRequest request) {
		Role role = roleService.getById(request.getId());
		if (role == null) {
			return;
		}
		if ("admin".equals(role.getCode())) {
			throw new AccessDeniedException("不能删除系统管理员角色");
		}
		assertRoleMutationAllowed(role, request);
		roleService.removeById(request.getId());
		userRoleMapper.delete(Wrappers.<UserRole>lambdaQuery().eq(UserRole::getRoleId, request.getId()));

		deptRoleMapper.deleteByRoleId(request.getId());
		evictAllUserCache();

		evictDeptCache();
	}

	/** 清空组织架构缓存（GET /api/system/dept/list 会把 roleNames 一起缓存） */
	private void evictDeptCache() {
		affectedCacheEvict(CacheConsts.deptCacheName);
	}

	/** 清空全量用户权限缓存（userCache 是内存 ConcurrentMap，clear 足够便宜） */
	private void evictAllUserCache() {
		affectedCacheEvict(CacheConsts.userCacheName);
	}

	/** 事务内注册 afterCommit 清理，避免并发的读请求把旧结果重新塞回缓存 */
	private void affectedCacheEvict(String cacheName) {
		Cache cache = cacheManager.getCache(cacheName);
		if (cache == null) {
			return;
		}
		Runnable clear = cache::clear;
		if (TransactionSynchronizationManager.isActualTransactionActive()
				&& TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					clear.run();
				}
			});
		}
		else {
			clear.run();
		}
	}

	private void evictUsers(Collection<String> userIds) {
		Cache userCache = cacheManager.getCache(CacheConsts.userCacheName);
		if (userCache == null || userIds == null) {
			return;
		}
		Set<String> affectedUserIds = userIds.stream().filter(Objects::nonNull).collect(Collectors.toSet());
		Runnable evict = () -> affectedUserIds.forEach(userCache::evictIfPresent);
		if (TransactionSynchronizationManager.isActualTransactionActive()
				&& TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					evict.run();
				}
			});
		}
		else {
			evict.run();
		}
	}

	private void assertRoleMutationAllowed(Role existingRole, RoleRequest request) {
		String requestedCode = request.getCode() != null ? request.getCode()
				: existingRole == null ? null : existingRole.getCode();
		if ("admin".equals(requestedCode) && (existingRole == null || !"admin".equals(existingRole.getCode()))) {
			throw new AccessDeniedException("管理员角色编码为系统保留值");
		}
		if (existingRole != null && "admin".equals(existingRole.getCode())) {
			if (!SecurityContextUtils.isAdmin()) {
				throw new AccessDeniedException("只有管理员可以修改管理员角色");
			}
			if ((request.getCode() != null && !"admin".equals(request.getCode())) || (request.getStatus() != null
					&& !Objects.equals(request.getStatus(), AppConsts.USER_STATUS.VALID))) {
				throw new AccessDeniedException("不能更改管理员角色编码或停用管理员角色");
			}
		}

		List<String> authorities = request.getAuthorities() == null ? Collections.emptyList() : request.getAuthorities()
				.stream().filter(org.springframework.util.StringUtils::hasText).distinct().collect(Collectors.toList());
		if (authorities.stream().anyMatch(authority -> authority.startsWith("ROLE_"))) {
			throw new AccessDeniedException("角色权限中不允许直接声明 ROLE_ 权限");
		}
		if (SecurityContextUtils.isAdmin()) {
			return;
		}

		Set<String> callerAuthorities = SecurityContextUtils.getUser().getAuthorities().stream()
				.map(authority -> authority.getAuthority()).collect(Collectors.toSet());
		Set<String> effectiveAuthorities = new HashSet<>(authorities);
		if (existingRole != null && request.getAuthorities() == null && isNotBlank(existingRole.getAuthority())) {
			effectiveAuthorities.addAll(Arrays.asList(existingRole.getAuthority().split(",")));
		}


		if (existingRole != null && request.getAuthorities() != null && authorities.isEmpty()
				&& isNotBlank(existingRole.getAuthority())) {
			Set<String> currentAuthorities = Arrays.stream(existingRole.getAuthority().split(",")).map(String::trim)
					.filter(org.springframework.util.StringUtils::hasText).collect(Collectors.toSet());
			if (!callerAuthorities.containsAll(currentAuthorities)) {
				throw new AccessDeniedException("不能清空权限高于当前用户的角色");
			}
		}
		if ("admin".equals(requestedCode) || effectiveAuthorities.contains(AppConsts.ROLE_ADMIN)
				|| !callerAuthorities.containsAll(effectiveAuthorities)) {
			throw new AccessDeniedException("不能授予高于当前用户的权限");
		}
	}

	/** 内置超级管理员（t_role.code = admin 或名称「超级管理员」）始终拥有全部权限： 权限矩阵页对它的勾选框是全禁用的，这里再兜一层，防止绕过前端直接调接口把 authority 改坏 */
	private void assertBuiltinAdminAuthorityKept(Role role, RoleRequest request) {
		if (!isBuiltinAdminRole(role) || request.getAuthorities() == null) {
			return;
		}
		if (!toAuthoritySet(request.getAuthorities()).equals(toAuthoritySet(role.getAuthority()))) {
			throw new AccessDeniedException("超级管理员始终拥有全部权限，不允许修改其权限");
		}
	}

	private boolean isBuiltinAdminRole(Role role) {
		return role != null && ("admin".equals(role.getCode()) || "超级管理员".equals(role.getName()));
	}

	private Set<String> toAuthoritySet(Collection<String> authorities) {
		if (CollectionUtils.isEmpty(authorities)) {
			return Collections.emptySet();
		}
		return authorities.stream().filter(org.springframework.util.StringUtils::hasText).map(String::trim)
				.collect(Collectors.toSet());
	}

	private Set<String> toAuthoritySet(String authority) {
		if (!isNotBlank(authority)) {
			return Collections.emptySet();
		}
		return toAuthoritySet(Arrays.asList(authority.split(",")));
	}

	@Override
	public List<PermissionEnum.PermissionGroupView> getPermissionCatalog() {


		return PermissionEnum.grouped();
	}

	@Override
	public void extractCodeDiffDbPermissions() {

	}

	@Override
	public SystemInfo.AiSetting getSystemAiSetting() {

		SysInfo info = sysInfoMapper.selectById("1");
		return info != null && info.getAiSetting() != null ? info.getAiSetting() : new SystemInfo.AiSetting();
	}

	@Override
	public OAuthSetting getSystemOAuthSetting() {
		SysInfo info = sysInfoMapper.selectById("1");
		return info != null && info.getOauthSetting() != null ? info.getOauthSetting() : new OAuthSetting();
	}

	@Override
	public OAuthSettingView getOAuthSettingView() {
		OAuthSetting setting = getSystemOAuthSetting();
		OAuthSettingView view = new OAuthSettingView();
		view.setPublicBaseUrl(setting.getPublicBaseUrl());
		view.setWechatWeb(toWechatView(setting.getWechatWeb()));
		view.setWechatOfficial(toWechatView(setting.getWechatOfficial()));
		view.setWecom(toWecomView(setting.getWecom()));
		view.setDingtalk(toAppView(setting.getDingtalk()));
		view.setQq(toAppView(setting.getQq()));
		view.setFeishu(toAppView(setting.getFeishu()));
		return view;
	}

	@Override
	public void updateOAuthSetting(OAuthSettingRequest request) {
		SysInfo sysInfo = sysInfoMapper.selectById("1");
		boolean exists = sysInfo != null;
		if (!exists) {
			sysInfo = new SysInfo();
			sysInfo.setId("1");
		}
		OAuthSetting setting = sysInfo.getOauthSetting();
		if (setting == null) {
			setting = new OAuthSetting();
		}
		setting.setPublicBaseUrl(normalizeBaseUrl(request.getPublicBaseUrl()));
		setting.setWechatWeb(mergeWechat(setting.getWechatWeb(), request.getWechatWeb()));
		setting.setWechatOfficial(mergeWechat(setting.getWechatOfficial(), request.getWechatOfficial()));
		setting.setWecom(mergeWecom(setting.getWecom(), request.getWecom()));
		setting.setDingtalk(mergeApp(setting.getDingtalk(), request.getDingtalk()));
		setting.setQq(mergeApp(setting.getQq(), request.getQq()));
		setting.setFeishu(mergeApp(setting.getFeishu(), request.getFeishu()));
		validateOAuthSetting(setting);
		sysInfo.setOauthSetting(setting);
		if (exists) {
			sysInfoMapper.updateById(sysInfo);
		}
		else {
			sysInfoMapper.insert(sysInfo);
		}
	}

	private OAuthProviderAvailability toAvailability(OAuthSetting setting) {
		if (setting == null || !isNotBlank(setting.getPublicBaseUrl())) {
			return new OAuthProviderAvailability();
		}
		return new OAuthProviderAvailability(isWechatComplete(setting.getWechatWeb()),
				isWechatComplete(setting.getWechatOfficial()), isWecomComplete(setting.getWecom()),
				isAppComplete(setting.getDingtalk()), isAppComplete(setting.getQq()),
				isAppComplete(setting.getFeishu()));
	}

	private OAuthSettingView.WechatClient toWechatView(OAuthSetting.WechatClient client) {
		OAuthSettingView.WechatClient view = new OAuthSettingView.WechatClient();
		if (client != null) {
			view.setEnabled(client.getEnabled());
			view.setAppId(client.getAppId());
			view.setSecretConfigured(isNotBlank(client.getAppSecret()));
		}
		return view;
	}

	private OAuthSettingView.WecomClient toWecomView(OAuthSetting.WecomClient client) {
		OAuthSettingView.WecomClient view = new OAuthSettingView.WecomClient();
		if (client != null) {
			view.setEnabled(client.getEnabled());
			view.setCorpId(client.getCorpId());
			view.setAgentId(client.getAgentId());
			view.setSecretConfigured(isNotBlank(client.getSecret()));
		}
		return view;
	}

	private OAuthSettingView.AppClient toAppView(OAuthSetting.AppClient client) {
		OAuthSettingView.AppClient view = new OAuthSettingView.AppClient();
		if (client != null) {
			view.setEnabled(client.getEnabled());
			view.setAppId(client.getAppId());
			view.setSecretConfigured(isNotBlank(client.getAppSecret()));
		}
		return view;
	}

	private OAuthSetting.WechatClient mergeWechat(OAuthSetting.WechatClient target,
			OAuthSettingRequest.WechatClient source) {
		OAuthSetting.WechatClient result = target == null ? new OAuthSetting.WechatClient() : target;
		if (source == null) {
			return result;
		}
		result.setEnabled(source.getEnabled());
		result.setAppId(trimToNull(source.getAppId()));
		if (isNotBlank(source.getAppSecret())) {
			result.setAppSecret(source.getAppSecret().trim());
		}
		else if (Boolean.TRUE.equals(source.getClearSecret())) {
			result.setAppSecret(null);
		}
		return result;
	}

	private OAuthSetting.WecomClient mergeWecom(OAuthSetting.WecomClient target,
			OAuthSettingRequest.WecomClient source) {
		OAuthSetting.WecomClient result = target == null ? new OAuthSetting.WecomClient() : target;
		if (source == null) {
			return result;
		}
		result.setEnabled(source.getEnabled());
		result.setCorpId(trimToNull(source.getCorpId()));
		result.setAgentId(trimToNull(source.getAgentId()));
		if (isNotBlank(source.getSecret())) {
			result.setSecret(source.getSecret().trim());
		}
		else if (Boolean.TRUE.equals(source.getClearSecret())) {
			result.setSecret(null);
		}
		return result;
	}

	private OAuthSetting.AppClient mergeApp(OAuthSetting.AppClient target,
			OAuthSettingRequest.AppClient source) {
		OAuthSetting.AppClient result = target == null ? new OAuthSetting.AppClient() : target;
		if (source == null) {
			return result;
		}
		result.setEnabled(source.getEnabled());
		result.setAppId(trimToNull(source.getAppId()));
		if (isNotBlank(source.getAppSecret())) {
			result.setAppSecret(source.getAppSecret().trim());
		}
		else if (Boolean.TRUE.equals(source.getClearSecret())) {
			result.setAppSecret(null);
		}
		return result;
	}

	private void validateOAuthSetting(OAuthSetting setting) {
		boolean anyEnabled = Boolean.TRUE.equals(setting.getWechatWeb() == null ? null : setting.getWechatWeb().getEnabled())
				|| Boolean.TRUE
						.equals(setting.getWechatOfficial() == null ? null : setting.getWechatOfficial().getEnabled())
				|| Boolean.TRUE.equals(setting.getWecom() == null ? null : setting.getWecom().getEnabled())
				|| Boolean.TRUE.equals(setting.getDingtalk() == null ? null : setting.getDingtalk().getEnabled())
				|| Boolean.TRUE.equals(setting.getQq() == null ? null : setting.getQq().getEnabled())
				|| Boolean.TRUE.equals(setting.getFeishu() == null ? null : setting.getFeishu().getEnabled());
		if (anyEnabled && !isNotBlank(setting.getPublicBaseUrl())) {
			throw new ValidationException("启用第三方登录前必须配置系统外部访问地址");
		}
		if (Boolean.TRUE.equals(setting.getWechatWeb() == null ? null : setting.getWechatWeb().getEnabled())
				&& !isWechatComplete(setting.getWechatWeb())) {
			throw new ValidationException("微信网站应用 AppID 和 AppSecret 不能为空");
		}
		if (Boolean.TRUE.equals(setting.getWechatOfficial() == null ? null : setting.getWechatOfficial().getEnabled())
				&& !isWechatComplete(setting.getWechatOfficial())) {
			throw new ValidationException("微信公众号 AppID 和 AppSecret 不能为空");
		}
		if (Boolean.TRUE.equals(setting.getWecom() == null ? null : setting.getWecom().getEnabled())
				&& !isWecomComplete(setting.getWecom())) {
			throw new ValidationException("企业微信 CorpID、AgentID 和 Secret 不能为空");
		}
		if (Boolean.TRUE.equals(setting.getDingtalk() == null ? null : setting.getDingtalk().getEnabled())
				&& !isAppComplete(setting.getDingtalk())) {
			throw new ValidationException("钉钉 Client ID 和 Client Secret 不能为空");
		}
		if (Boolean.TRUE.equals(setting.getQq() == null ? null : setting.getQq().getEnabled())
				&& !isAppComplete(setting.getQq())) {
			throw new ValidationException("QQ AppID 和 AppKey 不能为空");
		}
		if (Boolean.TRUE.equals(setting.getFeishu() == null ? null : setting.getFeishu().getEnabled())
				&& !isAppComplete(setting.getFeishu())) {
			throw new ValidationException("飞书 App ID 和 App Secret 不能为空");
		}
	}

	private String normalizeBaseUrl(String value) {
		String normalized = trimToNull(value);
		if (normalized == null) {
			return null;
		}
		while (normalized.endsWith("/")) {
			normalized = normalized.substring(0, normalized.length() - 1);
		}
		try {
			URI uri = new URI(normalized);
			boolean validScheme = "https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme());
			if (uri.getHost() == null || uri.getUserInfo() != null || uri.getQuery() != null
					|| uri.getFragment() != null || (uri.getPath() != null && !uri.getPath().isEmpty())
					|| !validScheme) {
				throw new ValidationException("系统外部访问地址必须以 http:// 或 https:// 开头，且不能包含路径、查询参数或片段");
			}
		}
		catch (URISyntaxException ex) {
			throw new ValidationException("系统外部访问地址格式不正确");
		}
		return normalized;
	}

	private boolean isWechatComplete(OAuthSetting.WechatClient client) {
		return client != null && Boolean.TRUE.equals(client.getEnabled()) && isNotBlank(client.getAppId())
				&& isNotBlank(client.getAppSecret());
	}

	private boolean isWecomComplete(OAuthSetting.WecomClient client) {
		return client != null && Boolean.TRUE.equals(client.getEnabled()) && isNotBlank(client.getCorpId())
				&& isNotBlank(client.getAgentId()) && isNotBlank(client.getSecret());
	}

	private boolean isAppComplete(OAuthSetting.AppClient client) {
		return client != null && Boolean.TRUE.equals(client.getEnabled()) && isNotBlank(client.getAppId())
				&& isNotBlank(client.getAppSecret());
	}

	private String trimToNull(String value) {
		return isNotBlank(value) ? value.trim() : null;
	}

	/** 匿名答卷保留天数：夹到 1~3650（与清理任务的口径一致，避免写入 0 或负数） */
	private Integer clampAnonymousRetentionDays(Integer days) {
		if (days == null) {
			return null;
		}
		if (days < 1) {
			return 1;
		}
		if (days > 3650) {
			return 3650;
		}
		return days;
	}

	/** AI token 限额：负数/0 统一按「不限」处理，上限夹到 1 亿 */
	private Integer clampTokenLimit(Integer limit) {
		if (limit == null || limit <= 0) {
			return Integer.valueOf(0);
		}
		return Integer.valueOf(Math.min(limit.intValue(), 100_000_000));
	}

	private void mergeSysInfo(SysInfo target, SystemInfoRequest request) {
		if (isNotBlank(request.getName())) {
			target.setName(request.getName());
		}
		if (request.getDescription() != null) {
			target.setDescription(request.getDescription());
		}
		if (request.getAvatar() != null) {
			target.setAvatar(request.getAvatar());
		}
		if (isNotBlank(request.getLocale())) {
			target.setLocale(request.getLocale());
		}
		if (request.getRegisterInfo() != null) {
			SystemInfo.RegisterInfo source = request.getRegisterInfo();
			SystemInfo.RegisterInfo registerInfo = target.getRegisterInfo();
			if (registerInfo == null) {
				registerInfo = new SystemInfo.RegisterInfo();
				target.setRegisterInfo(registerInfo);
			}
			if (source.getRegisterEnabled() != null) {
				registerInfo.setRegisterEnabled(source.getRegisterEnabled());
			}
			if (source.getRoles() != null) {
				registerInfo.setRoles(source.getRoles());
			}
			if (source.getStrongPasswordEnabled() != null) {
				registerInfo.setStrongPasswordEnabled(source.getStrongPasswordEnabled());
			}
			if (source.getDeptId() != null) {


				String deptId = source.getDeptId().trim();
				if (deptId.isEmpty()) {
					registerInfo.setDeptId(null);
				}
				else {
					Dept dept = deptMapper.selectById(deptId);
					if (dept == null || !Dept.TYPE_CLASS.equals(dept.getDeptType())) {
						throw new ValidationException("注册默认班级必须选择班级（class）");
					}
					registerInfo.setDeptId(deptId);
				}
			}
		}
		if (request.getSetting() != null) {
			SystemInfo.SystemSetting source = request.getSetting();
			SystemInfo.SystemSetting setting = target.getSetting();
			if (setting == null) {
				setting = new SystemInfo.SystemSetting();
				target.setSetting(setting);
			}
			if (source.getCaptchaEnabled() != null) {
				setting.setCaptchaEnabled(source.getCaptchaEnabled());
			}
			if (source.getCopyright() != null) {
				setting.setCopyright(source.getCopyright());
			}
			if (source.getRecordNum() != null) {
				setting.setRecordNum(source.getRecordNum());
			}
			if (source.getFavicon() != null) {
				setting.setFavicon(source.getFavicon());
			}
			if (isNotBlank(source.getAmapKey())) {
				setting.setAmapKey(source.getAmapKey());
			}
			if (isNotBlank(source.getAmapSecurityJsCode())) {
				setting.setAmapSecurityJsCode(source.getAmapSecurityJsCode());
			}

			if (source.getCopyProtected() != null) {
				setting.setCopyProtected(source.getCopyProtected());
			}

			if (source.getWatermarkEnabled() != null) {
				setting.setWatermarkEnabled(source.getWatermarkEnabled());
			}
			if (isNotBlank(source.getWatermarkMode())) {
				setting.setWatermarkMode(source.getWatermarkMode());
			}

			if (isNotBlank(source.getCollaboratorAuthority())) {
				setting.setCollaboratorAuthority(source.getCollaboratorAuthority().trim());
			}

			if (source.getExportPassword() != null) {
				setting.setExportPassword(source.getExportPassword().trim());
			}


			if (source.getAnonymousCleanupEnabled() != null) {
				setting.setAnonymousCleanupEnabled(source.getAnonymousCleanupEnabled());
			}
			if (source.getAnonymousRetentionDays() != null) {
				setting.setAnonymousRetentionDays(clampAnonymousRetentionDays(source.getAnonymousRetentionDays()));
			}

			if (source.getAnonymousPurgeEnabled() != null) {
				setting.setAnonymousPurgeEnabled(source.getAnonymousPurgeEnabled());
			}
			if (source.getAnonymousPurgeDelayDays() != null) {
				setting.setAnonymousPurgeDelayDays(clampAnonymousRetentionDays(source.getAnonymousPurgeDelayDays()));
			}

			if (source.getUpdateCheckEnabled() != null) {
				setting.setUpdateCheckEnabled(source.getUpdateCheckEnabled());
			}
			if (source.getUpdateGithubRepo() != null) {
				setting.setUpdateGithubRepo(trimToNull(source.getUpdateGithubRepo()));
			}
			if (source.getUpdateApiBase() != null) {
				setting.setUpdateApiBase(trimToNull(source.getUpdateApiBase()));
			}
			if (source.getUpdateManifestUrl() != null) {
				setting.setUpdateManifestUrl(trimToNull(source.getUpdateManifestUrl()));
			}
			if (source.getUpdateCheckIntervalHours() != null) {
				setting.setUpdateCheckIntervalHours(Math.max(1, Math.min(168, source.getUpdateCheckIntervalHours())));
			}


			if (source.getAnswerPdfConcurrency() != null) {
				setting.setAnswerPdfConcurrency(Math.max(1, Math.min(2, source.getAnswerPdfConcurrency())));
			}
			if (source.getPauseAnswerPdfDuringExam() != null) {
				setting.setPauseAnswerPdfDuringExam(source.getPauseAnswerPdfDuringExam());
			}

			if (source.getFilePolicy() != null) {
				setting.setFilePolicy(source.getFilePolicy());
			}
			if (source.getSetupCompleted() != null) {
				setting.setSetupCompleted(source.getSetupCompleted());
			}
		}
		if (request.getAiSetting() != null) {
			SystemInfo.AiSetting source = request.getAiSetting();
			SystemInfo.AiSetting aiSetting = target.getAiSetting();
			if (aiSetting == null) {
				aiSetting = new SystemInfo.AiSetting();
				target.setAiSetting(aiSetting);
			}
			if (source.getEnabled() != null) {
				aiSetting.setEnabled(source.getEnabled());
			}
			if (source.getProvider() != null) {
				aiSetting.setProvider(source.getProvider().trim());
			}
			if (source.getDisplayName() != null) {
				aiSetting.setDisplayName(source.getDisplayName().trim());
			}
			if (source.getModels() != null) {
				aiSetting.setModels(source.getModels());
			}
			if (source.getModelMeta() != null) {
				aiSetting.setModelMeta(source.getModelMeta());
			}
			if (source.getBaseUrl() != null) {
				aiSetting.setBaseUrl(source.getBaseUrl().trim());
			}
			if (source.getDefaultModel() != null) {
				aiSetting.setDefaultModel(source.getDefaultModel());
			}
			if (isNotBlank(source.getApiKey())) {
				aiSetting.setApiKey(source.getApiKey());
			}
			if (isNotBlank(source.getToken())) {
				aiSetting.setToken(source.getToken());
			}
			if (source.getPrompt() != null) {
				aiSetting.setPrompt(source.getPrompt());
			}

			if (source.getDailyTokenLimit() != null) {
				aiSetting.setDailyTokenLimit(clampTokenLimit(source.getDailyTokenLimit()));
			}
			if (source.getPerUserDailyLimit() != null) {
				aiSetting.setPerUserDailyLimit(clampTokenLimit(source.getPerUserDailyLimit()));
			}

			if (source.getMaxChatTurns() != null) {
				aiSetting.setMaxChatTurns(Integer.valueOf(Math.max(2, Math.min(100, source.getMaxChatTurns().intValue()))));
			}
			if (source.getMaxTurnChars() != null) {
				aiSetting.setMaxTurnChars(Integer.valueOf(Math.max(200, Math.min(20000, source.getMaxTurnChars().intValue()))));
			}
			if (source.getRateLimitPerMinute() != null) {
				aiSetting.setRateLimitPerMinute(
						Integer.valueOf(Math.max(1, Math.min(600, source.getRateLimitPerMinute().intValue()))));
			}
		}
	}

}
