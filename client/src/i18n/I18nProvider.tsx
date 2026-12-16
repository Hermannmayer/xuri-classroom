import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ConfigProvider } from 'antd';
import type { Locale as AntdLocale } from 'antd/es/locale';
import zhCN from 'antd/locale/zh_CN';
import enUS from 'antd/locale/en_US';
import {
  getLocale,
  getRegisteredLocales,
  setLocale as setGlobalLocale,
  subscribeLocale,
  t as translate,
  type LocaleMeta,
  type SupportedLocale,
  type TranslationParams,
} from './index';

const antdLocaleRegistry: Record<string, AntdLocale> = {
  'zh-CN': zhCN,
  'en-US': enUS,
};

/** Register an Ant Design locale pack for a newly added language code. */
export function registerAntdLocale(code: string, antdLocale: AntdLocale): void {
  antdLocaleRegistry[code] = antdLocale;
}

export interface I18nContextValue {
  locale: SupportedLocale;
  setLocale: (next: string) => SupportedLocale;
  toggleLocale: () => SupportedLocale;
  t: (id: string, paramsOrFallback?: TranslationParams | string, fallback?: string) => string;
  supportedLocales: LocaleMeta[];
}

const I18nContext = createContext<I18nContextValue>({
  locale: getLocale(),
  setLocale: setGlobalLocale,
  toggleLocale: () => {
    const list = getRegisteredLocales();
    const curIdx = list.findIndex((item) => item.code === getLocale());
    const next = list[(curIdx + 1) % list.length]?.code || 'zh-CN';
    return setGlobalLocale(next);
  },
  t: translate,
  supportedLocales: getRegisteredLocales(),
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<SupportedLocale>(() => getLocale());
  const [version, setVersion] = useState(0);

  useEffect(() => {
    return subscribeLocale((next) => {
      setLocaleState(next);
      setVersion((v) => v + 1);
    });
  }, []);

  const setLocale = useCallback((next: string) => setGlobalLocale(next), []);
  const toggleLocale = useCallback(() => {
    const list = getRegisteredLocales();
    const curIdx = list.findIndex((item) => item.code === locale);
    const next = list[(curIdx + 1) % list.length]?.code || 'zh-CN';
    return setGlobalLocale(next);
  }, [locale]);

  const boundT = useCallback(
    (id: string, paramsOrFallback?: TranslationParams | string, fallback?: string) =>
      translate(id, paramsOrFallback, fallback),
    // Depend on locale & registry version so consumers re-render on switch or dynamic registration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locale, version],
  );

  const supportedLocales = useMemo(() => getRegisteredLocales(), [version]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      t: boundT,
      supportedLocales,
    }),
    [locale, setLocale, toggleLocale, boundT, supportedLocales],
  );

  const antdLocale = antdLocaleRegistry[locale] ?? enUS;

  return (
    <I18nContext.Provider value={value}>
      <ConfigProvider locale={antdLocale}>{children}</ConfigProvider>
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
