// 系统设置校验、边界钳制、底栏清洗与字段合并辅助工具。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.uitls.OutboundUrlGuard;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.OAuthSetting;
import cn.surveyking.server.domain.dto.SystemInfo;
import cn.surveyking.server.domain.dto.SystemInfoRequest;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.Role;
import cn.surveyking.server.domain.model.SysInfo;
import cn.surveyking.server.mapper.DeptMapper;
import jakarta.validation.ValidationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.util.StringUtils;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;

import static org.apache.commons.lang3.StringUtils.isNotBlank;

final class SystemSettingMergeHelper {

	private SystemSettingMergeHelper() {
	}

	static void validateOAuthSetting(OAuthSetting setting) {
		boolean anyEnabled = Boolean.TRUE.equals(setting.getWechatWeb() == null ? null : setting.getWechatWeb().getEnabled())
				|| Boolean.TRUE.equals(setting.getWechatOfficial() == null ? null : setting.getWechatOfficial().getEnabled())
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

	static String normalizeBaseUrl(String value) {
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

	static boolean isWechatComplete(OAuthSetting.WechatClient client) {
		return client != null && Boolean.TRUE.equals(client.getEnabled()) && isNotBlank(client.getAppId())
				&& isNotBlank(client.getAppSecret());
	}

	static boolean isWecomComplete(OAuthSetting.WecomClient client) {
		return client != null && Boolean.TRUE.equals(client.getEnabled()) && isNotBlank(client.getCorpId())
				&& isNotBlank(client.getAgentId()) && isNotBlank(client.getSecret());
	}

	static boolean isAppComplete(OAuthSetting.AppClient client) {
		return client != null && Boolean.TRUE.equals(client.getEnabled()) && isNotBlank(client.getAppId())
				&& isNotBlank(client.getAppSecret());
	}

	static String trimToNull(String value) {
		return isNotBlank(value) ? value.trim() : null;
	}

	static Integer clampAnonymousRetentionDays(Integer days) {
		if (days == null) return null;
		if (days < 1) return 1;
		return Math.min(days, 3650);
	}

	static Integer clampTokenLimit(Integer limit) {
		if (limit == null || limit <= 0) return 0;
		return Math.min(limit, 100_000_000);
	}

	static void validateRegisterRoles(UserPermissionGuard guard, RoleServiceImpl roleService, List<String> roleIds) {
		if (roleIds == null || roleIds.isEmpty()) return;
		guard.assertGrantableRoles(roleIds);
		List<String> normalizedIds = roleIds.stream().filter(StringUtils::hasText).distinct().collect(Collectors.toList());
		if (normalizedIds.isEmpty()) return;
		for (Role role : roleService.listByIds(normalizedIds)) {
			boolean isAdminRole = "admin".equalsIgnoreCase(role.getCode())
					|| (role.getAuthority() != null && Arrays.stream(role.getAuthority().split(","))
							.map(String::trim).anyMatch(AppConsts.ROLE_ADMIN::equals));
			if (isAdminRole) {
				throw new ValidationException("注册默认角色不能包含管理员角色");
			}
		}
	}

	static void mergeSysInfo(SysInfo target, SystemInfoRequest request, boolean allowPrivateAiEndpoints,
			DeptMapper deptMapper, UserPermissionGuard guard, RoleServiceImpl roleService) {
		if (isNotBlank(request.getName())) target.setName(request.getName());
		if (request.getDescription() != null) target.setDescription(request.getDescription());
		if (request.getAvatar() != null) target.setAvatar(request.getAvatar());
		if (isNotBlank(request.getLocale())) target.setLocale(request.getLocale());
		if (request.getRegisterInfo() != null) {
			SystemInfo.RegisterInfo source = request.getRegisterInfo();
			SystemInfo.RegisterInfo registerInfo = target.getRegisterInfo();
			if (registerInfo == null) {
				registerInfo = new SystemInfo.RegisterInfo();
				target.setRegisterInfo(registerInfo);
			}
			if (source.getRegisterEnabled() != null) registerInfo.setRegisterEnabled(source.getRegisterEnabled());
			if (source.getRoles() != null) {
				validateRegisterRoles(guard, roleService, source.getRoles());
				registerInfo.setRoles(source.getRoles());
			}
			if (source.getStrongPasswordEnabled() != null) registerInfo.setStrongPasswordEnabled(source.getStrongPasswordEnabled());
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
			mergeSettingSection(target, request.getSetting());
		}
		if (request.getAiSetting() != null) {
			mergeAiSettingSection(target, request.getAiSetting(), allowPrivateAiEndpoints);
		}
	}

	private static void mergeSettingSection(SysInfo target, SystemInfo.SystemSetting source) {
		SystemInfo.SystemSetting setting = target.getSetting();
		if (setting == null) {
			setting = new SystemInfo.SystemSetting();
			target.setSetting(setting);
		}
		if (source.getCaptchaEnabled() != null) setting.setCaptchaEnabled(source.getCaptchaEnabled());
		if (source.getCopyright() != null) setting.setCopyright(source.getCopyright());
		if (source.getRecordNum() != null) setting.setRecordNum(source.getRecordNum());
		if (source.getFooterEnabled() != null) setting.setFooterEnabled(source.getFooterEnabled());
		if (source.getFooterTagline() != null) setting.setFooterTagline(normalizeFooterTagline(source.getFooterTagline()));
		if (source.getFooterLinks() != null) setting.setFooterLinks(normalizeFooterLinks(source.getFooterLinks()));
		if (source.getFavicon() != null) setting.setFavicon(source.getFavicon());
		if (isNotBlank(source.getAmapKey())) setting.setAmapKey(source.getAmapKey());
		if (isNotBlank(source.getAmapSecurityJsCode())) setting.setAmapSecurityJsCode(source.getAmapSecurityJsCode());
		if (source.getCopyProtected() != null) setting.setCopyProtected(source.getCopyProtected());
		if (source.getWatermarkEnabled() != null) setting.setWatermarkEnabled(source.getWatermarkEnabled());
		if (isNotBlank(source.getWatermarkMode())) setting.setWatermarkMode(source.getWatermarkMode());
		if (isNotBlank(source.getCollaboratorAuthority())) setting.setCollaboratorAuthority(source.getCollaboratorAuthority().trim());
		if (source.getExportPassword() != null) setting.setExportPassword(source.getExportPassword().trim());
		if (source.getAnonymousCleanupEnabled() != null) setting.setAnonymousCleanupEnabled(source.getAnonymousCleanupEnabled());
		if (source.getAnonymousRetentionDays() != null) setting.setAnonymousRetentionDays(clampAnonymousRetentionDays(source.getAnonymousRetentionDays()));
		if (source.getAnonymousPurgeEnabled() != null) setting.setAnonymousPurgeEnabled(source.getAnonymousPurgeEnabled());
		if (source.getAnonymousPurgeDelayDays() != null) setting.setAnonymousPurgeDelayDays(clampAnonymousRetentionDays(source.getAnonymousPurgeDelayDays()));
		if (source.getUpdateCheckEnabled() != null) setting.setUpdateCheckEnabled(source.getUpdateCheckEnabled());
		if (source.getUpdateGithubRepo() != null) setting.setUpdateGithubRepo(trimToNull(source.getUpdateGithubRepo()));
		if (source.getUpdateApiBase() != null) setting.setUpdateApiBase(trimToNull(source.getUpdateApiBase()));
		if (source.getUpdateManifestUrl() != null) {
			String nextManifestUrl = trimToNull(source.getUpdateManifestUrl());
			if (!Objects.equals(nextManifestUrl, trimToNull(setting.getUpdateManifestUrl())) && !SecurityContextUtils.isAdmin()) {
				throw new AccessDeniedException("只有超级管理员可以修改自定义更新源地址");
			}
			setting.setUpdateManifestUrl(nextManifestUrl);
		}
		if (source.getUpdateDownloadMirrors() != null) {
			String nextMirrors = trimToNull(source.getUpdateDownloadMirrors());
			if (!Objects.equals(nextMirrors, trimToNull(setting.getUpdateDownloadMirrors())) && !SecurityContextUtils.isAdmin()) {
				throw new AccessDeniedException("只有超级管理员可以修改下载加速镜像");
			}
			setting.setUpdateDownloadMirrors(nextMirrors);
		}
		if (source.getUpdateCheckIntervalHours() != null) {
			setting.setUpdateCheckIntervalHours(Math.max(1, Math.min(168, source.getUpdateCheckIntervalHours())));
		}
		if (source.getAnswerPdfConcurrency() != null) {
			setting.setAnswerPdfConcurrency(Math.max(1, Math.min(2, source.getAnswerPdfConcurrency())));
		}
		if (source.getPauseAnswerPdfDuringExam() != null) setting.setPauseAnswerPdfDuringExam(source.getPauseAnswerPdfDuringExam());
		if (source.getFilePolicy() != null) setting.setFilePolicy(source.getFilePolicy());
		if (source.getSetupCompleted() != null) setting.setSetupCompleted(source.getSetupCompleted());
	}

	private static void mergeAiSettingSection(SysInfo target, SystemInfo.AiSetting source, boolean allowPrivateAiEndpoints) {
		SystemInfo.AiSetting aiSetting = target.getAiSetting();
		if (aiSetting == null) {
			aiSetting = new SystemInfo.AiSetting();
			target.setAiSetting(aiSetting);
		}
		if (source.getEnabled() != null) aiSetting.setEnabled(source.getEnabled());
		if (source.getProvider() != null) aiSetting.setProvider(source.getProvider().trim());
		if (source.getDisplayName() != null) aiSetting.setDisplayName(source.getDisplayName().trim());
		if (source.getModels() != null) aiSetting.setModels(source.getModels());
		if (source.getModelMeta() != null) aiSetting.setModelMeta(source.getModelMeta());
		if (source.getBaseUrl() != null) {
			String baseUrl = source.getBaseUrl().trim();
			if (isNotBlank(baseUrl) && !allowPrivateAiEndpoints) {
				OutboundUrlGuard.requireAiHttpUrl(baseUrl);
			}
			aiSetting.setBaseUrl(baseUrl);
		}
		if (source.getDefaultModel() != null) aiSetting.setDefaultModel(source.getDefaultModel());
		if (source.getSceneModels() != null) aiSetting.setSceneModels(source.getSceneModels());
		if (isNotBlank(source.getApiKey())) aiSetting.setApiKey(source.getApiKey());
		if (isNotBlank(source.getToken())) aiSetting.setToken(source.getToken());
		if (source.getPrompt() != null) aiSetting.setPrompt(source.getPrompt());
		if (source.getDailyTokenLimit() != null) aiSetting.setDailyTokenLimit(clampTokenLimit(source.getDailyTokenLimit()));
		if (source.getPerUserDailyLimit() != null) aiSetting.setPerUserDailyLimit(clampTokenLimit(source.getPerUserDailyLimit()));
		if (source.getMaxChatTurns() != null) aiSetting.setMaxChatTurns(Math.max(2, Math.min(100, source.getMaxChatTurns())));
		if (source.getMaxTurnChars() != null) aiSetting.setMaxTurnChars(Math.max(200, Math.min(20000, source.getMaxTurnChars())));
		if (source.getRateLimitPerMinute() != null) aiSetting.setRateLimitPerMinute(Math.max(1, Math.min(600, source.getRateLimitPerMinute())));
	}

	static String normalizeFooterTagline(String value) {
		String text = value == null ? "" : value.trim();
		return text.length() <= 120 ? text : text.substring(0, 120).trim();
	}

	static List<SystemInfo.SystemSetting.FooterLink> normalizeFooterLinks(List<SystemInfo.SystemSetting.FooterLink> links) {
		List<SystemInfo.SystemSetting.FooterLink> result = new ArrayList<>();
		for (SystemInfo.SystemSetting.FooterLink link : links) {
			if (result.size() >= 4) break;
			if (link == null) continue;
			String label = link.getLabel() == null ? "" : link.getLabel().trim();
			String url = link.getUrl() == null ? "" : link.getUrl().trim();
			if (!isNotBlank(label) || !isSafeFooterUrl(url)) continue;
			SystemInfo.SystemSetting.FooterLink item = new SystemInfo.SystemSetting.FooterLink();
			item.setLabel(label.length() <= 24 ? label : label.substring(0, 24).trim());
			item.setUrl(url.length() <= 500 ? url : url.substring(0, 500));
			result.add(item);
		}
		return result;
	}

	static boolean isSafeFooterUrl(String url) {
		if (url.startsWith("/")) return !url.startsWith("//");
		return url.startsWith("https://") || url.startsWith("http://");
	}

	static String resolveRoleCategory(Role role) {
		if (role != null && isNotBlank(role.getRoleCategory())) return role.getRoleCategory().trim().toLowerCase();
		if (role != null && ("student".equalsIgnoreCase(role.getCode()) || "xueyuan".equalsIgnoreCase(role.getCode()))) {
			return "student";
		}
		return "staff";
	}

	static String resolveRoleDataScope(Role role, String category) {
		if (role != null && isNotBlank(role.getDataScope())) return role.getDataScope().trim().toLowerCase();
		if (role != null && "admin".equalsIgnoreCase(role.getCode())) return "all";
		return "student".equals(category) ? "self" : "assigned";
	}

	static String normalizeRoleCategory(String input, Role existingRole, String code) {
		if ("admin".equalsIgnoreCase(code)) return "staff";
		String candidate = isNotBlank(input) ? input.trim().toLowerCase()
				: existingRole != null ? resolveRoleCategory(existingRole)
						: ("student".equalsIgnoreCase(code) || "xueyuan".equalsIgnoreCase(code)) ? "student" : "staff";
		if (!"staff".equals(candidate) && !"student".equals(candidate)) {
			throw new cn.surveyking.server.core.exception.ErrorCodeException(
					cn.surveyking.server.core.constant.ErrorCode.ValidationError, "无效的角色类别：" + candidate);
		}
		return candidate;
	}

	static String normalizeDataScope(String input, Role existingRole, String code, String category) {
		if ("admin".equalsIgnoreCase(code)) return "all";
		String candidate = isNotBlank(input) ? input.trim().toLowerCase()
				: existingRole != null ? resolveRoleDataScope(existingRole, category)
						: "student".equals(category) ? "self" : "assigned";
		if (!"all".equals(candidate) && !"assigned".equals(candidate) && !"self".equals(candidate)) {
			throw new cn.surveyking.server.core.exception.ErrorCodeException(
					cn.surveyking.server.core.constant.ErrorCode.ValidationError, "无效的数据范围：" + candidate);
		}
		return candidate;
	}

	static int dataScopeRank(String scope) {
		if ("all".equalsIgnoreCase(scope)) return 2;
		if ("assigned".equalsIgnoreCase(scope)) return 1;
		return 0;
	}

	static String widenDataScope(String current, String next) {
		if ("all".equals(current) || "all".equals(next)) return "all";
		if ("assigned".equals(current) || "assigned".equals(next)) return "assigned";
		return "self";
	}

}
