import { useEffect, useMemo, useState } from 'react';
import { Avatar, Badge, Breadcrumb, Button, Dropdown, Input, Layout, Menu, Modal, Result, Spin } from 'antd';
import type { MenuProps } from 'antd';
import { ArrowLeftOutlined, CloudUploadOutlined, DatabaseOutlined, DownloadOutlined, FileTextOutlined, FolderOpenOutlined, GithubOutlined, HomeOutlined, LogoutOutlined, MenuFoldOutlined, MenuUnfoldOutlined, MoonOutlined, ProjectOutlined, QuestionCircleOutlined, ReadOutlined, SearchOutlined, SettingOutlined, SunOutlined, UserOutlined } from '@ant-design/icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { getCurrentUser, getSystem, logout } from '../api';
import { ApiError } from '../api/request';
import type { SystemInfo, UserInfo } from '../api';
import { AUTH_CHANGED_KEY, can, notifyAuthChanged } from '../auth/permissions';
import { clearAnswerStorage, LOGOUT_EVENT } from '../utils/answerStorage';
import ZoomControl from '../components/ZoomControl';
import { applyZoom, readZoom, snapZoom } from '../utils/uiZoom';
import { post } from '../api';
import { useI18n } from '../i18n/I18nProvider';
import LanguageSwitcher from '../components/LanguageSwitcher';
import { useThemeMode } from '../theme/ThemeProvider';
import MobileTabBar from './MobileTabBar';
import NoticeBell from '../components/NoticeBell';
import { PERMISSION_CODES } from '../auth/permission-codes';
import { AiAssistantFloat, AiAssistantProvider } from '../components/AiAssistant';
import HelpCenter from '../components/HelpCenter';
import { resolveHelpRoles } from '../help/roles';
import { isStudentRole, isTeacherRole } from '../auth/roles';
import { useIsMobile } from '../hooks/useIsMobile';
import { getBrandName } from '../config/brand';
import { useFeatureFlag, useFeatureFlags } from '../contexts/FeatureFlagContext';
import { useEnabledFeatures } from '../extensions/FeatureFlagContext';
import AdminOssModal from '../components/AdminOssModal';
import { printAdminConsoleSignature, shouldShowOssAttribution } from '../config/ossMeta';
import RecentExportsDrawer from '../components/RecentExportsDrawer';
import UploadQueueDock from '../components/UploadQueueDock';
import { UploadQueueProvider, useUploadQueue } from '../contexts/UploadQueueContext';
import BrandFooter from '../components/BrandFooter';
import ExtensionSlot from '../extensions/ExtensionSlot';
import { ExtensionRegistry } from '../extensions/registry';
import {
  isMobileImmersivePath,
  isMobileRootPath,
  MobileHeaderProvider,
  resolveMobilePageTitle,
  useDeepLinkBackGuard,
  useReadMobileHeaderBack,
  useReadMobileHeaderTitle,
  useSmartBack,
} from '../navigation/mobileNav';

const { Header, Sider, Content } = Layout;

interface CrumbItem {
  title: string;
  path?: string;
}

