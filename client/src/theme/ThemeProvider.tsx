import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ConfigProvider } from 'antd';
import type { ReactNode } from 'react';
import {
  AVAILABLE_THEMES,
  buildThemeConfig,
  isThemeId,
} from './presets';
import type { ThemeId, ThemeMode, ThemePresetMeta } from './presets';

const THEME_STORAGE_KEY = 'xuri-ui-theme';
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

  const antdTheme = useMemo(() => buildThemeConfig(themeId, mode), [themeId, mode]);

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

  return (
    <ThemeContext.Provider value={value}>
      <ConfigProvider theme={antdTheme}>{children}</ConfigProvider>
    </ThemeContext.Provider>
  );
}
