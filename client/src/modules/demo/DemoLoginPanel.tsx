import { Button, Tag } from 'antd';
import { ArrowRightOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getCurrentUser } from '../../api';
import { notifyApiError } from '../../api/request';
import { notifyAuthChanged } from '../../auth/permissions';
import { useDemoMode } from './useDemoMode';
import type { DemoRoleKey } from './DemoContext';

export default function DemoLoginPanel() {
  const { isDemo, demoAccounts, resetScheduleText, switchingRole, switchRole } = useDemoMode();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  if (!isDemo) return null;

  const loginAs = async (role: DemoRoleKey) => {
    if (switchingRole) return;
    try {
      const { defaultPath } = await switchRole(role);
      await getCurrentUser().catch(() => undefined);
      notifyAuthChanged();
      const rawRedirect = searchParams.get('redirect') || '';
      const target =
        rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') && !rawRedirect.startsWith('/user/login')
          ? rawRedirect
          : defaultPath;
      navigate(target, { replace: true });
    } catch (e) {
      notifyApiError(e, '演示账号登录失败，请稍后重试');
    }
  };

  return (
    <div
      style={{
        marginTop: 18,
        padding: 12,
        borderRadius: 6,
        background: 'var(--bp-surface-2, rgba(0, 0, 0, 0.03))',
        border: '1px dashed var(--bp-line, #d9d9d9)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          marginBottom: 10,
          fontSize: 12,
          color: 'var(--bp-text-soft)',
        }}
      >
        <span>点击身份卡片一键直登体验</span>
        <Tag color="orange" style={{ marginInlineEnd: 0, fontSize: 11 }}>
          {resetScheduleText}
        </Tag>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {demoAccounts.map((acc) => {
          const busy = switchingRole === acc.role;
          return (
            <button
              key={acc.role}
              type="button"
              disabled={Boolean(switchingRole)}
              onClick={() => void loginAs(acc.role)}
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '9px 11px',
                border: '1px solid var(--bp-line)',
                borderRadius: 4,
                background: 'var(--bp-panel)',
                cursor: switchingRole ? 'wait' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                transition: 'border-color 0.15s ease',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--bp-text)' }}>
                  {acc.label}
                  <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--bp-text-soft)', marginLeft: 6 }}>
                    {acc.username}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 2, lineHeight: 1.5 }}>
                  {acc.highlight}
                </div>
              </div>
              <Button
                size="small"
                type="primary"
                ghost
                loading={busy}
                icon={!busy ? <ArrowRightOutlined /> : undefined}
                style={{ flex: '0 0 auto', pointerEvents: 'none' }}
              >
                进入
              </Button>
            </button>
          );
        })}
      </div>
    </div>
  );
}
