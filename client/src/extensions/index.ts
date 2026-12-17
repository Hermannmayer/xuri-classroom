// 前端中性扩展点统一出口。
export { ExtensionRegistry } from './registry';
export { default as ExtensionSlot } from './ExtensionSlot';
export { default as ExtensionRoot } from './ExtensionRoot';
export {
  default as ActionGuard,
  RuntimeGuardProvider,
  useRuntimeGuard,
  type ActionGuardProps,
  type ProtectedAccountRef,
  type RuntimeGuardValue,
} from './ActionGuard';
export {
  FeatureFlagProvider,
  useBrand,
  useEnabledFeatures,
  useFeature,
  DEFAULT_BRAND_META,
} from './FeatureFlagContext';
export type {
  BrandMeta,
  ExtensionMenu,
  ExtensionRoute,
  ExtensionSettingGroup,
  ExtensionSettingTab,
  ExtensionWrapper,
  XuriExtension,
} from './types';
export {
  getLocale,
  setLocale,
  getRegisteredLocales,
  registerLocale,
  registerLocaleMessages,
  t,
  type LocaleMeta,
  type LocaleMessages,
  type SupportedLocale,
} from '../i18n';
export { useI18n, registerAntdLocale } from '../i18n/I18nProvider';
