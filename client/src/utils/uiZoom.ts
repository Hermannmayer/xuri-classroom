/** 全局界面缩放：一处控制，全站生效 */
export const ZOOM_OPTIONS = [
  { value: 0.9, label: '小', pct: '90%' },
  { value: 1, label: '中', pct: '100%' },
  { value: 1.15, label: '大', pct: '115%' },
  { value: 1.3, label: '特大', pct: '130%' },
] as const;
export const ZOOM_PRESETS = [0.9, 1, 1.15, 1.3] as const;
export const ZOOM_MIN = ZOOM_PRESETS[0];
export const ZOOM_MAX = ZOOM_PRESETS[ZOOM_PRESETS.length - 1];
export const ZOOM_KEY = 'sk-zoom';


export function snapZoom(value: number): number {
  if (!Number.isFinite(value)) return 1;
  let best: number = ZOOM_PRESETS[1];
  let bestDiff = Math.abs(value - best);
  for (const preset of ZOOM_PRESETS) {
    const diff = Math.abs(value - preset);
    if (diff < bestDiff) {
      best = preset;
      bestDiff = diff;
    }
  }
  return best;
}

export function readZoom(): number {
  try {
    return snapZoom(Number(localStorage.getItem(ZOOM_KEY)) || 1);
  } catch {
    return 1;
  }
}

const MOBILE_MQ = '(max-width: 767.98px)';
let mobileListenerBound = false;

function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(MOBILE_MQ).matches;
}

/** 应用缩放（桌面端挂到 html.style.zoom；移动端改用 --sk-font-scale 避免破坏视口与 fixed 坐标系） */
export function applyZoom(value: number): number {
  const snapped = snapZoom(value);
  const root = document.documentElement;
  if (isMobileViewport()) {
    root.style.zoom = '';
    const rootPx = Number.parseFloat(getComputedStyle(root).fontSize) || 16;
    const effective = rootPx > 18 ? Math.min(snapped, 1.15) : snapped;
    root.style.setProperty('--sk-font-scale', String(effective));
  } else {
    root.style.zoom = String(snapped);
    root.style.setProperty('--sk-font-scale', '1');
  }
  try {
    localStorage.setItem(ZOOM_KEY, String(snapped));
  } catch {
    // 隐私模式下 localStorage 可能不可写，忽略即可
  }
  return snapped;
}

/** 启动时调用一次，并监听视口断点切换重算缩放策略 */
export function applyStoredZoom(): void {
  applyZoom(readZoom());
  if (!mobileListenerBound && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    mobileListenerBound = true;
    const mq = window.matchMedia(MOBILE_MQ);
    const onChange = () => {
      applyZoom(readZoom());
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
    }
  }
}
