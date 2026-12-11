/** 第三方登录、账号绑定、补全注册与管理员配置 API */
import { get, http, post } from './request';

export type OAuthProviderKey = 'wechat' | 'wecom' | 'dingtalk' | 'qq' | 'feishu';

export interface OAuthBindingView {
  id: string;
  provider: string;
  channel: string;
  coversWeb: boolean;
  coversOfficial: boolean;
}

export interface OAuthStartResponse {
  mode: string;
  authorizationUrl?: string;
  qr?: {
    appId?: string;
    scope?: string;
    redirectUri?: string;
    state?: string;
  };
}

export interface OAuthRegistrationView {
  name?: string;
  username?: string;
}

export interface OAuthRegistrationResult {
  redirectUrl?: string;
}

export interface OAuthAppClientView {
  enabled?: boolean;
  appId?: string;
  secretConfigured?: boolean;
}

export interface OAuthWecomClientView {
  enabled?: boolean;
  corpId?: string;
  agentId?: string;
  secretConfigured?: boolean;
}

export interface OAuthSettingView {
  publicBaseUrl?: string;
  wechatWeb?: OAuthAppClientView;
  wechatOfficial?: OAuthAppClientView;
  wecom?: OAuthWecomClientView;
  dingtalk?: OAuthAppClientView;
  qq?: OAuthAppClientView;
  feishu?: OAuthAppClientView;
}

export interface OAuthAppClientRequest {
  enabled?: boolean;
  appId?: string;
  appSecret?: string;
  clearSecret?: boolean;
}

export interface OAuthWecomClientRequest {
  enabled?: boolean;
  corpId?: string;
  agentId?: string;
  secret?: string;
  clearSecret?: boolean;
}

export interface OAuthSettingRequest {
  publicBaseUrl?: string;
  wechatWeb?: OAuthAppClientRequest;
  wechatOfficial?: OAuthAppClientRequest;
  wecom?: OAuthWecomClientRequest;
  dingtalk?: OAuthAppClientRequest;
  qq?: OAuthAppClientRequest;
  feishu?: OAuthAppClientRequest;
}

export const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  invalid_state: '授权请求已过期或无效，请重新发起',
  access_denied: '已取消第三方授权',
  session_expired: '登录状态已过期，请重新登录后再试',
  not_bound: '该第三方账号尚未绑定系统账号，请先用账号密码登录后在个人设置中绑定',
  user_disabled: '当前系统账号已停用或待审核',
  identity_conflict: '该第三方账号已绑定其他系统用户',
  already_bound: '当前用户已绑定过该平台账号',
  invalid_identity: '未能获取有效的第三方账号标识',
  provider_error: '第三方登录服务暂时不可用，请检查平台配置或稍后重试',
};

/** 格式化后端返回的第三方授权错误码 */
export function formatOAuthError(code?: string | null): string {
  if (!code) return '第三方授权失败，请重试';
  if (code.startsWith('wechat_error_')) {
    return `微信授权失败（错误码 ${code.replace('wechat_error_', '')}），请检查公众号或网站应用配置`;
  }
  return OAUTH_ERROR_MESSAGES[code] || '第三方授权失败，请重试';
}

/** 发起第三方登录授权流程 */
export const startOAuthLogin = (provider: string, redirect?: string) =>
  post<OAuthStartResponse>(`/api/public/oauth/login/${encodeURIComponent(provider)}/start`, { redirect });

/** 查询当前登录用户的第三方账号绑定列表 */
export const listOAuthBindings = () => get<OAuthBindingView[]>('/api/oauth/bindings');

/** 发起第三方账号绑定授权流程 */
export const startOAuthBind = (provider: string, redirect?: string) =>
  post<OAuthStartResponse>(`/api/oauth/bind/${encodeURIComponent(provider)}/start`, { redirect });

/** 解绑指定的第三方账号 */
export const unbindOAuth = (bindingId: string) =>
  http<void>('DELETE', `/api/oauth/bindings/${encodeURIComponent(bindingId)}`);

/** 读取第三方首次登录补全注册的预填信息 */
export const getOAuthRegistration = (ticket: string) =>
  get<OAuthRegistrationView>(`/api/public/oauth/register/${encodeURIComponent(ticket)}`);

/** 提交第三方首次登录补全注册表单 */
export const completeOAuthRegistration = (
  ticket: string,
  data: { deptId: string; username: string; phone: string; password: string; name: string },
) => post<OAuthRegistrationResult>(`/api/public/oauth/register/${encodeURIComponent(ticket)}`, data);

/** 获取系统第三方登录配置（仅管理员） */
export const getOAuthSetting = () => get<OAuthSettingView>('/api/system/oauthSetting');

/** 保存系统第三方登录配置（仅管理员） */
export const saveOAuthSetting = (data: OAuthSettingRequest) => post<void>('/api/system/oauthSetting', data);

/** 校验系统第三方登录回调地址与凭证完整性（仅管理员） */
export const testOAuthSetting = (data?: OAuthSettingRequest) =>
  post<{ ok: boolean; issues: string[]; message: string }>('/api/system/oauthSetting/test', data ?? {});

/** 发起公开问卷仅微信作答授权 */
export const startSurveyWechatOAuth = (projectId: string, redirect?: string) =>
  post<OAuthStartResponse>('/api/public/oauth/survey/wechat/start', { projectId, redirect });
