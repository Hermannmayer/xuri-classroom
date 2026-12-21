import { appModal } from '../../utils/antdFeedback';
/**
 * 统一系统设置中心（v2.12.4 精简整合版）：
 * - 左侧从 4 组 9 项精简为 3 组 5 项（站点与品牌 / 账号与登录 / 业务与 AI / 授权与系统运维 / 数据备份与恢复）；
 * - 合并项内部采用清爽的顶部子页签切换，兼容全部历史 ?tab= 链接；
 * - 通过 ExtensionRegistry.getSettingTabs() 无缝汇聚扩展设置页（如白标、授权与更新），
 *   并在检测到运维类扩展页签时自动将其置前，避免重复入口。
 */
import { getSystem } from '../../api';
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Card, Segmented, Spin, Tabs } from 'antd';
import { useSearchParams } from 'react-router-dom';
import { can, loadAuthorities } from '../../auth/permissions';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import { useIsMobile } from '../../hooks/useIsMobile';
import { ExtensionRegistry } from '../../extensions/registry';
import { useEnabledFeatures } from '../../extensions/FeatureFlagContext';
import type { ExtensionSettingGroup } from '../../extensions/types';

const SettingBasicTab = lazy(() => import('./settings/SettingBasicTab'));
const SettingAccessTab = lazy(() => import('./settings/SettingAccessTab'));
const OAuthSettingPanel = lazy(() => import('./OAuthSettingPanel'));
const SettingContentTab = lazy(() => import('./settings/SettingContentTab'));
const SettingAiTab = lazy(() => import('./settings/SettingAiTab'));
const SettingSystemTab = lazy(() => import('./settings/SettingSystemTab'));
const SettingBackupTab = lazy(() => import('./settings/SettingBackupTab'));

interface SubTabItem {
  key: string;
  label: string;
  order: number;
  render: () => ReactNode;
}

interface MergedNavItem {
  key: string;
  label: string;
  group: 'brand_security' | 'business' | 'ops';
  subTabs: SubTabItem[];
}

const GROUP_META: Array<{ key: MergedNavItem['group']; title: string }> = [
  { key: 'brand_security', title: '品牌与安全' },
  { key: 'business', title: '业务与智能' },
  { key: 'ops', title: '系统与运维' },
];

const LEGACY_TAB_ALIAS: Record<string, string> = {
  privacy: 'basic',
  anonymous: 'access',
  export: 'content',
  update: 'system',
  token: 'system',
  whitelabel: 'white-label',
};

