// 全局前端扩展单例注册表。
import type { ComponentType } from 'react';
import type {
  ExtensionMenu,
  ExtensionRoute,
  ExtensionSettingTab,
  ExtensionWrapper,
  XuriExtension,
} from './types';

class ExtensionRegistryImpl {
  private readonly extensions = new Map<string, XuriExtension>();

  registerExtension(ext: XuriExtension): void {
    this.extensions.set(ext.id, ext);
  }

  getRoutes(): ExtensionRoute[] {
    const out: ExtensionRoute[] = [];
    for (const ext of this.extensions.values()) {
      if (ext.routes?.length) out.push(...ext.routes);
    }
    return out;
  }

  getMenus(): ExtensionMenu[] {
    const out: ExtensionMenu[] = [];
    for (const ext of this.extensions.values()) {
      if (ext.menus?.length) out.push(...ext.menus);
    }
    return out.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  }

  getSettingTabs(): ExtensionSettingTab[] {
    const out: ExtensionSettingTab[] = [];
    for (const ext of this.extensions.values()) {
      if (ext.settingTabs?.length) out.push(...ext.settingTabs);
    }
    return out.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  }

  getSlotComponents(slotName: string): ComponentType<Record<string, unknown>>[] {
    const out: ComponentType<Record<string, unknown>>[] = [];
    for (const ext of this.extensions.values()) {
      const comp = ext.slots?.[slotName];
      if (comp) out.push(comp);
    }
    return out;
  }

  getWrappers(): ExtensionWrapper[] {
    const out: ExtensionWrapper[] = [];
    for (const ext of this.extensions.values()) {
      if (ext.wrappers?.length) out.push(...ext.wrappers);
    }
    return out;
  }
}

export const ExtensionRegistry = new ExtensionRegistryImpl();
