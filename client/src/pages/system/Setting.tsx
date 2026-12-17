import { appModal } from '../../utils/antdFeedback';
/**
 * 统一系统设置中心（v2.12.3 重构版）：
 * - 桌面端采用左侧 4 大分组垂直导航（外观与品牌 / 安全与登录 / 业务与智能 / 系统与运维），
 *   移动端自动降级为紧凑横排页签；
 * - 通过 ExtensionRegistry.getSettingTabs() 无缝汇聚扩展设置页（如白标、授权与更新），
 *   并根据后端 capabilities.features 与角色权限自动过滤。
 */
import { getSystem } from '../../api';
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Card, Spin, Tabs } from 'antd';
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

interface SettingNavItem {
  key: string;
  label: string;
  group: ExtensionSettingGroup;
  order: number;
  render: () => ReactNode;
}

const GROUP_META: Array<{ key: ExtensionSettingGroup; title: string }> = [
  { key: 'brand', title: '外观与品牌' },
  { key: 'security', title: '安全与登录' },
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

  const allItems = useMemo<SettingNavItem[]>(() => {
    const builtIn: SettingNavItem[] = [
      {
        key: 'basic',
        label: '基本设置',
        group: 'brand',
        order: 10,
        render: () => (
          <Suspense fallback={tabFallback}>
            <SettingBasicTab canUpdate={canUpdate} onDirtyChange={setDirty} />
          </Suspense>
        ),
      },
      {
        key: 'access',
        label: '登录与注册',
        group: 'security',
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
        group: 'security',
        order: 20,
        render: () => (
          <Suspense fallback={tabFallback}>
            <OAuthSettingPanel canUpdate={canUpdate} />
          </Suspense>
        ),
      },
      {
        key: 'content',
        label: '内容与导出',
        group: 'business',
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
        group: 'business',
        order: 20,
        render: () => (
          <Suspense fallback={tabFallback}>
            <SettingAiTab canUpdate={canUpdate} onDirtyChange={setDirty} />
          </Suspense>
        ),
      },
      {
        key: 'system',
        label: updateCheckEnabled ? '系统与更新' : '系统信息与接口',
        group: 'ops',
        order: 20,
        render: () => (
          <Suspense fallback={tabFallback}>
            <SettingSystemTab canUpdate={canUpdate} onDirtyChange={setDirty} />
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
            <SettingBackupTab canUpdate={canUpdate} />
          </Suspense>
        ),
      },
    ];

    const extTabs: SettingNavItem[] = [];
    for (const ext of ExtensionRegistry.getSettingTabs()) {
      if (ext.feature && !enabledFeatures.includes(ext.feature)) continue;
      const perms = ext.perm ? (Array.isArray(ext.perm) ? ext.perm : [ext.perm]) : [];
      if (perms.length > 0 && !perms.some((code) => can(authorities, code))) continue;
      const Comp = ext.element;
      extTabs.push({
        key: ext.key,
        label: ext.label,
        group: ext.group,
        order: ext.order ?? 100,
        render: () => (
          <Suspense fallback={tabFallback}>
            <Comp canUpdate={canUpdate} onDirtyChange={setDirty} />
          </Suspense>
        ),
      });
    }

    return [...builtIn, ...extTabs];
  }, [authorities, canUpdate, enabledFeatures, updateCheckEnabled]);

  const rawTab = searchParams.get('tab') ?? '';
  const mappedTab = LEGACY_TAB_ALIAS[rawTab] ?? rawTab;
  const activeItem = allItems.find((i) => i.key === mappedTab) ?? allItems[0];
  const activeTab = activeItem?.key ?? 'basic';

  const changeTab = (key: string) => {
    if (key === activeTab) return;
    const apply = () => {
      setDirty(false);
      const next = new URLSearchParams(searchParams);
      next.set('tab', key);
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
    return (
      <div>
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>SYSTEM / 系统设置</div>
          <div className="bp-title" style={{ fontSize: 16, marginTop: 4 }}>
            {activeItem?.label || '系统设置'}
          </div>
        </div>
        <Tabs
          className="sk-settings-tabs"
          activeKey={activeTab}
          onChange={changeTab}
          destroyOnHidden
          size="small"
          items={allItems.map((item) => ({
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
          {activeItem?.label || '系统设置'}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 18 }}>
        {/* 左侧 4 大分组垂直导航 */}
        <aside
          style={{
            width: 212,
            flexShrink: 0,
            border: '1px solid var(--bp-line)',
            background: 'var(--bp-panel)',
            padding: '12px 10px',
            position: 'sticky',
            top: 16,
          }}
        >
          {GROUP_META.map((group) => {
            const groupItems = allItems
              .filter((item) => item.group === group.key)
              .sort((a, b) => a.order - b.order);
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
                    const selected = item.key === activeTab;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => changeTab(item.key)}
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
          {activeItem?.render()}
        </Card>
      </div>
    </div>
  );
}
