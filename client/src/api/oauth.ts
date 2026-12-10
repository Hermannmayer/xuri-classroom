import { get, http, post } from './request';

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

/** 查询当前登录用户的第三方账号绑定列表 */
export const listOAuthBindings = () => get<OAuthBindingView[]>('/api/oauth/bindings');

/** 发起第三方账号绑定授权流程 */
export const startOAuthBind = (provider: string, redirect?: string) =>
  post<OAuthStartResponse>(`/api/oauth/bind/${encodeURIComponent(provider)}/start`, { redirect });

/** 解绑指定的第三方账号 */
export const unbindOAuth = (bindingId: string) =>
  http<void>('DELETE', `/api/oauth/bindings/${encodeURIComponent(bindingId)}`);
