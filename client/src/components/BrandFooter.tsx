// 统一的站点底栏组件：展示站点名称、标语、版权、备案号与自定义链接。
import { useEffect, useState } from 'react';
import type { SystemInfo } from '../api/types';
import './brand-footer.css';

export interface BrandFooterProps {
  variant?: 'answer' | 'result' | 'app' | 'admin';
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

  const name = system.name?.trim() || '';
  const tagline = setting?.footerTagline?.trim() || system.description?.trim() || '';
  const logo = system.avatar?.trim() || '';
  const copyright = setting?.copyright?.trim() || (name ? `© ${new Date().getFullYear()} ${name}` : '');
  const recordNum = setting?.recordNum?.trim() || '';
  const links = (setting?.footerLinks ?? []).filter(
    (link): link is { label: string; url: string } =>
      Boolean(link.label?.trim() && link.url?.trim() && isSafeUrl(link.url.trim())),
  );

  if (!name && !tagline && !copyright && !recordNum && links.length === 0) return null;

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
                href={link.url}
                target={link.url.startsWith('http') ? '_blank' : undefined}
                rel={link.url.startsWith('http') ? 'noreferrer' : undefined}
              >
                {link.label}
              </a>
            ))}
          </nav>
        )}
      </div>
      {(copyright || recordNum) && (
        <div className="xuri-footer__meta">
          {copyright && <span>{copyright}</span>}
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
        </div>
      )}
    </footer>
  );
}