function buildBreadcrumbs(
  pathname: string,
  _search: string,
  tr: (key: string, fallback?: string) => string,
): CrumbItem[] {
  if (pathname === '/' || pathname === '/home') return [{ title: tr('menu.home', '首页') }];
  if (pathname === '/teaching/exam') return [{ title: tr('menu.teaching', '教学') }, { title: tr('menu.teaching.exam', '试卷') }];
  if (pathname === '/teaching/classes') return [{ title: tr('menu.teaching', '教学') }, { title: tr('menu.teaching.classes', '班级') }];
  if (pathname.startsWith('/teaching/classes/')) {
    return [
      { title: tr('menu.teaching', '教学') },
      { title: tr('menu.teaching.classes', '班级'), path: '/teaching/classes' },
      { title: tr('breadcrumb.classDetail', '班级详情') },
    ];
  }
  if (pathname === '/survey/list') return [{ title: tr('menu.survey', '问卷') }];
  if (pathname.startsWith('/survey/')) {
    const parts = pathname.split('/').filter(Boolean);
    const id = parts[1];
    const sub = parts[2];
    const base = { title: tr('breadcrumb.project', '问卷/试卷'), path: '/survey/list' };
    if (!sub) return [base, { title: tr('breadcrumb.projectSetting', '项目设置') }];
    const subMap: Record<string, string> = {
      edit: tr('breadcrumb.edit', '题目设计'),
      data: tr('breadcrumb.data', '答卷数据'),
      report: tr('breadcrumb.report', '统计报表'),
      print: tr('breadcrumb.print', '打印预览'),
    };
    return [base, { title: tr('breadcrumb.projectSetting', '项目设置'), path: `/survey/${id}` }, { title: subMap[sub] || sub }];
  }
  if (pathname === '/tasks') return [{ title: tr('menu.tasks', '我的任务') }];
  if (pathname === '/repo/index') return [{ title: tr('menu.repo', '题库中心') }];
  if (pathname === '/repo/book') return [{ title: tr('menu.repo.book', '练习册') }];
  if (pathname.startsWith('/repo/')) {
    return [{ title: tr('menu.repo', '题库中心'), path: '/repo/index' }, { title: tr('breadcrumb.repoDetail', '题库详情') }];
  }
  if (pathname === '/file') return [{ title: tr('menu.file', '文件管理') }];
  if (pathname.startsWith('/system/access')) return [{ title: tr('menu.system', '系统管理') }, { title: tr('menu.system.access', '用户与权限') }];
  if (pathname === '/system/setting') {
    return [{ title: tr('menu.system', '系统管理') }, { title: tr('menu.system.setting', '系统设置') }];
  }
  if (pathname === '/system/notice') return [{ title: tr('menu.system', '系统管理') }, { title: tr('menu.system.notice', '公告管理') }];
  if (pathname === '/system/audit') return [{ title: tr('menu.system', '系统管理') }, { title: tr('menu.system.audit', '操作日志') }];
  if (pathname.startsWith('/account')) return [{ title: tr('breadcrumb.personalCenter', '个人中心') }];
  const extMenu = ExtensionRegistry.getMenus().find(
    (m) => pathname === m.path || pathname.startsWith(`${m.path}/`),
  );
  if (extMenu) {
    const label = extMenu.labelKey ? tr(extMenu.labelKey, extMenu.label) : extMenu.label;
    if (extMenu.section === 'teaching') {
      return [{ title: tr('menu.teaching', '教学') }, { title: label }];
    }
    if (extMenu.section === 'system') {
      return [{ title: tr('menu.system', '系统管理') }, { title: label }];
    }
    return [{ title: label }];
  }
  return [{ title: tr('breadcrumb.workspace', '工作台') }];
}

function resolveSelectedKey(pathname: string, _search: string): string {
  const extMenu = ExtensionRegistry.getMenus().find(
    (m) => pathname === m.path || pathname.startsWith(`${m.path}/`),
  );
  if (extMenu) return extMenu.key;
  if (pathname.startsWith('/teaching/classes')) return '/teaching/classes';
  if (pathname === '/teaching/schedule') return '/teaching/schedule';
  if (pathname.startsWith('/teaching/')) return '/teaching/exam';
  if (pathname.startsWith('/survey/')) return '/survey/list';
  if (pathname.startsWith('/repo/book')) return '/repo/book';
  if (pathname.startsWith('/repo/')) return '/repo/index';
  if (pathname.startsWith('/system/access')) return '/system/access';
  return pathname;
}

interface QuickNavItem {
  key: string;
  label: string;
}

function TransferCenterButton() {
  const { activeCount, processingCount, failedCount, setDrawerOpen } = useUploadQueue();
  const badgeCount = activeCount + processingCount;
  return (
    <Badge count={badgeCount || (failedCount > 0 ? '!' : 0)} size="small" color={badgeCount > 0 ? undefined : '#dc2626'}>
      <Button
        type="text"
        size="small"
        aria-label="传输中心"
        title="传输中心"
        icon={<CloudUploadOutlined />}
        onClick={() => setDrawerOpen(true)}
      />
    </Badge>
  );
}

