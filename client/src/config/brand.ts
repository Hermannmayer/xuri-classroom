// 站点白标配置收口：统一从系统信息读取站点名称、Logo、主色与页脚文案，集中维护默认兜底值。
import type { SystemInfo } from '../api';

export const DEFAULT_BRAND_NAME = '旭日云课堂';

export function getBrandName(system?: Pick<SystemInfo, 'name'> | null): string {
  const name = system?.name?.trim();
  return name || DEFAULT_BRAND_NAME;
}

export function getBrandLogo(system?: Pick<SystemInfo, 'avatar' | 'setting'> | null): string | undefined {
  return system?.setting?.favicon || system?.avatar || undefined;
}
