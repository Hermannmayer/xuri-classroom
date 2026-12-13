import { useEffect, useState } from 'react';
import { Button, Dropdown, Tag, message } from 'antd';
import { SwapOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { notifyApiError } from '../../api/request';
import { useDemoMode } from './useDemoMode';
import type { DemoRoleKey } from './DemoContext';

interface DemoTopBarProps {
  currentUserId?: string;
  authorities?: string[];
  isMobile?: boolean;
  onSwitched?: () => void;
}

function formatRemaining(targetIso?: string): string {
  if (!targetIso) return '--:--:--';
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) return '--:--:--';
  const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

function detectCurrentRole(userId?: string, authorities?: string[]): DemoRoleKey | null {
  if (userId === 'demo_admin_id' || userId === '1457995481966747649') return 'admin';
  if (userId === 'demo_teacher_id') return 'teacher';
  if (userId === 'demo_student_id') return 'student';
  if (authorities?.includes('ROLE_admin') || authorities?.includes('system:role:list')) return 'admin';
  if (authorities?.includes('project:list')) return 'teacher';
  if (authorities?.length) return 'student';
  return null;
}

const ROLE_LABEL: Record<DemoRoleKey, string> = {
  admin: '管理员',
  teacher: '讲师',
  student: '学员',
};

export default function DemoTopBar({ currentUserId, authorities, isMobile, onSwitched }: DemoTopBarProps) {
  const { isDemo, nextResetAt, resetScheduleText, demoAccounts, switchingRole, switchRole } = useDemoMode();
  const navigate = useNavigate();
  const [countdown, setCountdown] = useState(() => formatRemaining(nextResetAt));

  useEffect(() => {
    if (!isDemo || !nextResetAt) return;
    setCountdown(formatRemaining(nextResetAt));
    const timer = window.setInterval(() => {
      setCountdown(formatRemaining(nextResetAt));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isDemo, nextResetAt]);

  if (!isDemo) return null;

  const activeRole = detectCurrentRole(currentUserId, authorities);

  const handleSwitch = async (role: DemoRoleKey) => {
    if (switchingRole) return;
    try {
      const { defaultPath } = await switchRole(role);
      message.success(`已切换为「${ROLE_LABEL[role]}」视角`);
      onSwitched?.();
      navigate(defaultPath, { replace: true });
    } catch (e) {
      notifyApiError(e, '切换演示身份失败');
    }
  };

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <Tag color="orange" style={{ marginRight: 0 }} title={resetScheduleText}>
        {isMobile ? `重置 ${countdown}` : `演示环境 · 距下次重置 ${countdown}`}
      </Tag>
      <Dropdown
        trigger={['click']}
        menu={{
          selectedKeys: activeRole ? [activeRole] : [],
          items: demoAccounts.map((acc) => ({
            key: acc.role,
            label: (
              <div style={{ maxWidth: 240 }}>
                <div style={{ fontWeight: 500, fontSize: 12 }}>
                  {acc.label}（{acc.username}）
                </div>
                <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', whiteSpace: 'normal' }}>
                  {acc.highlight}
                </div>
              </div>
            ),
          })),
          onClick: ({ key }) => {
            void handleSwitch(key as DemoRoleKey);
          },
        }}
      >
        <Button size="small" icon={<SwapOutlined />} loading={Boolean(switchingRole)}>
          {isMobile ? (activeRole ? ROLE_LABEL[activeRole] : '切身份') : `切换身份${activeRole ? `：${ROLE_LABEL[activeRole]}` : ''}`}
        </Button>
      </Dropdown>
    </div>
  );
}
