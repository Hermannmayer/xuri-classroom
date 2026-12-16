import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import 'dayjs/locale/en';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export type SupportedLocale = string;
export type LocaleMessages = Record<string, string>;
export type TranslationParams = Record<string, string | number | boolean | null | undefined>;

export interface LocaleMeta {
  code: string;
  label: string;
  shortLabel: string;
  dayjsLocale?: string;
}

const STORAGE_KEY = 'sk-locale';
const DEFAULT_LOCALE = 'zh-CN';

const localeCatalog: Map<string, LocaleMeta> = new Map([
  ['zh-CN', { code: 'zh-CN', label: '简体中文', shortLabel: '中文', dayjsLocale: 'zh-cn' }],
  ['en-US', { code: 'en-US', label: 'English', shortLabel: 'EN', dayjsLocale: 'en' }],
]);

const registry: Record<string, LocaleMessages> = {
  'zh-CN': { ...(zhCN as LocaleMessages) },
  'en-US': { ...(enUS as LocaleMessages) },
};

const listeners = new Set<(next: string) => void>();

export function getRegisteredLocales(): LocaleMeta[] {
  return Array.from(localeCatalog.values());
}

export function normalizeLocale(input?: string | null): string {
  if (!input) return DEFAULT_LOCALE;
  const trimmed = input.trim();
  if (!trimmed) return DEFAULT_LOCALE;
  // 1. Exact case-insensitive match against registered locales
  const lower = trimmed.toLowerCase();
  for (const code of localeCatalog.keys()) {
    if (code.toLowerCase() === lower) return code;
  }
  // 2. Primary language subtag match (e.g. "en" -> "en-US", "ja" -> "ja-JP")
  const primary = lower.split(/[-_]/)[0];
  for (const code of localeCatalog.keys()) {
    if (code.toLowerCase().split(/[-_]/)[0] === primary) return code;
  }
  return DEFAULT_LOCALE;
}

function detectInitialLocale(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return normalizeLocale(stored);
  } catch {
    // Ignore storage access failures in restricted environments.
  }
  if (typeof navigator !== 'undefined' && navigator.language) {
    return normalizeLocale(navigator.language);
  }
  return DEFAULT_LOCALE;
}

function applyLocaleSideEffects(next: string): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
  }
  const meta = localeCatalog.get(next);
  dayjs.locale(meta?.dayjsLocale || next.toLowerCase());
}

let currentLocale: string = detectInitialLocale();
applyLocaleSideEffects(currentLocale);

export function getLocale(): string {
  return currentLocale;
}

export function setLocale(next: string): string {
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

export function subscribeLocale(listener: (next: string) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Register a brand-new language pack at runtime (or build-time bootstrap)
 * without modifying core i18n switch statements.
 */
export function registerLocale(meta: LocaleMeta, messages: LocaleMessages): void {
  localeCatalog.set(meta.code, meta);
  registry[meta.code] = { ...(registry[meta.code] || {}), ...messages };
  listeners.forEach((fn) => fn(currentLocale));
}

/**
 * Neutral Open-Core extension hook: allows Pro or external extensions
 * to merge additional localized messages for any locale code.
 */
export function registerLocaleMessages(locale: string, messages: LocaleMessages): void {
  const code = locale.trim();
  if (!code) return;
  if (!registry[code]) {
    registry[code] = {};
  }
  Object.assign(registry[code], messages);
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
    registry[DEFAULT_LOCALE]?.[id] ??
    resolvedFallback ??
    id;
  return interpolate(template, params);
}