function MobileHeaderLeft({
  brandName,
  tr,
}: {
  brandName: string;
  tr: (key: string, fallback?: string) => string;
}) {
  const { pathname } = useLocation();
  const smartBack = useSmartBack();
  const customTitle = useReadMobileHeaderTitle();
  const customBack = useReadMobileHeaderBack();
  const isRoot = isMobileRootPath(pathname);
  if (isRoot && !customBack) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <span
          className="bp-title"
          style={{
            fontSize: 13,
            letterSpacing: '0.08em',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {brandName}
        </span>
      </div>
    );
  }
  const title = customTitle || resolveMobilePageTitle(pathname, tr);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 2, minWidth: 0, flex: 1 }}>
      <Button
        type="text"
        size="small"
        className="sk-mobile-header-back"
        aria-label={tr('common.back', '返回上一级')}
        icon={<ArrowLeftOutlined style={{ fontSize: 16 }} />}
        onClick={customBack || smartBack}
        style={{ padding: 0, marginLeft: -6 }}
      />
      <span
        className="bp-title"
        style={{
          fontSize: 14,
          fontWeight: 600,
          letterSpacing: '0.04em',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {title}
      </span>
    </div>
  );
}

function BasicLayoutInner() {
  const [user, setUser] = useState<UserInfo>();
  const [system, setSystem] = useState<SystemInfo>();
  const [collapsed, setCollapsed] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [recentExportsOpen, setRecentExportsOpen] = useState(false);
  const [quickKeyword, setQuickKeyword] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const [ossModalOpen, setOssModalOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  useDeepLinkBackGuard(isMobile);
  const aiEnabled = useFeatureFlag('ai');
  const { flags, loaded: flagsLoaded } = useFeatureFlags();
  const brandName = getBrandName(system);
  const authorities = user?.authorityList ?? [];
  const helpRoles = useMemo(() => resolveHelpRoles(authorities), [authorities]);
  const isSystemAdmin = can(authorities, PERMISSION_CODES.systemSettingUpdate);
  const enabledFeatures = useEnabledFeatures();

  useEffect(() => {
    if (__XURI_OSS_ATTRIBUTION__ && isSystemAdmin && shouldShowOssAttribution(flagsLoaded, flags.pro)) {
      printAdminConsoleSignature(system?.version);
    }
  }, [flagsLoaded, isSystemAdmin, flags.pro, system?.version]);
  const { mode, setMode, toggle } = useThemeMode();
  const { t, setLocale } = useI18n();
  // 页面缩放：整体放大，方便年长老师看清。
  const [zoom, setZoom] = useState<number>(() => readZoom());
  // 缩放跟着账号走：登录后优先用账号里存的档位，没有才用本机上次的值
  const changeTheme = () => {
    const next = mode === 'dark' ? 'light' : 'dark';
    toggle();
    void post('/api/user/ui-theme', { uiTheme: next }).catch(() => undefined);
  };

  const changeZoom = (value: number) => {
    const snapped = snapZoom(value);
    setZoom(snapped);
    void post('/api/user/ui-zoom', { uiZoom: snapped }).catch(() => undefined);
  };
  useEffect(() => {
    applyZoom(zoom);
  }, [zoom]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    Promise.all([getCurrentUser(), getSystem().catch(() => undefined)])
      .then(([u, s]) => {
        if (cancelled) return;
        setUser(u);
        setSystem(s);
        if (u?.uiZoom != null && Number.isFinite(Number(u.uiZoom))) {
          setZoom(snapZoom(Number(u.uiZoom)));
        }

        if (u?.uiTheme === 'light' || u?.uiTheme === 'dark') {
          setMode(u.uiTheme);
        }
        if (u?.uiLocale) {
          setLocale(u.uiLocale);
        }
        document.title = getBrandName(s);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && (err.code === 401 || (err.code >= 40100 && err.code < 40200))) {
          const redirect = encodeURIComponent(location.pathname + location.search);
          navigate(`/user/login?redirect=${redirect}`, { replace: true });
          return;
        }
        setLoadError(err instanceof Error && err.message ? err.message : t('layout.serviceUnavailable', '服务暂时不可用，请稍后重试'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [navigate, reloadTick]);





  useEffect(() => {
    const refreshSystem = () => {
      void getSystem()
        .then((next) => setSystem((prev) => (next ? { ...prev, ...next } : prev)))
        .catch(() => undefined);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === AUTH_CHANGED_KEY) {
        refreshSystem();
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('sk-system-updated', refreshSystem);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('sk-system-updated', refreshSystem);
    };
  }, []);

  /** 菜单按权限过滤（权限串来自 /api/currentUser 的 authorityList）： */
  const items = useMemo(() => {
    const authorities = user?.authorityList ?? [];
    const isAdmin = authorities.includes('ROLE_admin');
    // 用和路由守卫完全一致的 can() 判定（精确权限或显式 domain:*），

    // 点进去被 router 的精确守卫拦成 403。
    const allow = (perm: string) => can(authorities, perm);

    const menu: NonNullable<MenuProps['items']> = [{ key: '/home', icon: <HomeOutlined />, label: t('menu.home', '首页') }];






    const licenseLocked =
      typeof window !== 'undefined' && Boolean((window as unknown as Record<string, unknown>).__XURI_LICENSE_LOCKED__);
    const featureSet = new Set(enabledFeatures.map((f) => f.trim().toLowerCase()));
    const hasMenuFeature = (raw?: string) => {
      if (!raw || !raw.trim() || licenseLocked) return true;
      if (featureSet.has('all') || featureSet.has('*')) return true;
      const reqs = raw
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      return reqs.length === 0 || reqs.some((k) => featureSet.has(k));
    };

    // 用统一角色判定：学员也有 project:list（要看考试），不能据此当老师
    const canTeach = isTeacherRole(authorities);
    const studentOnly = isStudentRole(authorities);
    if (canTeach) {


      const teachingChildren: NonNullable<MenuProps['items']> = [];
      if (allow(PERMISSION_CODES.projectList)) {
        teachingChildren.push({ key: '/teaching/exam', label: t('menu.teaching.exam', '试卷') });
      }
      for (const extMenu of ExtensionRegistry.getMenus()) {
        if (extMenu.section !== 'teaching') continue;
        if (!hasMenuFeature(extMenu.feature)) continue;
        const perms = extMenu.perm ? (Array.isArray(extMenu.perm) ? extMenu.perm : [extMenu.perm]) : [];
        if (perms.length === 0 || perms.some((code) => allow(code))) {
          teachingChildren.push({ key: extMenu.path, label: extMenu.labelKey ? t(extMenu.labelKey, extMenu.label) : extMenu.label });
        }
      }
      if (allow(PERMISSION_CODES.classList)) {
        teachingChildren.push({ key: '/teaching/classes', label: t('menu.teaching.classes', '班级') });
      }
      if (teachingChildren.length > 0) {
        menu.push({ key: '/teaching', icon: <ProjectOutlined />, label: t('menu.teaching', '教学'), children: teachingChildren });
      }
    }

    if (allow(PERMISSION_CODES.projectList) && !studentOnly) {
      menu.push({ key: '/survey/list', icon: <FileTextOutlined />, label: t('menu.survey', '问卷') });
    }


    if (!canTeach && !isAdmin && allow(PERMISSION_CODES.portalStudent)) {
      menu.push({ key: '/tasks', icon: <ProjectOutlined />, label: t('menu.tasks', '我的任务') });
    }

    for (const extMenu of ExtensionRegistry.getMenus()) {
      if (extMenu.section !== 'root') continue;
      if (!hasMenuFeature(extMenu.feature)) continue;
      const perms = extMenu.perm ? (Array.isArray(extMenu.perm) ? extMenu.perm : [extMenu.perm]) : [];
      if (perms.length === 0 || perms.some((code) => allow(code))) {
        menu.push({
          key: extMenu.path,
          icon: <ReadOutlined />,
          label: extMenu.labelKey ? t(extMenu.labelKey, extMenu.label) : extMenu.label,
        });
      }
    }




    if (allow(PERMISSION_CODES.repoList)) {
      menu.push({ key: '/repo/index', icon: <DatabaseOutlined />, label: t('menu.repo', '题库中心') });
    }
    if (allow(PERMISSION_CODES.repoBook)) {
      menu.push({ key: '/repo/book', icon: <ReadOutlined />, label: t('menu.repo.book', '练习册') });
    }

    // 学员不给「文件」入口：他们的资料在考试/班级详情里看，个人空间只对老师开放
    if (allow(PERMISSION_CODES.fileList) && !studentOnly) {
      menu.push({ key: '/file', icon: <FolderOpenOutlined />, label: t('menu.file', '文件管理') });
    }



    const systemChildren: NonNullable<MenuProps['items']> = [];
    if (
      allow(PERMISSION_CODES.systemUserList) ||
      allow(PERMISSION_CODES.systemRoleList) ||
      allow(PERMISSION_CODES.systemDeptList)
    ) {
      systemChildren.push({ key: '/system/access', label: t('menu.system.access', '用户与权限') });
    }
    if (allow(PERMISSION_CODES.systemSettingUpdate)) {
      systemChildren.push({ key: '/system/setting', label: t('menu.system.setting', '系统设置') });
    }

    if (allow(PERMISSION_CODES.noticeManageSystem) || allow(PERMISSION_CODES.noticeManageClass)) {
      systemChildren.push({ key: '/system/notice', label: t('menu.system.notice', '公告管理') });
    }
    if (allow(PERMISSION_CODES.systemLogList)) systemChildren.push({ key: '/system/audit', label: t('menu.system.audit', '操作日志') });
    for (const extMenu of ExtensionRegistry.getMenus()) {
      if (extMenu.section !== 'system') continue;
      if (!hasMenuFeature(extMenu.feature)) continue;
      const perms = extMenu.perm ? (Array.isArray(extMenu.perm) ? extMenu.perm : [extMenu.perm]) : [];
      if (perms.length === 0 || perms.some((code) => allow(code))) {
        systemChildren.push({ key: extMenu.path, label: extMenu.labelKey ? t(extMenu.labelKey, extMenu.label) : extMenu.label });
      }
    }
    if (systemChildren.length > 0) {
      menu.push({ key: '/system', icon: <SettingOutlined />, label: t('menu.system', '系统管理'), children: systemChildren });
    }




    return menu;
  }, [user, t, enabledFeatures]);

  const quickNavItems = useMemo(() => {
    const out: QuickNavItem[] = [];
    const walk = (list: NonNullable<MenuProps['items']>, prefix = '') => {
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const entry = item as { key?: string; label?: string; children?: NonNullable<MenuProps['items']> };
        if (entry.children?.length) {
          walk(entry.children, entry.label ? `${entry.label} / ` : prefix);
        } else if (entry.key && entry.label) {
          out.push({ key: String(entry.key), label: `${prefix}${entry.label}` });
        }
      }
    };
    walk(items);
    out.push({ key: '/account/settings', label: t('layout.profileAndPassword', '个人资料与密码') });
    if (can(authorities, PERMISSION_CODES.systemSettingUpdate)) {
      out.push({ key: '/system/setting?tab=storage', label: '系统设置 / 存储与上传限制' });
      out.push({ key: '/system/setting?tab=protection', label: '系统设置 / 内容防护与导出' });
      out.push({ key: '/system/setting?tab=ai', label: '系统设置 / AI 模型与配额' });
      out.push({ key: '/system/setting?tab=backup', label: '系统设置 / 数据备份与恢复' });
    }
    return out;
  }, [items, authorities, t]);

  const filteredQuickItems = useMemo(() => {
    const q = quickKeyword.trim().toLowerCase();
    if (!q) return quickNavItems;
    return quickNavItems.filter(
      (item) => item.label.toLowerCase().includes(q) || item.key.toLowerCase().includes(q),
    );
  }, [quickNavItems, quickKeyword]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setQuickKeyword('');
        setQuickOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectedKey = resolveSelectedKey(location.pathname, location.search);
  const breadcrumbs = useMemo(
    () => buildBreadcrumbs(location.pathname, location.search, t),
    [location.pathname, location.search],
  );

  if (loading) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (loadError && !user) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Result
          status="error"
          title={t('layout.loadUserFailed', '无法加载用户信息')}
          subTitle={loadError}
          extra={
            <Button type="primary" onClick={() => setReloadTick((v) => v + 1)}>
              {t('layout.retry', '重试')}
            </Button>
          }
        />
      </div>
    );
  }

  const siderWidth = 208;




  const isStudentOnly = isStudentRole(authorities);
  const isImmersiveMobile = isMobile && isMobileImmersivePath(location.pathname);
  const showMobileTabBar = isMobile && !isImmersiveMobile;
  const showFooter = !isMobile || location.pathname.startsWith('/account');

  const canUseAi = can(authorities, PERMISSION_CODES.aiUse) && system?.aiEnabled !== false;

  return (
    <UploadQueueProvider>
    <Layout style={{ minHeight: '100vh', background: 'transparent' }}>
      {!isMobile && (
        <Sider
          breakpoint="md"
          collapsedWidth={0}
          trigger={null}
          collapsible
          collapsed={collapsed}
          onCollapse={setCollapsed}
          theme={mode}
          width={siderWidth}
          style={{
            background: 'var(--bp-nav)',
            borderRight: '1px solid var(--bp-line-soft)',
          }}
        >
          <div
            style={{
              height: 56,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: collapsed ? '0 0 0 18px' : '0 16px',
              borderBottom: '1px solid var(--bp-line-soft)',
              overflow: 'hidden',
              whiteSpace: 'nowrap',
            }}
          >
            {system?.avatar ? (
              <img
                src={system.avatar}
                alt=""
                style={{ width: 20, height: 20, objectFit: 'contain', flex: '0 0 auto' }}
              />
            ) : (
              <span
                style={{
                  width: 18,
                  height: 18,
                  border: '1px solid var(--bp-text)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 9,
                  flex: '0 0 auto',
                }}
              >
                {(system?.name || '云课堂').slice(0, 1)}
              </span>
            )}
            {!collapsed && (
              <span
                className="bp-title"
                style={{ fontSize: 12, letterSpacing: '0.08em', overflow: 'hidden', textOverflow: 'ellipsis' }}
              >
                {brandName}
              </span>
            )}
          </div>
          <Menu
            mode="inline"
            theme={mode}
            items={items}
            selectedKeys={[selectedKey]}
            defaultOpenKeys={['/teaching', '/system']}
            onClick={({ key }) => navigate(key)}
            style={{ background: 'transparent', borderInlineEnd: 0 }}
          />
          {__XURI_OSS_ATTRIBUTION__ && isSystemAdmin && shouldShowOssAttribution(flagsLoaded, flags.pro) && !collapsed && (
            <div
              style={{
                padding: '10px 14px',
                borderTop: '1px solid var(--bp-line-soft)',
                marginTop: 12,
              }}
            >
              <button
                type="button"
                onClick={() => setOssModalOpen(true)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  padding: '6px 8px',
                  borderRadius: 6,
                  border: '1px solid var(--bp-line-soft)',
                  background: 'transparent',
                  color: 'var(--bp-text-soft)',
                  fontSize: 11,
                  cursor: 'pointer',
                }}
                title="查看开源仓库与版本信息（仅系统管理员可见）"
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <GithubOutlined />
                  <span>开源仓库</span>
                </span>
                <span style={{ fontSize: 10, opacity: 0.8 }}>
                  {system?.version ? `v${system.version}` : 'AGPL-3.0'}
                </span>
              </button>
            </div>
          )}
        </Sider>
      )}

      {/* 移动端已有底栏 MobileTabBar，不再渲染侧边抽屉菜单 */}






      {canUseAi && (
        <AiAssistantProvider>
          {aiEnabled && <AiAssistantFloat isMobile={isMobile} />}
        </AiAssistantProvider>
      )}
      <ExtensionSlot name="layout.overlay" slotProps={{ currentUserId: user?.userId, authorities, isMobile }} />

      <Layout style={{ background: 'transparent' }}>
        <Header
          className={isMobile ? 'sk-mobile-header' : undefined}
          style={{
            background: 'var(--bp-nav)',
            height: 56,
            lineHeight: '56px',
            padding: isMobile ? '0 10px' : '0 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: isMobile ? 6 : 12,
            overflow: 'hidden',
            borderBottom: '1px solid var(--bp-line-soft)',
          }}
        >
          {isMobile ? (
            <MobileHeaderLeft brandName={brandName} tr={t} />
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <Button
                type="text"
                size="small"
                icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                aria-label={collapsed ? t('layout.expandSidebar', '展开侧栏菜单') : t('layout.collapseSidebar', '收起侧栏菜单')}
                title={collapsed ? t('layout.expandSidebar', '展开侧栏菜单') : t('layout.collapseSidebar', '收起侧栏菜单')}
                onClick={() => setCollapsed((c) => !c)}
              />
              <Breadcrumb
                style={{ fontSize: 12 }}
                items={breadcrumbs.map((item) => ({
                  title: item.path ? (
                    <a
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(item.path!);
                      }}
                    >
                      {item.title}
                    </a>
                  ) : (
                    item.title
                  ),
                }))}
              />
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 2 : 8, flexShrink: 0 }}>
            {!isMobile && (
              <Button
                type="text"
                size="small"
                aria-label={t('layout.quickJumpShortcut', '快速跳转 (Ctrl+K)')}
                title={t('layout.quickJumpShortcut', '快速跳转 (Ctrl+K)')}
                icon={<SearchOutlined />}
                onClick={() => {
                  setQuickKeyword('');
                  setQuickOpen(true);
                }}
              />
            )}

            {!isMobile && (
              <Button
                type="text"
                size="small"
                aria-label={t('layout.helpAndDocs', '帮助与文档')}
                title={t('layout.helpAndDocs', '帮助与文档')}
                icon={<QuestionCircleOutlined />}
                onClick={() => setHelpOpen(true)}
              />
            )}
            <ExtensionSlot name="admin.header.actions" />
            <ExtensionSlot
              name="layout.top-bar"
              slotProps={{
                currentUserId: user?.userId,
                authorities,
                isMobile,
                onSwitched: () => void getCurrentUser().then(setUser).catch(() => undefined),
              }}
            />
            {!(isMobile && isStudentOnly) && <TransferCenterButton />}
            {!isMobile && can(authorities, PERMISSION_CODES.answerExport) && (
              <Button
                type="text"
                size="small"
                aria-label={t('layout.recentExports', '最近导出任务')}
                title={t('layout.recentExports', '最近导出任务')}
                icon={<DownloadOutlined />}
                onClick={() => setRecentExportsOpen(true)}
              />
            )}
            <NoticeBell authorities={authorities} />
            {!isMobile && <ZoomControl value={zoom} onChange={changeZoom} hideLabel={false} compact={false} />}
            {!isMobile && (
              <LanguageSwitcher
                compact={false}
                onChange={(next) => {
                  void post('/api/user/ui-locale', { uiLocale: next }).catch(() => undefined);
                }}
              />
            )}
            <Button
              type="text"
              size="small"
              aria-label={mode === 'dark' ? t('layout.switchToLight', '切换到亮色模式') : t('layout.switchToDark', '切换到暗色模式')}
              title={mode === 'dark' ? t('layout.switchToLight', '切换到亮色模式') : t('layout.switchToDark', '切换到暗色模式')}
              icon={mode === 'dark' ? <SunOutlined /> : <MoonOutlined />}
              onClick={changeTheme}
            />
            <Dropdown
              menu={{
                items: [
                  { key: 'account', icon: <UserOutlined />, label: t('menu.account', '账号设置') },
                  ...(isMobile
                    ? [
                        { key: 'quick', icon: <SearchOutlined />, label: t('layout.quickJump', '快速跳转') },
                        { key: 'help', icon: <QuestionCircleOutlined />, label: t('layout.helpAndDocs', '帮助与文档') },
                        ...(can(authorities, PERMISSION_CODES.answerExport)
                          ? [{ key: 'exports', icon: <DownloadOutlined />, label: t('layout.recentExports', '最近导出任务') }]
                          : []),
                      ]
                    : []),
                  { type: 'divider' },
                  { key: 'logout', icon: <LogoutOutlined />, label: t('menu.logout', '退出登录') },
                ],
                onClick: async ({ key }) => {
                  if (key === 'logout') {
                    await logout().catch(() => undefined);
                    clearAnswerStorage();
                    window.dispatchEvent(new Event(LOGOUT_EVENT));

                    notifyAuthChanged();
                    navigate('/user/login', { replace: true });
                  } else if (key === 'quick') {
                    setQuickKeyword('');
                    setQuickOpen(true);
                  } else if (key === 'help') {
                    setHelpOpen(true);
                  } else if (key === 'exports') {
                    setRecentExportsOpen(true);
                  } else {
                    navigate('/account/settings');
                  }
                },
              }}
            >
              <span style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <Avatar
                  size={isMobile ? 28 : 32}
                  style={{ background: 'var(--bp-blue-weak)', border: '1px solid var(--bp-line)', flexShrink: 0 }}
                  src={user?.avatar || undefined}
                >
                  {(user?.name || user?.userId || '?').slice(0, 1).toUpperCase()}
                </Avatar>
                {!isMobile && <span style={{ fontSize: 12 }}>{user?.name || user?.userId}</span>}
              </span>
            </Dropdown>
          </div>
        </Header>

        <HelpCenter
          open={helpOpen}
          onClose={() => setHelpOpen(false)}
          roles={helpRoles}
          authorities={authorities}
        />
        {__XURI_OSS_ATTRIBUTION__ && isSystemAdmin && shouldShowOssAttribution(flagsLoaded, flags.pro) && (
          <AdminOssModal
            open={ossModalOpen}
            onClose={() => setOssModalOpen(false)}
            version={system?.version}
          />
        )}

        <Modal
          title={t('layout.quickJumpShortcut', '快速跳转 (Ctrl+K)')}
          open={quickOpen}
          onCancel={() => setQuickOpen(false)}
          footer={null}
          width={420}
          destroyOnHidden
        >
          <Input
            autoFocus
            allowClear
            prefix={<SearchOutlined />}
            placeholder={t('layout.quickJumpPlaceholder', '输入页面名称快速跳转...')}
            value={quickKeyword}
            onChange={(e) => setQuickKeyword(e.target.value)}
            onPressEnter={() => {
              const first = filteredQuickItems[0];
              if (first) {
                setQuickOpen(false);
                navigate(first.key);
              }
            }}
          />
          <div style={{ marginTop: 10, maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {filteredQuickItems.map((item) => (
              <Button
                key={item.key}
                type="text"
                block
                style={{ justifyContent: 'space-between', display: 'flex' }}
                onClick={() => {
                  setQuickOpen(false);
                  navigate(item.key);
                }}
              >
                <span>{item.label}</span>
                <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{item.key}</span>
              </Button>
            ))}
            {filteredQuickItems.length === 0 && (
              <div style={{ padding: 16, textAlign: 'center', fontSize: 12, color: 'var(--bp-text-soft)' }}>
                {t('layout.quickJumpEmpty', '没有匹配的菜单项')}
              </div>
            )}
          </div>
        </Modal>

        <Content
          style={
            isMobile
              ? {
                  margin: isImmersiveMobile ? 0 : '12px 12px 12px',
                  paddingBottom: showMobileTabBar && !showFooter ? 'calc(64px + env(safe-area-inset-bottom, 0px))' : undefined,
                  flex: '1 0 auto',
                }
              : { margin: 16, flex: '1 0 auto' }
          }
        >
          <Outlet context={{ user, system }} />
        </Content>
        {showFooter && (
          <div
            style={{
              marginTop: 'auto',
              ...(showMobileTabBar ? { paddingBottom: 'calc(56px + env(safe-area-inset-bottom, 0px))' } : {}),
            }}
          >
            <BrandFooter variant="admin" />
          </div>
        )}
      </Layout>
      {showMobileTabBar && <MobileTabBar authorities={authorities} />}
      <RecentExportsDrawer open={recentExportsOpen} onClose={() => setRecentExportsOpen(false)} />
      <UploadQueueDock />
    </Layout>
    </UploadQueueProvider>
  );
}

export default function BasicLayout() {
  return (
    <MobileHeaderProvider>
      <BasicLayoutInner />
    </MobileHeaderProvider>
  );
}
