import { appMessage as message } from '../utils/antdFeedback';
import { getLocale, t } from '../i18n';

export const RESTRICTED_OPERATION_CODE = 40301;

export interface ApiResponse<T = unknown> {
  code: number;
  message?: string;
  data: T;
}

export class ApiError extends Error {
  code: number;
  isRestricted: boolean;
  constructor(code: number, msg?: string) {
    super(msg || t('errors.requestFailed', { code }, `请求失败 (${code})`));
    this.name = 'ApiError';
    this.code = code;
    this.isRestricted = code === RESTRICTED_OPERATION_CODE;
  }
}

export function isRestrictedOperationError(err: unknown): err is ApiError {
  return err instanceof ApiError && err.isRestricted;
}

export function isAbortError(err: unknown): boolean {
  return (err instanceof ApiError && err.code === -2) || (err instanceof DOMException && err.name === 'AbortError');
}

export function isUnauthorizedCode(code: number): boolean {
  return code === 401 || (code >= 40100 && code < 40200);
}

/** 统一接口错误提示：取消请求静默，受限操作（40301）走温和的橙色 warning，其余走 error */
export function notifyApiError(err: unknown, fallback = t('common.operationFailed', '操作失败')): void {
  if (isAbortError(err)) return;
  const msg = err instanceof Error && err.message ? err.message : fallback;
  if (isRestrictedOperationError(err)) {
    message.warning(msg);
    return;
  }
  message.error(msg);
}

// 未登录跳转由上层注册，避免 request 直接依赖 router
let onUnauthorized = () => {
  if (!location.pathname.startsWith('/user/')) {
    location.replace('/user/login');
  }
};
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

export function triggerUnauthorized() {
  onUnauthorized();
}

const CHINESE = /[\u4e00-\u9fa5]/;

