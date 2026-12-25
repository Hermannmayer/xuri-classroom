// 前端中性扩展点类型定义（路由、菜单、系统设置页签、插槽、根包装器与品牌元信息）。
import type { ComponentType, ReactNode } from 'react';

export interface BrandMeta {
  appName: string;
  titleSuffix: string;
  footerText: string;
  showFooter: boolean;
  logoUrl?: string;
}

export interface ExtensionRoute {
  path: string;
  element: ComponentType;
  perm?: string | string[];
  requireTeacher?: boolean;
  /** 可选：依赖的商业/特性开关（来自 /api/system capabilities.features） */
  feature?: string;
}

export interface ExtensionMobileTab {
  enabled?: boolean;
  label?: string;
  labelKey?: string;
  iconKey?: 'video' | 'calendar' | 'book' | 'app';
  order?: number;
  role?: 'student' | 'teacher' | 'all';
}

export interface ExtensionMenu {
  key: string;
  label: string;
  labelKey?: string;
  path: string;
  order?: number;
  section?: 'root' | 'teaching' | 'system';
  perm?: string | string[];
  /** 可选：仅当指定特性在当前授权中启用时显示该菜单 */
  feature?: string;
  /** 可选：声明移动端底栏 Tab 入口 */
  mobileTab?: ExtensionMobileTab;
}

export type ExtensionSettingGroup = 'brand' | 'security' | 'storage' | 'business' | 'ops';

export interface ExtensionSettingSectionItem {
  id: string;
  label: string;
  keywords?: string[];
}

export interface ExtensionSettingTab {
  key: string;
  label: string;
  group: ExtensionSettingGroup;
  order?: number;
  perm?: string | string[];
  description?: string;
  keywords?: string[];
  sectionItems?: ExtensionSettingSectionItem[];
  /** 可选：仅当指定特性在当前授权中启用时显示该设置项 */
  feature?: string;
  element: ComponentType<{ canUpdate?: boolean; onDirtyChange?: (dirty: boolean) => void }>;
}

export type ExtensionWrapper = ComponentType<{ children: ReactNode }>;

export interface XuriExtension {
  id: string;
  routes?: ExtensionRoute[];
  menus?: ExtensionMenu[];
  settingTabs?: ExtensionSettingTab[];
  slots?: Record<string, ComponentType<Record<string, unknown>>>;
  wrappers?: ExtensionWrapper[];
}
