// 中性运行时操作守卫上下文与组件：开源版默认全部放行，供外部扩展按需注入只读/保护策略。
import { cloneElement, createContext, isValidElement, useContext, type ReactElement, type ReactNode } from 'react';
import { Tooltip } from 'antd';

export interface ProtectedAccountRef {
  id?: string;
  userId?: string;
  username?: string;
}

export interface RuntimeGuardValue {
  /** 是否存在外部激活的运行时限制策略 */
  isGuardActive: boolean;
  /** 判断指定操作键当前是否受限 */
  isRestricted: (action: string) => boolean;
  /** 判断目标账号是否处于运行态保护清单中 */
  isProtectedAccount: (account?: ProtectedAccountRef | null) => boolean;
  /** 默认受限提示文案 */
  defaultTip?: string;
}

const DEFAULT_GUARD_VALUE: RuntimeGuardValue = {
  isGuardActive: false,
  isRestricted: () => false,
  isProtectedAccount: () => false,
  defaultTip: '当前运行环境已锁定该操作',
};

const RuntimeGuardContext = createContext<RuntimeGuardValue>(DEFAULT_GUARD_VALUE);

export function RuntimeGuardProvider({ value, children }: { value: RuntimeGuardValue; children: ReactNode }) {
  return <RuntimeGuardContext.Provider value={value}>{children}</RuntimeGuardContext.Provider>;
}

export function useRuntimeGuard(): RuntimeGuardValue {
  return useContext(RuntimeGuardContext);
}

export interface ActionGuardProps {
  action: string;
  tip?: string;
  when?: boolean;
  children: ReactNode;
}

export default function ActionGuard({ action, tip, when = true, children }: ActionGuardProps) {
  const { isGuardActive, isRestricted, defaultTip } = useRuntimeGuard();
  const locked = isGuardActive && when && isRestricted(action);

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
    <Tooltip title={tip || defaultTip || '当前运行环境已锁定该操作'}>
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
