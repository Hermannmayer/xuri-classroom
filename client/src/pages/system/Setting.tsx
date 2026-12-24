// 统一系统设置中心：4 组扁平直达菜单（无二级套娃）+ 顶部实时搜索与锚点高亮定位。
import { appModal } from '../../utils/antdFeedback';
import { getSystem } from '../../api';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Card, Empty, Input, Spin, Tabs, type InputRef } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { useSearchParams } from 'react-router-dom';
import { can, loadAuthorities } from '../../auth/permissions';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import { useIsMobile } from '../../hooks/useIsMobile';
import { ExtensionRegistry } from '../../extensions/registry';
import { useEnabledFeatures } from '../../extensions/FeatureFlagContext';
import type { ExtensionSettingGroup, ExtensionSettingTab } from '../../extensions/types';
import { buildSettingSearchEntries } from './settings/settingRegistry';

const SettingBasicTab = lazy(() => import('./settings/SettingBasicTab'));
const SettingAccessTab = lazy(() => import('./settings/SettingAccessTab'));
const OAuthSettingPanel = lazy(() => import('./OAuthSettingPanel'));
const SettingProtectionTab = lazy(() => import('./settings/SettingProtectionTab'));
const SettingStorageTab = lazy(() => import('./settings/SettingStorageTab'));
const SettingAiTab = lazy(() => import('./settings/SettingAiTab'));
const SettingSystemTab = lazy(() => import('./settings/SettingSystemTab'));
const SettingBackupTab = lazy(() => import('./settings/SettingBackupTab'));

type SettingGroupKey = 'brand' | 'security' | 'storage' | 'ops';

interface FlatSettingItem {
  key: string;
  label: string;
  group: SettingGroupKey;
  order: number;
  render: () => ReactNode;
}

const GROUP_META: Array<{ key: SettingGroupKey; title: string }> = [
  { key: 'brand', title: '品牌与站点' },
  { key: 'security', title: '账号与安全' },
  { key: 'storage', title: '存储与教学' },
  { key: 'ops', title: '运维与授权' },
];

const LEGACY_TAB_ALIAS: Record<string, string> = {
  privacy: 'basic',
  anonymous: 'access',
  content: 'protection',
  export: 'protection',
  update: 'system',
  token: 'system',
  whitelabel: 'white-label',
  'nav-brand': 'basic',
  'nav-security': 'access',
  'nav-business': 'protection',
  'nav-ops': 'system',
  'nav-backup': 'backup',
};

function mapExtensionGroup(group: ExtensionSettingGroup): SettingGroupKey {
  if (group === 'brand') return 'brand';
  if (group === 'security') return 'security';
  if (group === 'storage' || group === 'business') return 'storage';
  return 'ops';
}

