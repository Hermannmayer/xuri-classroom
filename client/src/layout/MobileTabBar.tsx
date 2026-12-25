import type { ReactNode } from 'react';
import {
  AppstoreOutlined,
  BookOutlined,
  CalendarOutlined,
  DatabaseOutlined,
  HomeOutlined,
  PlaySquareOutlined,
  ProjectOutlined,
  SettingOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import { can } from '../auth/permissions';
import { isStudentRole, isTeacherRole } from '../auth/roles';
import { useI18n } from '../i18n/I18nProvider';
import { PERMISSION_CODES } from '../auth/permission-codes';
import { ExtensionRegistry } from '../extensions/registry';
import { useEnabledFeatures } from '../extensions/FeatureFlagContext';
import type { ExtensionMobileTab } from '../extensions/types';

interface TabItem {
  key: string;
  path: string;
  label: string;
  icon: ReactNode;
  order: number;
  active: (pathname: string) => boolean;
}

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

function renderTabIcon(iconKey?: ExtensionMobileTab['iconKey']): ReactNode {
  switch (iconKey) {
    case 'video':
      return <PlaySquareOutlined />;
    case 'calendar':
      return <CalendarOutlined />;
    case 'book':
      return <BookOutlined />;
    default:
      return <AppstoreOutlined />;
  }
}

/** 手机端底栏：按权限与扩展动态渲染，「我的」常驻，切换使用 replace 防止历史栈堆积 */
export default function MobileTabBar({ authorities }: { authorities: string[] }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { t } = useI18n();
  const enabledFeatures = useEnabledFeatures();

  const canTeach = isTeacherRole(authorities);
  const studentOnly = isStudentRole(authorities);
  const allow = (perm: string) => can(authorities, perm);

  const licenseLocked =
    typeof window !== 'undefined' && Boolean((window as unknown as Record<string, unknown>).__XURI_LICENSE_LOCKED__);
  const featureSet = new Set(enabledFeatures.map((f) => f.trim().toLowerCase()));
  const hasFeature = (raw?: string) => {
    if (!raw || !raw.trim() || licenseLocked) return true;
    if (featureSet.has('all') || featureSet.has('*')) return true;
    const reqs = raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    return reqs.length === 0 || reqs.some((k) => featureSet.has(k));
  };

  const tabs: TabItem[] = [
    {
      key: 'home',
      path: '/home',
      label: t('menu.home', '首页'),
      icon: <HomeOutlined />,
      order: 0,
      active: (p) => p === '/home' || p === '/',
    },
  ];

  // 动态注入扩展菜单声明的移动端底栏入口（如 Pro 的「课程」）
  for (const extMenu of ExtensionRegistry.getMenus()) {
    const mt = extMenu.mobileTab;
    if (!mt?.enabled) continue;
    if (mt.role === 'student' && !studentOnly) continue;
    if (mt.role === 'teacher' && !canTeach) continue;
    if (!hasFeature(extMenu.feature)) continue;
    const perms = extMenu.perm ? (Array.isArray(extMenu.perm) ? extMenu.perm : [extMenu.perm]) : [];
    if (perms.length > 0 && !perms.some((code) => allow(code))) continue;
    tabs.push({
      key: extMenu.key,
      path: extMenu.path,
      label: mt.labelKey ? t(mt.labelKey, mt.label || extMenu.label) : mt.label || extMenu.label,
      icon: renderTabIcon(mt.iconKey),
      order: mt.order ?? extMenu.order ?? 20,
      active: (p) => under(p, extMenu.path),
    });
  }

  if (canTeach) {
    tabs.push({
      key: 'teaching',
      path: '/teaching',
      label: t('mobile.tab.teaching', '教学'),
      icon: <ProjectOutlined />,
      order: 30,
      active: (p) => under(p, '/teaching'),
    });
  }
  if (!canTeach && !allow(PERMISSION_CODES.portalAdmin) && allow(PERMISSION_CODES.portalStudent)) {
    tabs.push({
      key: 'tasks',
      path: '/tasks',
      label: t('mobile.tab.tasks', '任务'),
      icon: <ProjectOutlined />,
      order: 30,
      active: (p) => under(p, '/tasks') || under(p, '/project') || under(p, '/exercise'),
    });
  }

  if (allow(PERMISSION_CODES.repoList)) {
    tabs.push({
      key: 'repo',
      path: '/repo/index',
      label: t('mobile.tab.repo', '题库'),
      icon: <DatabaseOutlined />,
      order: 40,
      active: (p) => under(p, '/repo'),
    });
  } else if (allow(PERMISSION_CODES.repoBook)) {
    tabs.push({
      key: 'repo-book',
      path: '/repo/book',
      label: t('menu.repo.book', '练习册'),
      icon: <BookOutlined />,
      order: 40,
      active: (p) => under(p, '/repo/book'),
    });
  }

  const canSystem =
    allow(PERMISSION_CODES.systemUserList) ||
    allow(PERMISSION_CODES.systemRoleList) ||
    allow(PERMISSION_CODES.systemDeptList) ||
    allow(PERMISSION_CODES.noticeManageSystem) ||
    allow(PERMISSION_CODES.noticeManageClass) ||
    allow(PERMISSION_CODES.systemLogList);
  if (canSystem) {
    tabs.push({
      key: 'system',
      path: '/system',
      label: t('mobile.tab.system', '系统'),
      icon: <SettingOutlined />,
      order: 50,
      active: (p) => under(p, '/system'),
    });
  }

  tabs.push({
    key: 'account',
    path: '/account/settings',
    label: t('mobile.tab.me', '我的'),
    icon: <UserOutlined />,
    order: 99,
    active: (p) => under(p, '/account'),
  });

  tabs.sort((a, b) => a.order - b.order);

  return (
    <nav className="sk-mobile-tabbar" aria-label={t('mobile.navAria', '移动端导航')}>
      {tabs.map((tab) => {
        const active = tab.active(pathname);
        return (
          <button
            key={tab.key}
            type="button"
            className={`sk-mobile-tabbar-item${active ? ' is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
            onClick={() => navigate(tab.path, { replace: true })}
          >
            {tab.icon}
            <span className="sk-mobile-tabbar-label">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
