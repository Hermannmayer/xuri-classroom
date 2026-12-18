import './extensions/bootstrap';
import ReactDOM from 'react-dom/client';
import { App as AntApp } from 'antd';
import { I18nProvider } from './i18n/I18nProvider';
import { t } from './i18n';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { ThemeProvider } from './theme/ThemeProvider';
import { FeatureFlagProvider } from './contexts/FeatureFlagContext';
import ExtensionRoot from './extensions/ExtensionRoot';
import Watermark from './components/Watermark';
import CopyGuard from './components/CopyGuard';
import ErrorBoundary from './components/ErrorBoundary';
import './renderer/registerAll';
import './theme/tokens.css';
import './styles/global.css';
import './styles/answer.css';
import './theme/blueprint-motion.css';
import BlueprintBootSplash from './components/BlueprintBootSplash';
import { applyStoredZoom } from './utils/uiZoom';
import { setUnauthorizedHandler } from './api';
import { AntdAppBridge } from './utils/antdFeedback';









setUnauthorizedHandler(() => {
  const path = window.location.pathname;
  if (path.startsWith('/s/') || path === '/setup' || path.startsWith('/user/')) {
    return;
  }
  const redirect = encodeURIComponent(window.location.pathname + window.location.search);
  window.location.replace(`/user/login?redirect=${redirect}`);
});


applyStoredZoom();

const BUILD_RELOAD_KEY = 'sk-web-build-reload';

function metaContent(name: string): string | null {
  return document.querySelector<HTMLMetaElement>('meta[name="' + name + '"]')?.content || null;
}

function isActiveWorkRoute(pathname: string): boolean {
  return (
    pathname.startsWith('/s/') ||
    pathname.includes('/answer') ||
    pathname.includes('/edit') ||
    pathname.includes('/practice') ||
    pathname.includes('/exercise')
  );
}

function hardReload() {
  if (isActiveWorkRoute(window.location.pathname)) return;
  const url = new URL(window.location.href);
  url.searchParams.set('_v', String(Date.now()));
  window.location.replace(url.toString());
}

const initialUrl = new URL(window.location.href);
if (initialUrl.searchParams.has('_v')) {
  initialUrl.searchParams.delete('_v');
  window.history.replaceState(null, '', initialUrl.toString());
}

const BUILD_DISMISSED_KEY = 'sk-web-build-dismissed';

function showStaleBuildBanner(serverVersion?: string) {
  if (serverVersion && sessionStorage.getItem(BUILD_DISMISSED_KEY) === serverVersion) return;
  if (document.getElementById('sk-stale-build')) return;
  const bar = document.createElement('div');
  bar.id = 'sk-stale-build';
  bar.style.cssText =
    'position:fixed;top:calc(env(safe-area-inset-top, 0px) + 8px);left:12px;right:12px;z-index:9999;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;padding:8px 12px;border-radius:0;background:var(--xuri-color-stale-bg);color:var(--xuri-color-stale-text);font:13px/1.6 var(--xuri-font-sans);box-shadow:var(--xuri-shadow-float);';
  const text = document.createElement('span');
  text.textContent = t('staleBuild.message', '系统已更新，但当前页面还是旧版本资源；请联系管理员确认前端是否已更新。');
  bar.appendChild(text);
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = t('staleBuild.reload', '重新加载');
  button.style.cssText = 'border:1px solid currentColor;border-radius:var(--xuri-radius-sm);background:transparent;color:var(--xuri-color-stale-text);padding:2px 10px;cursor:pointer;';
  button.onclick = () => hardReload();
  bar.appendChild(button);
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = '×';
  closeBtn.setAttribute('aria-label', t('staleBuild.dismiss', '关闭提示'));
  closeBtn.style.cssText = 'border:none;background:transparent;color:var(--xuri-color-stale-text);font-size:18px;line-height:1;padding:0 6px;cursor:pointer;';
  closeBtn.onclick = () => {
    if (serverVersion) sessionStorage.setItem(BUILD_DISMISSED_KEY, serverVersion);
    bar.remove();
  };
  bar.appendChild(closeBtn);
  document.body.appendChild(bar);
}