export default function SystemSetting() {
  const [searchParams, setSearchParams] = useSearchParams();
  const isMobile = useIsMobile();
  const enabledFeatures = useEnabledFeatures();
  const [dirty, setDirty] = useState(false);
  const [updateCheckEnabled, setUpdateCheckEnabled] = useState(true);
  const [authorities, setAuthorities] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<InputRef | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void getSystem()
      .then((sys) => {
        if (sys?.updateCheckEnabled === false) setUpdateCheckEnabled(false);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const canUpdate = can(authorities, PERMISSION_CODES.systemSettingUpdate);

  const tabFallback = (
    <div style={{ padding: 48, textAlign: 'center' }}>
      <Spin />
    </div>
  );

  const visibleExtTabs = useMemo<ExtensionSettingTab[]>(() => {
    const licenseLocked =
      typeof window !== 'undefined' && Boolean((window as unknown as Record<string, unknown>).__XURI_LICENSE_LOCKED__);
    const featureSet = new Set(enabledFeatures.map((f) => f.trim().toLowerCase()));
    return ExtensionRegistry.getSettingTabs().filter((ext) => {
      if (ext.feature && !licenseLocked && !featureSet.has('all') && !featureSet.has('*')) {
        const reqs = ext.feature.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
        if (reqs.length > 0 && !reqs.some((k) => featureSet.has(k))) return false;
      }
      const perms = ext.perm ? (Array.isArray(ext.perm) ? ext.perm : [ext.perm]) : [];
      if (perms.length > 0 && !perms.some((code) => can(authorities, code))) return false;
      return true;
    });
  }, [authorities, enabledFeatures]);

  const navItems = useMemo<FlatSettingItem[]>(() => {
    const hasOpsExtension = visibleExtTabs.some((e) => e.group === 'ops');
    const hasWhiteLabelExt = visibleExtTabs.some((e) => e.key === 'white-label');
    const items: FlatSettingItem[] = [
      ...(hasWhiteLabelExt
        ? []
        : [
            {
              key: 'basic',
              label: '基础与页脚',
              group: 'brand' as SettingGroupKey,
              order: 10,
              render: () => (
                <Suspense fallback={tabFallback}>
                  <SettingBasicTab canUpdate={canUpdate} onDirtyChange={setDirty} />
                </Suspense>
              ),
            },
          ]),
      {
        key: 'access',
        label: '登录与注册',
        group: 'security',
        order: 10,
        render: () => (
          <Suspense fallback={tabFallback}>
            <div data-setting-key="access-login">
              <SettingAccessTab canUpdate={canUpdate} onDirtyChange={setDirty} />
            </div>
          </Suspense>
        ),
      },
      {
        key: 'oauth',
        label: '第三方登录',
        group: 'security',
        order: 20,
        render: () => (
          <Suspense fallback={tabFallback}>
            <div data-setting-key="oauth-panel">
              <OAuthSettingPanel canUpdate={canUpdate} />
            </div>
          </Suspense>
        ),
      },
      {
        key: 'protection',
        label: '内容防护与导出',
        group: 'security',
        order: 30,
        render: () => (
          <Suspense fallback={tabFallback}>
            <SettingProtectionTab canUpdate={canUpdate} onDirtyChange={setDirty} />
          </Suspense>
        ),
      },
      {
        key: 'storage',
        label: '存储与上传限制',
        group: 'storage',
        order: 10,
        render: () => (
          <Suspense fallback={tabFallback}>
            <SettingStorageTab canUpdate={canUpdate} onDirtyChange={setDirty} />
          </Suspense>
        ),
      },
      {
        key: 'ai',
        label: 'AI 模型与配额',
        group: 'storage',
        order: 40,
        render: () => (
          <Suspense fallback={tabFallback}>
            <div data-setting-key="ai-config">
              <SettingAiTab canUpdate={canUpdate} onDirtyChange={setDirty} />
            </div>
          </Suspense>
        ),
      },
      {
        key: 'system',
        label: hasOpsExtension ? '系统与更新' : updateCheckEnabled ? '系统与更新' : '系统信息与诊断',
        group: 'ops',
        order: 20,
        render: () => (
          <Suspense fallback={tabFallback}>
            <div data-setting-key="system-update" className={hasOpsExtension ? 'xuri-ops-merged-system-tab' : undefined}>
              <SettingSystemTab canUpdate={canUpdate} onDirtyChange={setDirty} />
            </div>
          </Suspense>
        ),
      },
      {
        key: 'backup',
        label: '数据备份与恢复',
        group: 'ops',
        order: 30,
        render: () => (
          <Suspense fallback={tabFallback}>
            <div data-setting-key="backup-panel">
              <SettingBackupTab canUpdate={canUpdate} />
            </div>
          </Suspense>
        ),
      },
    ];

    for (const ext of visibleExtTabs) {
      const Comp = ext.element;
      items.push({
        key: ext.key,
        label: ext.label,
        group: mapExtensionGroup(ext.group),
        order: ext.order ?? 25,
        render: () => (
          <Suspense fallback={tabFallback}>
            <Comp canUpdate={canUpdate} onDirtyChange={setDirty} />
          </Suspense>
        ),
      });
    }

    return items.sort((a, b) => a.order - b.order);
  }, [canUpdate, updateCheckEnabled, visibleExtTabs]);

  const rawTab = searchParams.get('tab') ?? '';
  const hasWhiteLabelExt = visibleExtTabs.some((e) => e.key === 'white-label');
  const aliasTab = LEGACY_TAB_ALIAS[rawTab] ?? rawTab;
  const mappedTab = hasWhiteLabelExt && aliasTab === 'basic' ? 'white-label' : aliasTab;
  const activeItem = navItems.find((n) => n.key === mappedTab) ?? navItems[0];
  const activeKey = activeItem?.key ?? (hasWhiteLabelExt ? 'white-label' : 'basic');
  const focusAnchor = searchParams.get('focus') ?? '';

  useEffect(() => {
    if (!focusAnchor) return;
    let timer: number | undefined;
    let clearTimer: number | undefined;
    timer = window.setTimeout(() => {
      const el = contentRef.current?.querySelector<HTMLElement>(`[data-setting-key="${CSS.escape(focusAnchor)}"]`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const prevTransition = el.style.transition;
      const prevOutline = el.style.outline;
      const prevOutlineOffset = el.style.outlineOffset;
      el.style.transition = 'outline-color 0.25s ease';
      el.style.outline = '2px solid var(--xuri-color-accent, #c2410c)';
      el.style.outlineOffset = '4px';
      clearTimer = window.setTimeout(() => {
        el.style.outline = prevOutline;
        el.style.outlineOffset = prevOutlineOffset;
        el.style.transition = prevTransition;
      }, 2200);
    }, 180);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      if (clearTimer !== undefined) window.clearTimeout(clearTimer);
    };
  }, [activeKey, focusAnchor]);

  const searchEntries = useMemo(() => {
    const allowedKeys = new Set(navItems.map((i) => i.key));
    return buildSettingSearchEntries(visibleExtTabs).filter((entry) => allowedKeys.has(entry.tabKey));
  }, [navItems, visibleExtTabs]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return searchEntries
      .filter((entry) => {
        const hay = [entry.groupTitle, entry.pageTitle, entry.itemLabel, ...entry.keywords]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 12);
  }, [searchEntries, searchQuery]);

  const changeTab = (targetKey: string, anchorId?: string) => {
    const apply = () => {
      setDirty(false);
      setSearchFocused(false);
      const next = new URLSearchParams(searchParams);
      next.set('tab', targetKey);
      if (anchorId) next.set('focus', anchorId);
      else next.delete('focus');
      setSearchParams(next, { replace: true });
    };
    if (targetKey === activeKey && !anchorId) return;
    if (!dirty || targetKey === activeKey) {
      apply();
      return;
    }
    appModal.confirm({
      title: '当前设置页有未保存修改',
      content: '切换设置项不会自动保存表单内容，确认放弃修改并切换吗？',
      okText: '切换',
      cancelText: '留在此页',
      onOk: apply,
    });
  };

  const searchBox = (
    <div style={{ position: 'relative', width: isMobile ? '100%' : 320 }}>
      <Input
        ref={searchInputRef}
        allowClear
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        onFocus={() => setSearchFocused(true)}
        onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
        prefix={<SearchOutlined />}
        placeholder="搜索设置项（如：上传大小、水印、局域网）"
        suffix={
          !isMobile ? (
            <span style={{ fontSize: 10, color: 'var(--bp-text-soft)', border: '1px solid var(--bp-line)', padding: '0 4px', borderRadius: 3 }}>
              /
            </span>
          ) : undefined
        }
      />
      {searchFocused && searchQuery.trim().length > 0 && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 50,
            background: 'var(--bp-panel)',
            border: '1px solid var(--bp-line)',
            borderRadius: 6,
            boxShadow: '0 8px 24px rgba(0,0,0,0.14)',
            maxHeight: 320,
            overflowY: 'auto',
            padding: 4,
          }}
        >
          {searchResults.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配的设置项" style={{ margin: '12px 0' }} />
          ) : (
            searchResults.map((entry, idx) => (
              <button
                key={`${entry.tabKey}-${entry.anchorId}-${idx}`}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  changeTab(entry.tabKey, entry.anchorId || undefined);
                }}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '8px 10px',
                  border: 'none',
                  borderRadius: 4,
                  background: 'transparent',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
                  {entry.groupTitle} › {entry.pageTitle}
                </span>
                <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--bp-text)' }}>{entry.itemLabel}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );

  if (isMobile) {
    return (
      <div ref={contentRef}>
        <div style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>SYSTEM / 系统设置</div>
          <div className="bp-title" style={{ fontSize: 16 }}>
            {activeItem?.label || '系统设置'}
          </div>
          {searchBox}
        </div>
        <Tabs
          className="sk-settings-tabs"
          activeKey={activeKey}
          onChange={(k) => changeTab(k)}
          destroyOnHidden
          size="small"
          items={navItems.map((item) => ({
            key: item.key,
            label: item.label,
            children: item.render(),
          }))}
        />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1200 }}>
      <div
        style={{
          marginBottom: 14,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 16,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>SYSTEM / 系统设置中心</div>
          <div className="bp-title" style={{ fontSize: 18, marginTop: 4 }}>
            {activeItem?.label || '系统设置'}
          </div>
        </div>
        {searchBox}
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 18 }}>
        <aside
          style={{
            width: 210,
            flexShrink: 0,
            border: '1px solid var(--bp-line)',
            background: 'var(--bp-panel)',
            padding: '12px 10px',
            position: 'sticky',
            top: 16,
          }}
        >
          {GROUP_META.map((group) => {
            const groupItems = navItems.filter((item) => item.group === group.key);
            if (groupItems.length === 0) return null;
            return (
              <div key={group.key} style={{ marginBottom: 14 }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    letterSpacing: '0.08em',
                    color: 'var(--bp-text-soft)',
                    padding: '4px 10px 6px',
                  }}
                >
                  {group.title}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {groupItems.map((item) => {
                    const selected = item.key === activeKey;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => changeTab(item.key)}
                        style={{
                          textAlign: 'left',
                          width: '100%',
                          padding: '7px 10px',
                          border: 'none',
                          borderLeft: selected ? '3px solid var(--xuri-color-primary, #c2410c)' : '3px solid transparent',
                          background: selected ? 'var(--xuri-bg-surface-soft, rgba(194, 65, 12, 0.08))' : 'transparent',
                          color: selected ? 'var(--xuri-color-primary, #c2410c)' : 'inherit',
                          fontWeight: selected ? 600 : 400,
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </aside>

        <div ref={contentRef} style={{ flex: 1, minWidth: 0 }}>
          <Card
            className="bp-corners bp-card"
            style={{
              border: '1px solid var(--bp-line)',
              background: 'var(--bp-panel)',
            }}
          >
            {activeItem?.render()}
          </Card>
        </div>
      </div>
    </div>
  );
}
