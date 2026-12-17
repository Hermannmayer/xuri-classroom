// 系统能力开关与品牌元信息上下文，默认提供开源版署名。
import { createContext, useContext, type ReactNode } from 'react';
import type { BrandMeta } from './types';

export const DEFAULT_BRAND_META: BrandMeta = {
  appName: '旭日云课堂',
  titleSuffix: ' - 旭日云课堂',
  footerText: '旭日云课堂',
  showFooter: true,
  logoUrl: '',
};

interface FeatureFlagValue {
  enabledFeatures: string[];
  brandMeta: BrandMeta;
}

const FeatureFlagContext = createContext<FeatureFlagValue>({
  enabledFeatures: [],
  brandMeta: DEFAULT_BRAND_META,
});

export function FeatureFlagProvider({
  enabledFeatures = [],
  brandMeta = DEFAULT_BRAND_META,
  children,
}: {
  enabledFeatures?: string[];
  brandMeta?: BrandMeta;
  children: ReactNode;
}) {
  return (
    <FeatureFlagContext.Provider value={{ enabledFeatures, brandMeta }}>
      {children}
    </FeatureFlagContext.Provider>
  );
}

/** 读取当前后端已启用的所有能力特性列表（用于菜单/设置页动态门禁）。 */
export function useEnabledFeatures(): string[] {
  return useContext(FeatureFlagContext).enabledFeatures;
}

/** 判断指定能力开关是否启用。 */
export function useFeature(key: string): boolean {
  const { enabledFeatures } = useContext(FeatureFlagContext);
  return enabledFeatures.includes(key);
}

/** 读取当前品牌元信息。 */
export function useBrand(): BrandMeta {
  return useContext(FeatureFlagContext).brandMeta;
}