let buildCheckInFlight = false;

/** 旧包检测：后端换了新 jar 时，浏览器可能还拿着旧 index.html；先自动刷新一次，仍不一致再提示 */
async function ensureFreshBuild() {
  if (buildCheckInFlight) return;
  const local = metaContent('app-build');
  if (!local) return;
  buildCheckInFlight = true;
  try {
    const res = await fetch('/api/system/version', {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return;
    const body = (await res.json()) as { data?: { version?: string; webBuild?: string }; version?: string; webBuild?: string };
    const data = body?.data ?? body;
    const localVersion = metaContent('app-version');
    const buildDiffers = Boolean(data?.webBuild && data.webBuild !== local);
    const versionDiffers = Boolean(data?.version && localVersion && data.version !== localVersion);
    if (!buildDiffers && !versionDiffers) {
      sessionStorage.removeItem(BUILD_RELOAD_KEY);
      sessionStorage.removeItem(BUILD_DISMISSED_KEY);
      document.getElementById('sk-stale-build')?.remove();
      return;
    }
    if (isActiveWorkRoute(window.location.pathname)) {
      if (versionDiffers || buildDiffers) {
        showStaleBuildBanner(data?.version || data?.webBuild);
      }
      return;
    }
    if (sessionStorage.getItem(BUILD_RELOAD_KEY) !== local) {
      sessionStorage.setItem(BUILD_RELOAD_KEY, local);
      hardReload();
      return;
    }
    if (versionDiffers) {
      showStaleBuildBanner(data?.version);
    }
  } catch {
    // 版本检查失败不影响正常使用
  } finally {
    buildCheckInFlight = false;
  }
}


void ensureFreshBuild();
window.setInterval(() => void ensureFreshBuild(), 5 * 60 * 1000);
window.addEventListener('focus', () => void ensureFreshBuild());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void ensureFreshBuild();
});

function syncSystemBrand() {
  void fetch('/api/system')
    .then((res) => res.json())
    .then(
      (body: {
        data?: {
          name?: string;
          avatar?: string;
          setting?: { favicon?: string; brandPrimaryColor?: string };
        };
      }) => {
        if (body?.data?.name) document.title = body.data.name;
        const avatar = body?.data?.setting?.favicon || body?.data?.avatar;
        if (avatar) {
          let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
          if (!link) {
            link = document.createElement('link');
            link.rel = 'icon';
            document.head.appendChild(link);
          }
          link.href = avatar;
        }
        const primary = body?.data?.setting?.brandPrimaryColor?.trim();
        if (primary && /^#[0-9a-fA-F]{6}$/.test(primary)) {
          document.documentElement.dataset.brandPrimary = primary;
          document.documentElement.style.setProperty('--xuri-btn-primary-bg', primary);
          document.documentElement.style.setProperty('--xuri-btn-primary-border', primary);
          window.dispatchEvent(new CustomEvent('sk-brand-primary-updated', { detail: primary }));
        } else {
          delete document.documentElement.dataset.brandPrimary;
          document.documentElement.style.removeProperty('--xuri-btn-primary-bg');
          document.documentElement.style.removeProperty('--xuri-btn-primary-border');
          window.dispatchEvent(new CustomEvent('sk-brand-primary-updated', { detail: '' }));
        }
      },
    )
    .catch(() => undefined);
}
syncSystemBrand();
window.addEventListener('sk-system-updated', syncSystemBrand);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <FeatureFlagProvider>
      <ExtensionRoot>
      <ThemeProvider>
        <AntApp>
          <AntdAppBridge />

          <ErrorBoundary>
            <RouterProvider router={router} />
          </ErrorBoundary>

          <BlueprintBootSplash />
          <Watermark />
          <CopyGuard />
        </AntApp>
      </ThemeProvider>
      </ExtensionRoot>
    </FeatureFlagProvider>
  </I18nProvider>,
);
