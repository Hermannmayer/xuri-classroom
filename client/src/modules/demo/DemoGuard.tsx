import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { Tooltip } from 'antd';
import { useDemoMode } from './useDemoMode';

export const PROTECTED_DEMO_USERNAMES = new Set(['demo_admin', 'demo_teacher', 'demo_student', 'admin']);
export const PROTECTED_DEMO_USER_IDS = new Set([
  'demo_admin_id',
  'demo_teacher_id',
  'demo_student_id',
  '1457995481966747649',
]);

export function isProtectedDemoAccount(account?: { id?: string; userId?: string; username?: string } | null): boolean {
  if (!account) return false;
  if (account.id && PROTECTED_DEMO_USER_IDS.has(account.id)) return true;
  if (account.userId && PROTECTED_DEMO_USER_IDS.has(account.userId)) return true;
  if (account.username && PROTECTED_DEMO_USERNAMES.has(account.username)) return true;
  return false;
}

export interface DemoGuardProps {
  action: string;
  tip?: string;
  /** 可选条件：例如仅当目标行是内置保护账号时才启用拦截 */
  when?: boolean;
  children: ReactNode;
}

const DEFAULT_TIP = '演示环境已锁定该操作，正式部署后可自由配置';

export default function DemoGuard({ action, tip = DEFAULT_TIP, when = true, children }: DemoGuardProps) {
  const { isDemo, isRestricted } = useDemoMode();
  const locked = isDemo && when && isRestricted(action);

  if (!locked) {
    return <>{children}</>;
  }

  let content: ReactNode = children;
  if (isValidElement(children)) {
    const el = children as ReactElement<{ disabled?: boolean; onClick?: unknown }>;
    content = cloneElement(el, {
      disabled: true,
      onClick: undefined,
    });
  }

  return (
    <Tooltip title={tip}>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          cursor: 'not-allowed',
        }}
      >
        <span style={{ pointerEvents: 'none', opacity: 0.6 }}>{content}</span>
      </span>
    </Tooltip>
  );
}
