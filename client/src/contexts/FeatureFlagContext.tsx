// 前端特性开关上下文：启动时拉取 /api/public/features，提供 useFeatureFlag 与 FeatureGate 组件。
import React, { createContext, useContext, useEffect, useState } from 'react';

export type FeatureFlags = Record<string, boolean>;

const DEFAULT_FLAGS: FeatureFlags = {
  ai: true,
  schedule: true,
  advancedReport: true,
  whiteLabel: true,
};

interface FeatureFlagContextValue {
  flags: FeatureFlags;
  loaded: boolean;
  isEnabled: (key: string) => boolean;
}

const FeatureFlagContext = createContext<FeatureFlagContextValue>({
  flags: DEFAULT_FLAGS,
  loaded: false,
  isEnabled: () => true,
});

export function FeatureFlagProvider({ children }: { children: React.ReactNode }) {
  const [flags, setFlags] = useState<FeatureFlags>(DEFAULT_FLAGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch('/api/public/features')
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { data?: FeatureFlags } | FeatureFlags | null) => {
        if (!active || !body) return;
        const next = (body as { data?: FeatureFlags }).data ?? (body as FeatureFlags);
        if (next && typeof next === 'object') {
          setFlags((prev) => ({ ...prev, ...next }));
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const isEnabled = (key: string) => flags[key] !== false;

  return (
    <FeatureFlagContext.Provider value={{ flags, loaded, isEnabled }}>
      {children}
    </FeatureFlagContext.Provider>
  );
}

export function useFeatureFlags() {
  return useContext(FeatureFlagContext);
}

export function useFeatureFlag(key: string): boolean {
  const { isEnabled } = useContext(FeatureFlagContext);
  return isEnabled(key);
}

export function FeatureGate({
  feature,
  fallback = null,
  children,
}: {
  feature: string;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}) {
  const enabled = useFeatureFlag(feature);
  return <>{enabled ? children : fallback}</>;
}
