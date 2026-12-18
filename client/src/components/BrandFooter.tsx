// 统一的站点底栏组件：按页面场景分级渲染（登录/结果页完整版、后台紧凑单行、答题页极简防误触版）。
import { useEffect, useState } from 'react';
import type { SystemInfo } from '../api/types';
import './brand-footer.css';

export type BrandFooterVariant = 'answer' | 'result' | 'app' | 'admin';

export interface BrandFooterProps {
  variant?: BrandFooterVariant;
}

function isSafeUrl(url: string): boolean {
  if (url.startsWith('/')) return !url.startsWith('//');
  return url.startsWith('https://') || url.startsWith('http://');
}

export default function BrandFooter({ variant = 'app' }: BrandFooterProps) {
  const [system, setSystem] = useState<SystemInfo | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch('/api/system', {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return;
        const body = (await res.json()) as { data?: SystemInfo } | SystemInfo;
        const next = (body as { data?: SystemInfo }).data ?? (body as SystemInfo);
        if (active && next && typeof next === 'object') setSystem(next);
      } catch {
        return;
      }
    };
    void load();
    window.addEventListener('sk-system-updated', load);
    return () => {
      active = false;
      window.removeEventListener('sk-system-updated', load);
    };
  }, []);

  if (!system) return null;

  const setting = system.setting;
  if (setting?.footerEnabled === false) return null;
  if (Array.isArray(setting?.footerScopes) && !setting.footerScopes.includes(variant)) {
    return null;
  }

  const name = system.name?.trim() || '';
  const tagline = setting?.footerTagline?.trim() || system.description?.trim() || '';
  const logo = system.avatar?.trim() || '';
  const copyright = setting?.copyright?.trim() || (name ? `© ${new Date().getFullYear()} ${name}` : '');
  const recordNum = setting?.recordNum?.trim() || '';
  const policeRecordNum = setting?.policeRecordNum?.trim() || '';
  const footerNote = setting?.footerNote?.trim() || '';
  const links = (setting?.footerLinks ?? []).filter(
    (link): link is { label: string; url: string } =>
      Boolean(link.label?.trim() && link.url?.trim() && isSafeUrl(link.url.trim())),
  );

  if (!name && !tagline && !copyright && !recordNum && !policeRecordNum && !footerNote && links.length === 0) {
    return null;
  }

  // 答题页：极简单行居中，不展示外链（避免考试期间误点跳出触发切屏防作弊）
  if (variant === 'answer') {
    const items = [copyright || name, footerNote, recordNum, policeRecordNum].filter(Boolean);
    if (items.length === 0) return null;
    return (
      <footer className="xuri-footer xuri-footer--answer" aria-label="站点底栏">
        <div className="xuri-footer__answer-line">
          {items.map((item, idx) => (
            <span key={`${item}-${idx}`} className="xuri-footer__answer-item">
              {item}
            </span>
          ))}
        </div>
      </footer>
    );
  }

  // 后台工作台：紧凑单行底栏，减少工作区纵向占位
  if (variant === 'admin') {
    return (
      <footer className="xuri-footer xuri-footer--admin" aria-label="站点底栏">
        <div className="xuri-footer__admin-row">
          <div className="xuri-footer__admin-meta">
            {copyright && <span>{copyright}</span>}
            {footerNote && <span className="xuri-footer__note">{footerNote}</span>}
            {recordNum && (
              <a className="xuri-footer__record" href="https://beian.miit.gov.cn/" target="_blank" rel="noreferrer">
                {recordNum}
              </a>
            )}
            {policeRecordNum && (
              <a className="xuri-footer__record" href="https://beian.mps.gov.cn/" target="_blank" rel="noreferrer">
                {policeRecordNum}
              </a>
            )}
          </div>
          {links.length > 0 && (
            <nav className="xuri-footer__links" aria-label="底栏链接">
              {links.map((link) => (
                <a
                  key={`${link.label}-${link.url}`}
                  className="xuri-footer__link"
                  href={link.url.trim()}
                  target={link.url.trim().startsWith('http') ? '_blank' : undefined}
                  rel={link.url.trim().startsWith('http') ? 'noreferrer' : undefined}
                >
                  {link.label}
                </a>
              ))}
            </nav>
          )}
        </div>
      </footer>
    );
  }

  // 登录页 / 成绩单结果页：完整品牌底栏
  return (
    <footer className={`xuri-footer xuri-footer--${variant}`} aria-label="站点底栏">
      <div className="xuri-footer__main">
        <div className="xuri-footer__brand">
          {logo ? (
            <img className="xuri-footer__logo" src={logo} alt="" />
          ) : (
            <span className="xuri-footer__mark" aria-hidden="true">
              {(name || '云').slice(0, 1)}
            </span>
          )}
          <div>
            {name && <div className="xuri-footer__name">{name}</div>}
            {tagline && <div className="xuri-footer__tagline">{tagline}</div>}
          </div>
        </div>
        {links.length > 0 && (
          <nav className="xuri-footer__links" aria-label="底栏链接">
            {links.map((link) => (
              <a
                key={`${link.label}-${link.url}`}
                className="xuri-footer__link"
                href={link.url.trim()}
                target={link.url.trim().startsWith('http') ? '_blank' : undefined}
                rel={link.url.trim().startsWith('http') ? 'noreferrer' : undefined}
              >
                {link.label}
              </a>
            ))}
          </nav>
        )}
      </div>
      {(copyright || recordNum || policeRecordNum || footerNote) && (
        <div className="xuri-footer__meta">
          {copyright && <span>{copyright}</span>}
          {footerNote && <span className="xuri-footer__note">{footerNote}</span>}
          {recordNum && (
            <a
              className="xuri-footer__record"
              href="https://beian.miit.gov.cn/"
              target="_blank"
              rel="noreferrer"
            >
              {recordNum}
            </a>
          )}
          {policeRecordNum && (
            <a
              className="xuri-footer__record"
              href="https://beian.mps.gov.cn/"
              target="_blank"
              rel="noreferrer"
            >
              {policeRecordNum}
            </a>
          )}
        </div>
      )}
    </footer>
  );
}
