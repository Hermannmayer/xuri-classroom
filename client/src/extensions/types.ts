// 前端中性扩展点类型定义（路由、菜单、插槽与品牌元信息）。
import type { ComponentType } from 'react';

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
}

export interface ExtensionMenu {
  key: string;
  label: string;
  path: string;
  order?: number;
}

export interface XuriExtension {
  id: string;
  routes?: ExtensionRoute[];
  menus?: ExtensionMenu[];
  slots?: Record<string, ComponentType<Record<string, unknown>>>;
}