const INTERNAL_ERROR = /exception|sql|stack\s*trace|caused by|syntaxerror|at\s+[\w$.]+\s*\(/i;

const RAW_STACK_TRACE = /stack\s*trace|caused by|\bat\s+[\w$.]+\s*\(/i;

const TRACE_OR_ACTIONABLE_HINT = /编号\s*[A-Za-z0-9_-]+|traceId|数据库|升级数据库|检查并升级|重启服务/i;

function isUserFacingBackendMessage(msg?: string): boolean {
  if (!msg || INTERNAL_ERROR.test(msg)) return false;
  if (getLocale() !== 'zh-CN') {
    return /\p{L}/u.test(msg);
  }
  return CHINESE.test(msg);
}

/** 把后端 code/message 归一成面向当前语言的可读提示 */
export function humanizeApiError(code: number, backendMessage?: string): string {
  const trimmed = backendMessage?.trim();
  if (code === RESTRICTED_OPERATION_CODE) {
    return trimmed || t('errors.restricted', '当前环境已锁定该操作');
  }
  if (code === 40103) {
    return trimmed && isUserFacingBackendMessage(trimmed)
      ? trimmed
      : t('errors.accountDisabled', '账号已被停用或暂不可用，请联系管理员');
  }
  if (isUnauthorizedCode(code)) {
    if (trimmed && isUserFacingBackendMessage(trimmed)) {
      return trimmed;
    }
    if (code === 40101) return t('errors.loginRequired', '请先登录后再操作');
    if (code === 40104) return t('errors.tokenInvalid', '登录凭证已失效，请重新登录');
    return t('errors.sessionExpired', '登录已过期，请重新登录');
  }
  if (code === 403 || (code >= 40302 && code <= 40399)) {
    if (trimmed && isUserFacingBackendMessage(trimmed)) {
      return trimmed;
    }
    return t('errors.forbidden', '没有权限执行该操作（如为导出，请检查导出密码）');
  }
  if (code === -1) return trimmed || t('errors.network', '无法连接后端服务，请确认后端已启动');
  if (trimmed && TRACE_OR_ACTIONABLE_HINT.test(trimmed) && !RAW_STACK_TRACE.test(trimmed)) {
    return trimmed;
  }
  if (trimmed && isUserFacingBackendMessage(trimmed)) {
    return trimmed;
  }
  const fallbackByCode: Record<number, string> = {
    40001: t('errors.40001'),
    40002: t('errors.40002'),
    40003: t('errors.40003'),
    40004: t('errors.40004'),
    40005: t('errors.40005'),
    40006: t('errors.40006'),
    405: t('errors.405'),
    40901: t('errors.40901'),
    40902: t('errors.40902'),
    40903: t('errors.40903'),
    40904: t('errors.40904'),
    41301: t('errors.41301'),
    415: t('errors.415'),
    4290: t('errors.429'),
    42901: t('errors.429'),
    50301: t('errors.50301'),
  };
  if (fallbackByCode[code]) {
    return fallbackByCode[code];
  }
  if (code === 500 || (code >= 5000 && code < 6000) || (code >= 50000 && code < 60000)) {
    const traceMatch = trimmed?.match(/编号\s*[A-Za-z0-9_-]+|traceId\s*[=:]\s*[A-Za-z0-9_-]+/i);
    if (traceMatch) {
      return t('errors.internalWithTrace', { trace: traceMatch[0] }, `服务器内部错误（${traceMatch[0]}），请稍后重试`);
    }
    return t('errors.internal', '服务器内部错误，请稍后重试');
  }
  return t('errors.unknownCode', { code }, `操作失败（${code}）`);
}

function qs(params?: Record<string, unknown>): string {
  if (!params) return '';
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === '') continue;
    sp.append(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/** 没有可用 JSON body 时的兜底：按 HTTP 状态归纳成 ApiError */
function statusError(status: number, url: string): ApiError {
  if (status === 401) {
    onUnauthorized();
    return new ApiError(401, humanizeApiError(401));
  }
  if (status === 403) return new ApiError(403, humanizeApiError(403));
  if (status === 404) return new ApiError(404, t('errors.404', { url }));
  if (status === 405) return new ApiError(405, t('errors.405'));
  if (status === 413) return new ApiError(41301, t('errors.41301'));
  if (status === 415) return new ApiError(415, t('errors.415'));
  if (status === 429) return new ApiError(4290, t('errors.429'));
  if (status === 502 || status === 503) {
    return new ApiError(status, t('errors.502', { status }));
  }
  if (status === 504) {
    return new ApiError(504, t('errors.504'));
  }
  if (status >= 500) return new ApiError(status, t('errors.5xx', { status, url }));
  if (status >= 400) return new ApiError(status, humanizeApiError(status));
  return new ApiError(-1, t('errors.nonJson', { url }));
}

/** 后端契约：**HTTP 状态码与 body.code 对齐**（S3-7 起） */
export async function http<T>(method: string, url: string, data?: unknown, options?: { signal?: AbortSignal }): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Language': getLocale(),
  };
  let body: BodyInit | undefined;
  let full = url;

  if (method === 'GET' || method === 'DELETE') {
    full += qs(data as Record<string, unknown>);
  } else if (data instanceof FormData) {
    body = data;
  } else if (data !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(data);
  }

  let res: Response;
  try {
    res = await fetch(full, { method, headers, body, credentials: 'include', signal: options?.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(-2, t('errors.aborted', '已停止生成'));
    }
    throw new ApiError(-1, t('errors.network', '无法连接后端服务，请确认后端已启动'));
  }


  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw statusError(res.status, url);
  }

  let json: ApiResponse<T> | undefined;
  try {
    json = (await res.json()) as ApiResponse<T>;
  } catch {

    throw statusError(res.status, url);
  }
  if (!json || typeof json.code !== 'number') {
    throw statusError(res.status, url);
  }
  if (json.code === 200) {
    return json.data;
  }
  if (isUnauthorizedCode(json.code)) {
    onUnauthorized();
    throw new ApiError(json.code, humanizeApiError(json.code, json.message));
  }
  if (json.code === 403) {
    throw new ApiError(403, humanizeApiError(403, json.message));
  }
  if (json.code === RESTRICTED_OPERATION_CODE) {
    throw new ApiError(RESTRICTED_OPERATION_CODE, humanizeApiError(RESTRICTED_OPERATION_CODE, json.message));
  }
  throw new ApiError(json.code, humanizeApiError(json.code, json.message));
}

export const get = <T>(url: string, params?: Record<string, unknown>, options?: { signal?: AbortSignal }) =>
  http<T>('GET', url, params, options);
export const post = <T>(url: string, data?: unknown, options?: { signal?: AbortSignal }) =>
  http<T>('POST', url, data, options);

export interface PaginationResponse<T> {
  total: number;
  list: T[];
  current?: number;
  pageSize?: number;
}

export interface PageResult<T> {
  current: number;
  pageSize: number;
  total: number;
  data: T[];
}

export async function getWithPagination<T>(
  url: string,
  params: Record<string, unknown> = {},
  options?: { signal?: AbortSignal },
): Promise<PageResult<T>> {
  const current = Number(params.current ?? 1);
  const pageSize = Number(params.pageSize ?? 10);
  const res = await get<PaginationResponse<T>>(url, { ...params, current, pageSize }, options);
  return { current, pageSize, total: res?.total ?? 0, data: res?.list ?? [] };
}

function fileNameFromDisposition(cd: string, fallback: string): string {
  const star = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(cd);
  const plain = /filename="?([^";]+)"?/i.exec(cd);
  const raw = star?.[1] ?? plain?.[1];
  if (!raw) return fallback;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** 下载文件 */
export async function download(
  url: string,
  params?: Record<string, unknown>,
  fallbackName = 'download',
): Promise<void> {
  const res = await fetch(url + qs(params), { credentials: 'include' });
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const json = (await res.json().catch(() => undefined)) as ApiResponse | undefined;
    const code = json?.code ?? res.status;
    if (isUnauthorizedCode(code)) onUnauthorized();
    throw new ApiError(code, humanizeApiError(code, json?.message));
  }
  if (!res.ok) throw new ApiError(res.status, `下载失败（HTTP ${res.status}）`);
  const blob = await res.blob();
  const name = fileNameFromDisposition(res.headers.get('content-disposition') || '', fallbackName);
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();

  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
