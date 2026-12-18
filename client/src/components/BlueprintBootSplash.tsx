// 0.65s 极速职培考务载入过场（OSS v2.12.4）：
// - 同标签页 sessionStorage 仅首次进入播放一次，点击任意处立即跳过；
// - 考试作答页 (/s/)、纯静态模式 (data-xuri-visual-theme="classic") 或后台关闭 (data-xuri-login-fx="off") 时自动不渲染。
import { useEffect, useState } from 'react';

const SESSION_KEY = 'xuri-boot-splash-seen';

function shouldSkipSplash(): boolean {
  if (typeof window === 'undefined') return true;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
  const path = window.location.pathname || '';
  if (path.startsWith('/s/') || path.startsWith('/setup')) return true;
  const ds = document.documentElement.dataset;
  if (ds.xuriVisualTheme === 'classic' || ds.xuriLoginFx === 'off') return true;
  try {
    if (window.sessionStorage.getItem(SESSION_KEY) === '1') return true;
  } catch {
    return true;
  }
  return false;
}

export default function BlueprintBootSplash() {
  const [visible, setVisible] = useState(() => !shouldSkipSplash());
  const [leaving, setLeaving] = useState(false);
  const [readyText, setReadyText] = useState('正在初始化题库与教学环境…');
  const [brandTitle, setBrandTitle] = useState(() => document.title || '旭日云课堂');

  useEffect(() => {
    if (!visible) return;
    try {
      window.sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // ignore
    }
    const syncTitle = () => {
      if (document.title) setBrandTitle(document.title);
    };
    window.addEventListener('sk-system-updated', syncTitle);

    const t1 = window.setTimeout(() => setReadyText('已就绪'), 420);
    const t2 = window.setTimeout(() => setLeaving(true), 560);
    const t3 = window.setTimeout(() => setVisible(false), 780);

    return () => {
      window.removeEventListener('sk-system-updated', syncTitle);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      className={`xuri-boot-splash${leaving ? ' xuri-boot-splash--leaving' : ''}`}
      onClick={() => {
        setLeaving(true);
        window.setTimeout(() => setVisible(false), 160);
      }}
      role="status"
      aria-label="系统加载中"
    >
      <div className="xuri-boot-splash__bar" />
      <div className="xuri-boot-splash__card">
        <div className="xuri-boot-splash__sweep" />
        <div className="xuri-boot-splash__title">{brandTitle}</div>
        <div className="xuri-boot-splash__sub">在线考务与题库教学平台</div>
        <div className="xuri-boot-splash__status">{readyText}</div>
      </div>
    </div>
  );
}
