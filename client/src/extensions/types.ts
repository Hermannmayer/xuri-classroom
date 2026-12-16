// 前端中性扩展点类型定义（路由、菜单、插槽、根包装器与品牌元信息）。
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
}

export interface ExtensionMenu {
  key: string;
  label: string;
  labelKey?: string;
  path: string;
  order?: number;
  section?: 'root' | 'teaching' | 'system';
  perm?: string | string[];
}

export type ExtensionWrapper = ComponentType<{ children: ReactNode }>;

export interface XuriExtension {
  id: string;
  routes?: ExtensionRoute[];
  menus?: ExtensionMenu[];
  slots?: Record<string, ComponentType<Record<string, unknown>>>;
  wrappers?: ExtensionWrapper[];
}