export default function SystemSetting() {
  const [searchParams, setSearchParams] = useSearchParams();
  const isMobile = useIsMobile();
  const enabledFeatures = useEnabledFeatures();
  const [dirty, setDirty] = useState(false);
  const [updateCheckEnabled, setUpdateCheckEnabled] = useState(true);
  const [authorities, setAuthorities] = useState<string[]>([]);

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

  const canUpdate = can(authorities, PERMISSION_CODES.systemSettingUpdate);

  const tabFallback = (
    <div style={{ padding: 48, textAlign: 'center' }}>
      <Spin />
    </div>
  );

  const navItems = useMemo<MergedNavItem[]>(() => {
    const extByGroup: Record<ExtensionSettingGroup, SubTabItem[]> = {
      brand: [],
      security: [],
      business: [],
      ops: [],
    };

    const licenseLocked =
      typeof window !== 'undefined' && Boolean((window as unknown as Record<string, unknown>).__XURI_LICENSE_LOCKED__);
    const featureSet = new Set(enabledFeatures.map((f) => f.trim().toLowerCase()));
    for (const ext of ExtensionRegistry.getSettingTabs()) {
      if (ext.feature && !licenseLocked && !featureSet.has('all') && !featureSet.has('*')) {
        const reqs = ext.feature.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
        if (reqs.length > 0 && !reqs.some((k) => featureSet.has(k))) continue;
      }
      const perms = ext.perm ? (Array.isArray(ext.perm) ? ext.perm : [ext.perm]) : [];
      if (perms.length > 0 && !perms.some((code) => can(authorities, code))) continue;
      const Comp = ext.element;
      extByGroup[ext.group].push({
        key: ext.key,
        label: ext.label,
        order: ext.order ?? 50,
        render: () => (
          <Suspense fallback={tabFallback}>
            <Comp canUpdate={canUpdate} onDirtyChange={setDirty} />
          </Suspense>
        ),
      });
    }

    const brandTabs: SubTabItem[] = [
      {
        key: 'basic',
        label: '基本设置',
        order: 10,
        render: () => (
          <Suspense fallback={tabFallback}>
            <SettingBasicTab canUpdate={canUpdate} onDirtyChange={setDirty} />
          </Suspense>
        ),
      },
      ...extByGroup.brand,
    ].sort((a, b) => a.order - b.order);

    const securityTabs: SubTabItem[] = [
      {
        key: 'access',
        label: '登录与注册',
        order: 10,
        render: () => (
          <Suspense fallback={tabFallback}>
            <SettingAccessTab canUpdate={canUpdate} onDirtyChange={setDirty} />
          </Suspense>
        ),
      },
      {
        key: 'oauth',
        label: '第三方登录',
        order: 20,
        render: () => (
          <Suspense fallback={tabFallback}>
            <OAuthSettingPanel canUpdate={canUpdate} />
          </Suspense>
        ),
      },
      ...extByGroup.security,
    ].sort((a, b) => a.order - b.order);

    const businessTabs: SubTabItem[] = [
      {
        key: 'content',
        label: '内容与导出',
        order: 10,
        render: () => (
          <Suspense fallback={tabFallback}>
            <SettingContentTab canUpdate={canUpdate} onDirtyChange={setDirty} />
          </Suspense>
        ),
      },
      {
        key: 'ai',
        label: 'AI 模型配置',
        order: 20,
        render: () => (
          <Suspense fallback={tabFallback}>
            <SettingAiTab canUpdate={canUpdate} onDirtyChange={setDirty} />
          </Suspense>
        ),
      },
      ...extByGroup.business,
    ].sort((a, b) => a.order - b.order);

    const hasOpsExtension = extByGroup.ops.length > 0;
    const opsTabs: SubTabItem[] = [
      ...extByGroup.ops,
      {
        key: 'system',
        label: hasOpsExtension ? '系统信息与接口' : updateCheckEnabled ? '系统与更新' : '系统信息与接口',
        order: 30,
        render: () => (
          <Suspense fallback={tabFallback}>
            <div className={hasOpsExtension ? 'xuri-ops-merged-system-tab' : undefined}>
              <SettingSystemTab canUpdate={canUpdate} onDirtyChange={setDirty} />
            </div>
          </Suspense>
        ),
      },
    ].sort((a, b) => a.order - b.order);

    const backupTabs: SubTabItem[] = [
      {
        key: 'backup',
        label: '数据备份与恢复',
        order: 10,
        render: () => (
          <Suspense fallback={tabFallback}>
            <SettingBackupTab canUpdate={canUpdate} />
          </Suspense>
        ),
      },
    ];

    return [
      { key: 'nav-brand', label: '站点与品牌', group: 'brand_security', subTabs: brandTabs },
      { key: 'nav-security', label: '账号与登录', group: 'brand_security', subTabs: securityTabs },
      { key: 'nav-business', label: '业务与 AI', group: 'business', subTabs: businessTabs },
      {
        key: 'nav-ops',
        label: hasOpsExtension ? '授权与系统运维' : '系统信息与更新',
        group: 'ops',
        subTabs: opsTabs,
      },
      { key: 'nav-backup', label: '数据备份与恢复', group: 'ops', subTabs: backupTabs },
    ];
  }, [authorities, canUpdate, enabledFeatures, updateCheckEnabled]);

  const rawTab = searchParams.get('tab') ?? '';
  const mappedTab = LEGACY_TAB_ALIAS[rawTab] ?? rawTab;

  const { activeNav, activeSub } = useMemo(() => {
    for (const nav of navItems) {
      if (nav.key === mappedTab) {
        return { activeNav: nav, activeSub: nav.subTabs[0] };
      }
      const found = nav.subTabs.find((s) => s.key === mappedTab);
      if (found) {
        return { activeNav: nav, activeSub: found };
      }
    }
    return { activeNav: navItems[0], activeSub: navItems[0].subTabs[0] };
  }, [mappedTab, navItems]);

  const activeSubKey = activeSub?.key ?? 'basic';

  const changeTab = (targetSubKey: string) => {
    if (targetSubKey === activeSubKey) return;
    const apply = () => {
      setDirty(false);
      const next = new URLSearchParams(searchParams);
      next.set('tab', targetSubKey);
      setSearchParams(next, { replace: true });
    };
    if (!dirty) {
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

  if (isMobile) {
    const flatSubs = navItems.flatMap((n) => n.subTabs);
    return (
      <div>
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>SYSTEM / 系统设置</div>
          <div className="bp-title" style={{ fontSize: 16, marginTop: 4 }}>
            {activeSub?.label || '系统设置'}
          </div>
        </div>
        <Tabs
          className="sk-settings-tabs"
          activeKey={activeSubKey}
          onChange={changeTab}
          destroyOnHidden
          size="small"
          items={flatSubs.map((item) => ({
            key: item.key,
            label: item.label,
            children: item.render(),
          }))}
        />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1180 }}>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>SYSTEM / 系统设置中心</div>
        <div className="bp-title" style={{ fontSize: 18, marginTop: 4 }}>
          {activeNav?.label || '系统设置'}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 18 }}>
        {/* 左侧 3 大分组 5 项精简垂直导航 */}
        <aside
          style={{
            width: 204,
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
                    const selected = item.key === activeNav?.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => changeTab(item.subTabs[0].key)}
                        style={{
                          textAlign: 'left',
                          width: '100%',
                          padding: '8px 10px',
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

        {/* 右侧设置内容面板 */}
        <Card
          className="bp-corners bp-card"
          style={{
            flex: 1,
            minWidth: 0,
            border: '1px solid var(--bp-line)',
            background: 'var(--bp-panel)',
          }}
        >
          {activeNav && activeNav.subTabs.length > 1 && (
            <div
              style={{
                marginBottom: 18,
                paddingBottom: 12,
                borderBottom: '1px solid var(--bp-line)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <Segmented
                value={activeSubKey}
                onChange={(val) => changeTab(String(val))}
                options={activeNav.subTabs.map((sub) => ({
                  label: sub.label,
                  value: sub.key,
                }))}
              />
            </div>
          )}
          {activeSub?.render()}
        </Card>
      </div>
    </div>
  );
}
