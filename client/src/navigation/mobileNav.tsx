// 移动端导航基建：路由父子层级、吸顶 AppBar 动态标题、智能返回、深链哨兵与弹窗侧滑关闭。
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ExtensionRegistry } from '../extensions/registry';

interface SentinelState {
  __xuriSentinel?: boolean;
  __xuriBackClose?: string;
  parentPath?: string;
  idx?: number;
}

const STATIC_ROOT_PATHS = new Set<string>([
  '/',
  '/home',
  '/tasks',
  '/repo/index',
  '/account/settings',
  '/teaching',
  '/system',
]);

function normalizePath(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

/** 判定当前路径是否为移动端一级根页面（底栏 Tab 入口） */
export function isMobileRootPath(pathname: string): boolean {
  const p = normalizePath(pathname);
  if (STATIC_ROOT_PATHS.has(p)) return true;
  const extMenus = ExtensionRegistry.getMenus();
  for (const m of extMenus) {
    if (m.mobileTab?.enabled && normalizePath(m.path) === p) {
      return true;
    }
  }
  return false;
}

/** 判定当前路径是否为移动端沉浸式二级页面（隐藏底栏与 AI 悬浮球） */
export function isMobileImmersivePath(pathname: string): boolean {
  const p = normalizePath(pathname);
  if (/^\/learning\/vod-courses\/[^/]+$/.test(p)) return true;
  if (p === '/repo/book/practice') return true;
  if (/^\/exercise\/practice\/[^/]+$/.test(p)) return true;
  if (/^\/s\/[^/]+$/.test(p) || /^\/s\/[^/]+\/[^/]+$/.test(p)) return true;
  return false;
}

/** 解析子页面的逻辑父级路由，防止边缘侧滑跳出到站外 */
export function resolveParentRoute(pathname: string): string {
  const p = normalizePath(pathname);
  if (/^\/learning\/vod-courses\/[^/]+$/.test(p)) return '/learning/vod-courses';
  if (p === '/repo/book/practice') return '/repo/book';
  if (p === '/repo/book') return '/repo/index';
  if (/^\/repo\/[^/]+\/(practice|report|questions)/.test(p)) return '/repo/index';
  if (/^\/exercise\/practice\/[^/]+$/.test(p)) return '/tasks';
  if (p === '/notice') return '/home';
  if (/^\/teaching\/vod-courses\/[^/]+\/(edit|report)$/.test(p)) return '/teaching/courses';
  if (p === '/teaching/vod-courses' || p === '/teaching/schedule') return '/teaching/courses';
  if (/^\/teaching\/[^/]+\/[^/]+$/.test(p)) {
    const parts = p.split('/').filter(Boolean);
    return `/teaching/${parts[1]}`;
  }
  if (/^\/teaching\/[^/]+$/.test(p)) return '/teaching';
  if (/^\/survey\/[^/]+\/[^/]+$/.test(p)) {
    const parts = p.split('/').filter(Boolean);
    return `/survey/${parts[1]}`;
  }
  if (/^\/survey\/[^/]+$/.test(p) && p !== '/survey/list') return '/survey/list';
  if (p === '/survey/list') return '/home';
  if (p === '/project/trash') return '/tasks';
  if (/^\/system\/[^/]+$/.test(p)) return '/system';
  if (/^\/account\/[^/]+$/.test(p) && p !== '/account/settings') return '/account/settings';
  return '/home';
}

/** 解析移动端吸顶 AppBar 的精简页面标题 */
export function resolveMobilePageTitle(
  pathname: string,
  tr: (key: string, fallback?: string) => string,
): string {
  const p = normalizePath(pathname);
  if (p === '/' || p === '/home') return tr('menu.home', '首页');
  if (p === '/tasks') return tr('menu.tasks', '我的任务');
  if (p === '/notice') return tr('notice.center', '通知中心');
  if (p === '/repo/index') return tr('menu.repo', '题库中心');
  if (p === '/repo/book') return tr('menu.repo.book', '练习册');
  if (p === '/repo/book/practice') return '错题练习';
  if (/^\/repo\/[^/]+\/practice$/.test(p)) return '题库练习';
  if (/^\/repo\/[^/]+\/report$/.test(p)) return '题库报表';
  if (/^\/repo\/[^/]+\/questions/.test(p)) return '题目管理';
  if (/^\/exercise\/practice\/[^/]+$/.test(p)) return '练习';
  if (/^\/learning\/vod-courses\/[^/]+$/.test(p)) return '课程播放';
  if (p === '/learning/vod-courses') return '我的课程';
  if (p === '/teaching') return tr('menu.teaching', '教学');
  if (p === '/teaching/exam') return tr('menu.teaching.exam', '试卷');
  if (p === '/teaching/classes') return tr('menu.teaching.classes', '班级');
  if (p.startsWith('/teaching/classes/')) return tr('breadcrumb.classDetail', '班级详情');
  if (p === '/survey/list') return tr('menu.survey', '问卷');
  if (/^\/survey\/[^/]+\/edit$/.test(p)) return tr('breadcrumb.edit', '题目设计');
  if (/^\/survey\/[^/]+\/data$/.test(p)) return tr('breadcrumb.data', '答卷数据');
  if (/^\/survey\/[^/]+\/report$/.test(p)) return tr('breadcrumb.report', '统计报表');
  if (/^\/survey\/[^/]+\/print$/.test(p)) return tr('breadcrumb.print', '打印预览');
  if (/^\/survey\/[^/]+$/.test(p)) return tr('breadcrumb.projectSetting', '项目设置');
  if (p === '/system') return tr('menu.system', '系统管理');
  if (p.startsWith('/system/access')) return tr('menu.system.access', '用户与权限');
  if (p === '/system/setting') return tr('menu.system.setting', '系统设置');
  if (p === '/system/notice') return tr('menu.system.notice', '公告管理');
  if (p === '/system/audit') return tr('menu.system.audit', '操作日志');
  if (p.startsWith('/account')) return tr('breadcrumb.personalCenter', '个人中心');
  if (p === '/file') return tr('menu.file', '文件管理');
  if (p === '/project/trash') return '回收站';
  const extMenu = ExtensionRegistry.getMenus().find(
    (m) => p === normalizePath(m.path) || p.startsWith(`${normalizePath(m.path)}/`),
  );
  if (extMenu) {
    return extMenu.labelKey ? tr(extMenu.labelKey, extMenu.label) : extMenu.label;
  }
  return tr('breadcrumb.workspace', '工作台');
}

interface MobileHeaderCtxValue {
  customTitle: string | undefined;
  setCustomTitle: (title: string | undefined) => void;
  customBackHandler: (() => void) | null;
  setCustomBackHandler: (handler: (() => void) | null) => void;
}

const MobileHeaderContext = createContext<MobileHeaderCtxValue | null>(null);

export function MobileHeaderProvider({ children }: { children: ReactNode }) {
  const [customTitle, setCustomTitle] = useState<string | undefined>(undefined);
  const [customBackHandler, setCustomBackHandler] = useState<(() => void) | null>(null);
  return (
    <MobileHeaderContext.Provider
      value={{ customTitle, setCustomTitle, customBackHandler, setCustomBackHandler }}
    >
      {children}
    </MobileHeaderContext.Provider>
  );
}

/** 详情页向移动端吸顶 AppBar 上报动态标题（卸载时自动清理） */
export function useMobileHeaderTitle(title?: string): void {
  const ctx = useContext(MobileHeaderContext);
  const setCustomTitle = ctx?.setCustomTitle;
  useEffect(() => {
    if (!setCustomTitle) return;
    setCustomTitle(title || undefined);
    return () => setCustomTitle(undefined);
  }, [setCustomTitle, title]);
}

export function useReadMobileHeaderTitle(): string | undefined {
  return useContext(MobileHeaderContext)?.customTitle;
}

/** 页面向移动端吸顶 AppBar 注册自定义返回拦截逻辑（卸载或传入 null 时自动清理） */
export function useMobileHeaderBack(handler?: (() => void) | null): void {
  const ctx = useContext(MobileHeaderContext);
  const setCustomBackHandler = ctx?.setCustomBackHandler;
  const handlerRef = useRef<(() => void) | null>(handler ?? null);
  handlerRef.current = handler ?? null;
  const active = Boolean(handler);

  useEffect(() => {
    if (!setCustomBackHandler) return;
    if (!active) {
      setCustomBackHandler(null);
      return;
    }
    const wrapped = () => {
      handlerRef.current?.();
    };
    setCustomBackHandler(() => wrapped);
    return () => setCustomBackHandler(null);
  }, [setCustomBackHandler, active]);
}

export function useReadMobileHeaderBack(): (() => void) | null {
  return useContext(MobileHeaderContext)?.customBackHandler ?? null;
}

/** 智能返回：站内正常进入则后退，外部直达则回到逻辑父级路由 */
export function useSmartBack(fallback?: string): () => void {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return useCallback(() => {
    const state = window.history.state as SentinelState | null;
    if (state?.__xuriSentinel) {
      navigate(fallback || state.parentPath || resolveParentRoute(pathname), { replace: true });
      return;
    }
    const idx = state?.idx;
    if (typeof idx === 'number' && idx > 0) {
      navigate(-1);
    } else {
      navigate(fallback || resolveParentRoute(pathname), { replace: true });
    }
  }, [navigate, pathname, fallback]);
}

/** 深层直达哨兵：移动端直接打开非根页面时注入虚拟父级历史记录，边缘侧滑先回到上一级 */
export function useDeepLinkBackGuard(isMobile: boolean, customParent?: string): void {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const injectedRef = useRef<string>('');

  useEffect(() => {
    if (!isMobile) return;
    if (isMobileRootPath(pathname)) return;
    const state = (window.history.state as SentinelState | null) ?? {};
    if (typeof state.idx === 'number' && state.idx > 0) return;
    if (state.__xuriSentinel) return;
    if (injectedRef.current === pathname) return;

    const parentPath = customParent || resolveParentRoute(pathname);
    const currentUrl = window.location.href;
    injectedRef.current = pathname;

    try {
      window.history.replaceState(
        { ...state, __xuriSentinel: true, parentPath },
        '',
        currentUrl,
      );
      window.history.pushState(
        { ...state, __xuriSentinel: false, parentPath },
        '',
        currentUrl,
      );
    } catch {
      return;
    }

    const onPopState = (ev: PopStateEvent) => {
      const nextState = ev.state as SentinelState | null;
      if (nextState?.__xuriSentinel && nextState.parentPath) {
        navigate(nextState.parentPath, { replace: true });
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [isMobile, pathname, customParent, navigate]);
}

/** 移动端弹窗/抽屉返回关闭：打开时压入轻量标记，边缘侧滑优先关闭弹窗而非离开页面 */
export function useMobileBackClose(open: boolean, onClose: () => void, isMobile = true): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const tokenRef = useRef<string | null>(null);
  const closedByPopRef = useRef(false);

  useEffect(() => {
    if (!isMobile || !open) return;
    const token = `bk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    tokenRef.current = token;
    closedByPopRef.current = false;

    try {
      const prev = (window.history.state as SentinelState | null) ?? {};
      window.history.pushState({ ...prev, __xuriBackClose: token }, '', window.location.href);
    } catch {
      tokenRef.current = null;
      return;
    }

    const onPopState = () => {
      if (tokenRef.current === token) {
        closedByPopRef.current = true;
        tokenRef.current = null;
        onCloseRef.current();
      }
    };
    window.addEventListener('popstate', onPopState);

    return () => {
      window.removeEventListener('popstate', onPopState);
      if (tokenRef.current === token && !closedByPopRef.current) {
        tokenRef.current = null;
        const st = window.history.state as SentinelState | null;
        if (st?.__xuriBackClose === token) {
          window.history.back();
        }
      }
    };
  }, [open, isMobile]);
}
