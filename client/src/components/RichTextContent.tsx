import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type Ref } from 'react';
import { Image } from 'antd';
import DOMPurify from 'dompurify';

const BLANK_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

const ALLOWED_TAGS = [
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'ul', 'ol', 'li', 'a', 'img',
  'code', 'pre', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'hr', 'span', 'div', 'table',
  'thead', 'tbody', 'tr', 'th', 'td',
];
const ALLOWED_ATTR = [
  'href', 'target', 'rel', 'src', 'alt', 'width', 'height', 'class', 'style',
  'data-formula', 'data-question-ref',
];

const SANITIZE_CONFIG = {
  ALLOWED_TAGS,
  ALLOWED_ATTR,
  FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'form', 'input', 'video'],
  FORBID_ATTR: ['onerror', 'onload', 'onclick'],
};

const SAFE_STYLE_PROPS = new Set([
  'color',
  'background-color',
  'font-size',
  'font-weight',
  'font-style',
  'text-align',
  'text-decoration',
]);

let styleHookInstalled = false;
function ensureSafeStyleHook() {
  if (styleHookInstalled) return;
  styleHookInstalled = true;
  DOMPurify.addHook('uponSanitizeAttribute', (_node, data) => {
    if (data.attrName !== 'style') return;
    const kept = data.attrValue
      .split(';')
      .map((decl) => decl.trim())
      .filter((decl) => {
        const idx = decl.indexOf(':');
        if (idx <= 0) return false;
        const prop = decl.slice(0, idx).trim().toLowerCase();
        const val = decl.slice(idx + 1).trim().toLowerCase();
        if (!SAFE_STYLE_PROPS.has(prop)) return false;
        if (val.includes('url(') || val.includes('expression(') || val.includes('javascript:')) return false;
        return true;
      });
    if (kept.length === 0) {
      data.keepAttr = false;
    } else {
      data.attrValue = kept.join('; ');
    }
  });
}

export interface RichTextContentProps {
  html?: string;
  style?: CSSProperties;
  className?: string;
  /** 行内渲染（选项标签等）：根节点用 span，避免在 button 里生成 div */
  inline?: boolean;
  /** 是否挂点击放大；选项内部关闭，避免点击图片时误触选项 */
  zoomable?: boolean;
  /** 自定义图片点击（选项内使用），优先于内置 lightbox */
  onImageClick?: (src: string) => void;
}

/** 只读富文本：消毒后渲染，并把 [data-formula] 用 KaTeX 渲染 */
function RichTextContent({
  html,
  style,
  className,
  inline = false,
  zoomable = true,
  onImageClick,
}: RichTextContentProps) {
  const ref = useRef<HTMLElement>(null);
  const [previewSrc, setPreviewSrc] = useState<string>();
  const clean = useMemo(() => {
    ensureSafeStyleHook();
    return DOMPurify.sanitize(html ?? '', SANITIZE_CONFIG);
  }, [html]);

  useEffect(() => {
    if (!zoomable && !onImageClick) return;
    const root = ref.current;
    if (!root) return;
    const images = Array.from(root.querySelectorAll<HTMLImageElement>('img'));
    for (const image of images) {
      image.title = '点击放大查看';
      image.style.cursor = 'zoom-in';
      image.tabIndex = 0;
      image.setAttribute('role', 'button');
    }
    const openImage = (target: EventTarget | null) => {
      if (!(target instanceof HTMLImageElement)) return false;
      const src = target.currentSrc || target.src;
      if (!src) return false;
      if (onImageClick) onImageClick(src);
      else setPreviewSrc(src);
      return true;
    };
    const onClick = (event: MouseEvent) => {
      if (openImage(event.target)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (openImage(event.target)) event.preventDefault();
    };
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKeyDown);
    return () => {
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKeyDown);
    };
  }, [clean, zoomable, onImageClick]);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const formulas = Array.from(root.querySelectorAll<HTMLElement>('[data-formula]'));
    if (!formulas.length) return;
    let alive = true;
    // @ts-expect-error CSS side-effect import
    void Promise.all([import('katex'), import('katex/dist/katex.min.css')])
      .then(([{ default: katex }]) => {
      if (!alive) return;
      formulas.forEach((element) => {
        const latex = element.getAttribute('data-formula') || '';
        if (!latex.trim()) return;
        try {
          katex.render(latex, element, { throwOnError: false, displayMode: false });
        } catch {

          element.textContent = latex;
        }
      });
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [clean]);

  const mergedClassName = className ? `rich-text-content ${className}` : 'rich-text-content';
  const content = {
    className: mergedClassName,
    style: { color: 'var(--bp-text)', ...style },
    dangerouslySetInnerHTML: { __html: clean },
  };

  return (
    <>
      {inline ? (
        <span ref={ref as unknown as Ref<HTMLSpanElement>} {...content} />
      ) : (
        <div ref={ref as unknown as Ref<HTMLDivElement>} {...content} />
      )}
      {zoomable && !onImageClick && (
        <Image
          src={previewSrc ?? BLANK_IMAGE}
          alt=""
          style={{ display: 'none' }}
          preview={{
            visible: Boolean(previewSrc),
            onVisibleChange: (visible) => {
              if (!visible) setPreviewSrc(undefined);
            },
          }}
        />
      )}
    </>
  );
}

export default memo(RichTextContent);
