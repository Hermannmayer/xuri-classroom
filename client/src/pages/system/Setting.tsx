/**
 * 系统设置容器页：按 7 个业务域懒加载子页签，独立管理表单与未保存状态。
 */
import { getSystem } from '../../api';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Card, Modal, Spin, Tabs } from 'antd';
import { useSearchParams } from 'react-router-dom';
import { can, loadAuthorities } from '../../auth/permissions';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import { useIsMobile } from '../../hooks/useIsMobile';

const SettingBasicTab = lazy(() => import('./settings/SettingBasicTab'));
const SettingAccessTab = lazy(() => import('./settings/SettingAccessTab'));
const OAuthSettingPanel = lazy(() => import('./OAuthSettingPanel'));
const SettingContentTab = lazy(() => import('./settings/SettingContentTab'));
const SettingAiTab = lazy(() => import('./settings/SettingAiTab'));
const SettingSystemTab = lazy(() => import('./settings/SettingSystemTab'));
const SettingBackupTab = lazy(() => import('./settings/SettingBackupTab'));

const TAB_KEYS = ['basic', 'access', 'oauth', 'content', 'ai', 'system', 'backup'] as const;
type TabKey = (typeof TAB_KEYS)[number];

const LEGACY_TAB_ALIAS: Record<string, TabKey> = {
  privacy: 'basic',
  anonymous: 'access',
  export: 'content',
  update: 'system',
  token: 'system',
};

function normalizeTab(value: string): TabKey {
  const mapped = (LEGACY_TAB_ALIAS[value] ?? value) as TabKey;
  return TAB_KEYS.includes(mapped) ? mapped : 'basic';
}

export default function SystemSetting() {
  const [searchParams, setSearchParams] = useSearchParams();
  const isMobile = useIsMobile();
  const [dirty, setDirty] = useState(false);
  const [updateCheckEnabled, setUpdateCheckEnabled] = useState(true);

  useEffect(() => {
    void getSystem()
      .then((sys) => {
        if (sys?.updateCheckEnabled === false) setUpdateCheckEnabled(false);
      })
      .catch(() => undefined);
  }, []);
  const [authorities, setAuthorities] = useState<string[]>([]);
  const canUpdate = can(authorities, PERMISSION_CODES.systemSettingUpdate);
  const activeTab = normalizeTab(searchParams.get('tab') ?? '');

  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
  }, []);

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
    Modal.confirm({
      title: '当前标签页有未保存修改',
      content: '切换标签页不会自动保存表单内容，确认放弃修改并切换吗？',
      okText: '切换',
      cancelText: '留在此页',
      onOk: apply,
    });
  };

  const tabFallback = (
    <div style={{ padding: 48, textAlign: 'center' }}>
      <Spin />
    </div>
  );

  return (
    <div style={{ maxWidth: 760 }}>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>SYSTEM / 系统设置</div>
        <div className="bp-title" style={{ fontSize: 16, marginTop: 4 }}>
          系统信息
        </div>
      </div>

      <Card
        className={isMobile ? undefined : 'bp-corners bp-card'}
        style={
          isMobile
            ? { border: 'none', background: 'transparent' }
            : { border: '1px solid var(--bp-line)', background: 'var(--bp-panel)' }
        }
        styles={isMobile ? { body: { padding: 0 } } : undefined}
      >
        <Tabs
          className="sk-settings-tabs"
          activeKey={activeTab}
          onChange={changeTab}
          destroyOnHidden
          size={isMobile ? 'small' : 'middle'}
          items={[
            {
              key: 'basic',
              label: '基本',
              children: (
                <Suspense fallback={tabFallback}>
                  <SettingBasicTab canUpdate={canUpdate} onDirtyChange={setDirty} />
                </Suspense>
              ),
            },
            {
              key: 'access',
              label: '登录与注册',
              children: (
                <Suspense fallback={tabFallback}>
                  <SettingAccessTab canUpdate={canUpdate} onDirtyChange={setDirty} />
                </Suspense>
              ),
            },
            {
              key: 'oauth',
              label: '第三方登录',
              children: (
                <Suspense fallback={tabFallback}>
                  <OAuthSettingPanel canUpdate={canUpdate} />
                </Suspense>
              ),
            },
            {
              key: 'content',
              label: '内容与导出',
              children: (
                <Suspense fallback={tabFallback}>
                  <SettingContentTab canUpdate={canUpdate} onDirtyChange={setDirty} />
                </Suspense>
              ),
            },
            {
              key: 'ai',
              label: 'AI',
              children: (
                <Suspense fallback={tabFallback}>
                  <SettingAiTab canUpdate={canUpdate} onDirtyChange={setDirty} />
                </Suspense>
              ),
            },
            ...(updateCheckEnabled
              ? [
                  {
                    key: 'system',
                    label: '系统与更新',
                    children: (
                      <Suspense fallback={tabFallback}>
                        <SettingSystemTab canUpdate={canUpdate} onDirtyChange={setDirty} />
                      </Suspense>
                    ),
                  },
                ]
              : []),
            {
              key: 'backup',
              label: '备份',
              children: (
                <Suspense fallback={tabFallback}>
                  <SettingBackupTab canUpdate={canUpdate} />
                </Suspense>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
