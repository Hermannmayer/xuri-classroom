import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { get, post } from '../../api/request';
import type { UserInfo } from '../../api/types';
import { notifyAuthChanged } from '../../auth/permissions';

export type DemoRoleKey = 'admin' | 'teacher' | 'student';

export interface DemoAccountCard {
  role: DemoRoleKey;
  username: string;
  label: string;
  highlight: string;
}

export interface DemoStatusResponse {
  enabled: boolean;
  resetScheduleText?: string;
  lastResetAt?: string;
  nextResetAt?: string;
  demoAccounts?: DemoAccountCard[];
  restrictedActions?: string[];
  extra?: Record<string, unknown> | null;
}

export interface DemoContextValue {
  loaded: boolean;
  isDemo: boolean;
  resetScheduleText: string;
  lastResetAt?: string;
  nextResetAt?: string;
  demoAccounts: DemoAccountCard[];
  restrictedActions: string[];
  extra: Record<string, unknown> | null;
  switchingRole: DemoRoleKey | null;
  isRestricted: (action: string) => boolean;
  switchRole: (role: DemoRoleKey) => Promise<{ user: UserInfo; defaultPath: string }>;
}

const DEMO_REF_STORAGE_KEY = 'xuri_demo_ref';

export const DEMO_ROLE_HOME: Record<DemoRoleKey, string> = {
  admin: '/home',
  teacher: '/teaching',
  student: '/tasks',
};

const DEFAULT_DEMO_ACCOUNTS: DemoAccountCard[] = [
  { role: 'admin', username: 'demo_admin', label: '管理员', highlight: '全景数据大屏、班级学员管理、题库与防拷贝水印配置' },
  { role: 'teacher', username: 'demo_teacher', label: '讲师', highlight: '待批改答卷阅卷、班级排课表、AI 辅助出题与批改' },
  { role: 'student', username: 'demo_student', label: '学员', highlight: '随堂测验答题、交卷解析与错题本巩固练习' },
];

const DemoContext = createContext<DemoContextValue>({
  loaded: false,
  isDemo: false,
  resetScheduleText: '',
  demoAccounts: [],
  restrictedActions: [],
  extra: null,
  switchingRole: null,
  isRestricted: () => false,
  switchRole: async () => {
    throw new Error('DemoContext not initialized');
  },
});

function resolveChannelRef(): string | undefined {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('ref')?.trim();
    if (fromUrl) {
      sessionStorage.setItem(DEMO_REF_STORAGE_KEY, fromUrl);
      return fromUrl;
    }
    return sessionStorage.getItem(DEMO_REF_STORAGE_KEY) || undefined;
  } catch {
    return undefined;
  }
}

export function DemoProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<DemoStatusResponse | null>(null);
  const [switchingRole, setSwitchingRole] = useState<DemoRoleKey | null>(null);

  useEffect(() => {
    let alive = true;
    const ref = resolveChannelRef();
    get<DemoStatusResponse>('/api/demo/status', ref ? { ref } : undefined)
      .then((res) => {
        if (!alive) return;
        if (res && res.enabled) {
          setStatus(res);
        } else {
          setStatus(null);
        }
      })
      .catch(() => {
        if (alive) setStatus(null);
      })
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const restrictedSet = useMemo(() => new Set(status?.restrictedActions ?? []), [status?.restrictedActions]);

  const isRestricted = useCallback(
    (action: string) => Boolean(status?.enabled && restrictedSet.has(action)),
    [status?.enabled, restrictedSet],
  );

  const switchRole = useCallback(async (role: DemoRoleKey) => {
    setSwitchingRole(role);
    try {
      const user = await post<UserInfo>('/api/demo/switch-role', { role });
      notifyAuthChanged();
      return { user, defaultPath: DEMO_ROLE_HOME[role] || '/home' };
    } finally {
      setSwitchingRole(null);
    }
  }, []);

  const value = useMemo<DemoContextValue>(
    () => ({
      loaded,
      isDemo: Boolean(status?.enabled),
      resetScheduleText: status?.resetScheduleText || '每日 04:00 自动重置',
      lastResetAt: status?.lastResetAt,
      nextResetAt: status?.nextResetAt,
      demoAccounts: status?.demoAccounts?.length ? status.demoAccounts : DEFAULT_DEMO_ACCOUNTS,
      restrictedActions: status?.restrictedActions ?? [],
      extra: status?.extra ?? null,
      switchingRole,
      isRestricted,
      switchRole,
    }),
    [loaded, status, switchingRole, isRestricted, switchRole],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemoContext(): DemoContextValue {
  return useContext(DemoContext);
}
