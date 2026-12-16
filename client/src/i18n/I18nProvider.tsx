import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import enUS from 'antd/locale/en_US';
import {
  getLocale,
  setLocale as setGlobalLocale,
  subscribeLocale,
  SUPPORTED_LOCALES,
  t as translate,
  type SupportedLocale,
  type TranslationParams,
} from './index';

export interface I18nContextValue {
  locale: SupportedLocale;
  setLocale: (next: string) => SupportedLocale;
  toggleLocale: () => SupportedLocale;
  t: (id: string, paramsOrFallback?: TranslationParams | string, fallback?: string) => string;
  supportedLocales: readonly SupportedLocale[];
}

const I18nContext = createContext<I18nContextValue>({
  locale: getLocale(),
  setLocale: setGlobalLocale,
  toggleLocale: () => setGlobalLocale(getLocale() === 'zh-CN' ? 'en-US' : 'zh-CN'),
  t: translate,
  supportedLocales: SUPPORTED_LOCALES,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<SupportedLocale>(() => getLocale());
  const [, setVersion] = useState(0);

  useEffect(() => {
    return subscribeLocale((next) => {
      setLocaleState(next);
      setVersion((v) => v + 1);
    });
  }, []);

  const setLocale = useCallback((next: string) => setGlobalLocale(next), []);
  const toggleLocale = useCallback(
    () => setGlobalLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN'),
    [locale],
  );

  const boundT = useCallback(
    (id: string, paramsOrFallback?: TranslationParams | string, fallback?: string) =>
      translate(id, paramsOrFallback, fallback),
    // Depend on locale so memoized consumers re-evaluate on switch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      t: boundT,
      supportedLocales: SUPPORTED_LOCALES,
    }),
    [locale, setLocale, toggleLocale, boundT],
  );

  const antdLocale = locale === 'en-US' ? enUS : zhCN;

  return (
    <I18nContext.Provider value={value}>
      <ConfigProvider locale={antdLocale}>{children}</ConfigProvider>
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
