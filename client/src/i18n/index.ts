import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import 'dayjs/locale/en';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export type SupportedLocale = 'zh-CN' | 'en-US';
export type LocaleMessages = Record<string, string>;
export type TranslationParams = Record<string, string | number | boolean | null | undefined>;

export const SUPPORTED_LOCALES: readonly SupportedLocale[] = ['zh-CN', 'en-US'] as const;

const STORAGE_KEY = 'sk-locale';

const registry: Record<SupportedLocale, LocaleMessages> = {
  'zh-CN': { ...(zhCN as LocaleMessages) },
  'en-US': { ...(enUS as LocaleMessages) },
};

const listeners = new Set<(next: SupportedLocale) => void>();

export function normalizeLocale(input?: string | null): SupportedLocale {
  if (!input) return 'zh-CN';
  const lowered = input.trim().toLowerCase();
  if (lowered.startsWith('en')) return 'en-US';
  return 'zh-CN';
}

function detectInitialLocale(): SupportedLocale {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return normalizeLocale(stored);
  } catch {
    // Ignore storage access failures in restricted environments.
  }
  if (typeof navigator !== 'undefined' && navigator.language) {
    return normalizeLocale(navigator.language);
  }
  return 'zh-CN';
}

function applyLocaleSideEffects(next: SupportedLocale): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
  }
  dayjs.locale(next === 'en-US' ? 'en' : 'zh-cn');
}

let currentLocale: SupportedLocale = detectInitialLocale();
applyLocaleSideEffects(currentLocale);

export function getLocale(): SupportedLocale {
  return currentLocale;
}

export function setLocale(next: string): SupportedLocale {
  const normalized = normalizeLocale(next);
  if (normalized === currentLocale) {
    applyLocaleSideEffects(normalized);
    return normalized;
  }
  currentLocale = normalized;
  try {
    localStorage.setItem(STORAGE_KEY, normalized);
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
  applyLocaleSideEffects(normalized);
  listeners.forEach((fn) => fn(normalized));
  return normalized;
}

export function subscribeLocale(listener: (next: SupportedLocale) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Neutral Open-Core extension hook: allows Pro or external extensions
 * to register additional localized messages without coupling OSS to Pro.
 */
export function registerLocaleMessages(locale: SupportedLocale, messages: LocaleMessages): void {
  const target = registry[normalizeLocale(locale)];
  Object.assign(target, messages);
  listeners.forEach((fn) => fn(currentLocale));
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const val = params[key];
    return val === undefined || val === null ? '' : String(val);
  });
}

/**
 * Translate a key using the active locale with optional interpolation params and fallback.
 * Backward compatible with legacy t(id, fallback) calls.
 */
export function t(
  id: string,
  paramsOrFallback?: TranslationParams | string,
  fallback?: string,
): string {
  const params = typeof paramsOrFallback === 'object' && paramsOrFallback !== null ? paramsOrFallback : undefined;
  const resolvedFallback = typeof paramsOrFallback === 'string' ? paramsOrFallback : fallback;
  const template =
    registry[currentLocale]?.[id] ??
    registry['zh-CN']?.[id] ??
    resolvedFallback ??
    id;
  return interpolate(template, params);
}
