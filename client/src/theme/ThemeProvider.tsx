import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ConfigProvider } from 'antd';
import { StyleProvider, legacyLogicalPropertiesTransformer } from '@ant-design/cssinjs';
import type { ReactNode } from 'react';
import {
  AVAILABLE_THEMES,
  buildThemeConfig,
  isThemeId,
} from './presets';
import type { ThemeId, ThemeMode, ThemePresetMeta } from './presets';

const THEME_STORAGE_KEY = 'xuri-ui-theme';

/** 信创旧内核（Chromium 78-87）或旧版 Safari 不支持 :where() / CSS 逻辑属性时，自动降级 AntD 样式注入 */
const NEEDS_LEGACY_CSSINJS = (() => {
  try {
    if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return true;
    return !CSS.supports('selector(:where(a))') || !CSS.supports('margin-inline', '1px');
  } catch {
    return true;
  }
})();
const LEGACY_TRANSFORMERS = [legacyLogicalPropertiesTransformer];
const MODE_STORAGE_KEY = 'sk-theme';

function readThemeId(): ThemeId {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(saved) ? saved : 'blueprint';
  } catch {
    return 'blueprint';
  }
}

function readMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(MODE_STORAGE_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function applyThemeAttributes(themeId: ThemeId, mode: ThemeMode) {
  document.documentElement.dataset.theme = themeId;
  document.documentElement.dataset.mode = mode;
}

// Synchronize initial attributes before first paint to avoid theme flash.
applyThemeAttributes(readThemeId(), readMode());

export interface ThemeContextValue {
  themeId: ThemeId;
  setThemeId: (next: ThemeId) => void;
  availableThemes: readonly ThemePresetMeta[];
  mode: ThemeMode;
  setMode: (next: ThemeMode) => void;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  themeId: 'blueprint',
  setThemeId: () => undefined,
  availableThemes: AVAILABLE_THEMES,
  mode: 'light',
  setMode: () => undefined,
  toggle: () => undefined,
});

/** Primary hook for theme preset & color mode management */
export function useTheme() {
  return useContext(ThemeContext);
}

/** Legacy hook preserved for existing light/dark toggle callers */
export function useThemeMode() {
  const { mode, setMode, toggle } = useContext(ThemeContext);
  return { mode, setMode, toggle };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themeId, setThemeIdState] = useState<ThemeId>(readThemeId);
  const [mode, setModeState] = useState<ThemeMode>(readMode);
  const [brandPrimary, setBrandPrimary] = useState<string>(
    () => document.documentElement.dataset.brandPrimary || '',
  );

  useEffect(() => {
    const onPrimary = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      setBrandPrimary(typeof detail === 'string' ? detail : '');
    };
    window.addEventListener('sk-brand-primary-updated', onPrimary);
    return () => window.removeEventListener('sk-brand-primary-updated', onPrimary);
  }, []);

  useEffect(() => {
    applyThemeAttributes(themeId, mode);
  }, [themeId, mode]);

  const setThemeId = useCallback((next: ThemeId) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
    document.documentElement.dataset.theme = next;
    setThemeIdState(next);
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    try {
      localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
    document.documentElement.dataset.mode = next;
    setModeState(next);
  }, []);

  const toggle = useCallback(() => {
    setMode(mode === 'dark' ? 'light' : 'dark');
  }, [mode, setMode]);

  const antdTheme = useMemo(() => {
    const base = buildThemeConfig(themeId, mode);
    if (brandPrimary && /^#[0-9a-fA-F]{6}$/.test(brandPrimary)) {
      return {
        ...base,
        token: {
          ...base.token,
          colorPrimary: brandPrimary,
        },
      };
    }
    return base;
  }, [themeId, mode, brandPrimary]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeId,
      setThemeId,
      availableThemes: AVAILABLE_THEMES,
      mode,
      setMode,
      toggle,
    }),
    [themeId, setThemeId, mode, setMode, toggle],
  );

  const content = <ConfigProvider theme={antdTheme}>{children}</ConfigProvider>;

  return (
    <ThemeContext.Provider value={value}>
      {NEEDS_LEGACY_CSSINJS ? (
        <StyleProvider hashPriority="high" transformers={LEGACY_TRANSFORMERS}>
          {content}
        </StyleProvider>
      ) : (
        content
      )}
    </ThemeContext.Provider>
  );
}
