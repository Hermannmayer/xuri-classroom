/**
 * 轻量级 Markdown / 富文本混合渲染工具：
 * 1. 纯 Markdown（如 GitHub Release 更新说明）完整转换为语义化 HTML；
 * 2. 兼容历史上后端把原始 Markdown 塞进 <p>...</p> 里的系统更新公告，按段落识别并恢复排版；
 * 3. 纯文本摘要剥离残余 Markdown 标记，避免列表预览出现 ## / ** / ` 等符号。
 */

const BLOCK_HTML_START = /^<(?:p|div|h[1-6]|ul|ol|blockquote|pre|table)\b[\s\S]*>/i;
const INNER_BLOCK_TAG = /<(?:h[1-6]|ul|ol|li|pre|blockquote|table|div|p)\b/i;
const INLINE_HTML_TAG = /<(?:strong|b|em|i|u|s|a|img|code|span)\b/i;

const HEADING_LINE = /^(#{1,6})\s+(.+?)\s*#*$/;
const HR_LINE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE_LINE = /^\s*>\s?(.*)$/;
const UL_LINE = /^\s*[-*+]\s+(.+)$/;
const OL_LINE = /^\s*\d+\.\s+(.+)$/;
const TABLE_SEP_LINE = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function renderInline(text: string): string {
  if (!text) return '';
  const codeTokens: string[] = [];
  const masked = text.replace(/`([^`\n]+)`/g, (_, code: string) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  let s = escapeHtml(masked);
  s = s.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
  );
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  s = s.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

  for (let i = 0; i < codeTokens.length; i++) {
    s = s.replace(`\u0000CODE${i}\u0000`, codeTokens[i]);
  }
  return s;
}

function splitTableCells(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map((cell) => cell.trim());
}

/** 将纯 Markdown 文本转为语义化 HTML */
export function markdownToHtml(raw?: string | null): string {
  if (!raw) return '';
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return '';

  const lines = normalized.split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i++;
      continue;
    }

    // 围栏代码块
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      out.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // 分隔线
    if (HR_LINE.test(line)) {
      out.push('<hr />');
      i++;
      continue;
    }

    // 标题（收敛到 h1-h4，与 RichTextContent 白名单一致）
    const hm = trimmed.match(HEADING_LINE);
    if (hm) {
      const level = Math.min(4, hm[1].length);
      out.push(`<h${level}>${renderInline(hm[2])}</h${level}>`);
      i++;
      continue;
    }

    // 引用块
    if (QUOTE_LINE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const qm = lines[i].match(QUOTE_LINE);
        if (!qm) break;
        quoteLines.push(renderInline(qm[1]));
        i++;
      }
      out.push(`<blockquote><p>${quoteLines.join('<br />')}</p></blockquote>`);
      continue;
    }

    // 管道表格
    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP_LINE.test(lines[i + 1])) {
      const headers = splitTableCells(line);
      i += 2;
      const headHtml = headers.map((h) => `<th>${renderInline(h)}</th>`).join('');
      const bodyRows: string[] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        const cells = splitTableCells(lines[i]);
        bodyRows.push(`<tr>${cells.map((c) => `<td>${renderInline(c)}</td>`).join('')}</tr>`);
        i++;
      }
      out.push(`<table><thead><tr>${headHtml}</tr></thead><tbody>${bodyRows.join('')}</tbody></table>`);
      continue;
    }

    // 无序列表
    if (UL_LINE.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const um = lines[i].match(UL_LINE);
        if (!um) break;
        items.push(`<li>${renderInline(um[1])}</li>`);
        i++;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // 有序列表
    if (OL_LINE.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const om = lines[i].match(OL_LINE);
        if (!om) break;
        items.push(`<li>${renderInline(om[1])}</li>`);
        i++;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // 普通段落
    const para: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      const curTrim = cur.trim();
      if (
        !curTrim ||
        curTrim.startsWith('```') ||
        HR_LINE.test(cur) ||
        HEADING_LINE.test(curTrim) ||
        QUOTE_LINE.test(cur) ||
        UL_LINE.test(cur) ||
        OL_LINE.test(cur)
      ) {
        break;
      }
      para.push(renderInline(curTrim));
      i++;
    }
    if (para.length > 0) {
      out.push(`<p>${para.join('<br />')}</p>`);
    }
  }

  return out.join('');
}

function looksLikeMarkdown(text: string): boolean {
  if (!text) return false;
  return (
    /(^|\n)\s*#{1,6}\s+\S/.test(text) ||
    /(^|\n)\s*(?:[-*+]|\d+\.)\s+\S/.test(text) ||
    /(^|\n)\s*>\s+\S/.test(text) ||
    /```/.test(text) ||
    /\*\*[^*\n]+\*\*/.test(text) ||
    /`[^`\n]+`/.test(text) ||
    /\[[^\]]+\]\(https?:\/\/[^)\s]+\)/.test(text)
  );
}

/**
 * 统一格式化公告/更新说明正文：
 * - 纯 Markdown 直接转 HTML；
 * - 已包含 HTML 标签的内容，额外识别并修复被旧版后端包进 <p>...</p> 里的原始 Markdown 段落。
 */
export function formatRichOrMarkdownHtml(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!trimmed) return '';
  if (!BLOCK_HTML_START.test(trimmed)) {
    return markdownToHtml(trimmed);
  }
  return trimmed.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (full, inner: string) => {
    if (INNER_BLOCK_TAG.test(inner) || INLINE_HTML_TAG.test(inner)) {
      return full;
    }
    const text = decodeBasicEntities(inner.replace(/<br\s*\/?>/gi, '\n')).trim();
    if (!looksLikeMarkdown(text)) {
      return full;
    }
    return markdownToHtml(text);
  });
}

/** 剥离 HTML 标签与 Markdown 标记，供列表摘要等纯文本预览使用 */
export function stripMarkdownToPlainText(raw?: string | null): string {
  if (!raw) return '';
  return decodeBasicEntities(
    raw
      .replace(/<(?:\/p|\/div|\/h[1-6]|\/li|br\s*\/?)>/gi, '\n')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/```[a-zA-Z0-9_-]*/g, ' ')
    .replace(/(^|\s)#{1,6}\s+/g, '$1')
    .replace(/(^|\n)\s*>\s?/g, '$1')
    .replace(/(^|\n)\s*(?:[-*+]|\d+\.)\s+/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/~~([^~\n]+)~~/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}


const MD_FEATURE_PATTERNS = [
  /```[\s\S]*?```/,
  /^#{1,6}\s+\S/m,
  /^\s*[-*+]\s+\S/m,
  /^\s*\d+\.\s+\S/m,
  /^\s*>\s+\S/m,
  /^\s*\|?.+\|.+\n\s*\|?\s*:?-{3,}:?/m,
  /\*\*[^*\n]+\*\*/,
  /\$\$[\s\S]+?\$\$/,
  /(?<!\\)\$[^$\n]+?(?<!\\)\$/,
];

/** 启发式判断纯文本是否包含整段 Markdown 语法（避免误转换普通单行文本） */
export function looksLikeWholeMarkdown(raw?: string | null): boolean {
  if (!raw) return false;
  const text = raw.replace(/\r\n/g, '\n').trim();
  if (!text) return false;
  let hits = 0;
  for (const pattern of MD_FEATURE_PATTERNS) {
    if (pattern.test(text)) {
      hits++;
      if (pattern === MD_FEATURE_PATTERNS[0] || pattern === MD_FEATURE_PATTERNS[5] || pattern === MD_FEATURE_PATTERNS[7]) {
        return true;
      }
    }
  }
  return hits >= 1 && (text.includes('\n') || /\*\*[^*\n]+\*\*|(?<!\\)\$[^$\n]+?(?<!\\)\$/.test(text));
}

/** 将整段 Markdown（含 $LaTeX$ 公式与围栏代码块）编译为富文本编辑器可识别的 HTML */
export function markdownToRichHtml(raw?: string | null): string {
  if (!raw) return '';
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  const formulaTokens: string[] = [];
  let inFence = false;

  const processedLines = lines.map((line) => {
    if (line.trim().startsWith('```')) {
      inFence = !inFence;
      return line;
    }
    if (inFence) return line;
    const inlineCodes: string[] = [];
    let masked = line.replace(/`([^`\n]+)`/g, (m) => {
      const idx = inlineCodes.length;
      inlineCodes.push(m);
      return `\u0001IC${idx}\u0001`;
    });
    masked = masked.replace(/\$\$([^\n]+?)\$\$/g, (_, latex: string) => {
      const idx = formulaTokens.length;
      const esc = escapeHtml(latex.trim());
      formulaTokens.push(`<span class="rt-formula" data-formula="${esc}">${esc}</span>`);
      return `\u0001FM${idx}\u0001`;
    });
    masked = masked.replace(/(?<!\\)\$([^$\n]+?)(?<!\\)\$/g, (_, latex: string) => {
      const idx = formulaTokens.length;
      const esc = escapeHtml(latex.trim());
      formulaTokens.push(`<span class="rt-formula" data-formula="${esc}">${esc}</span>`);
      return `\u0001FM${idx}\u0001`;
    });
    for (let i = 0; i < inlineCodes.length; i++) {
      masked = masked.replace(`\u0001IC${i}\u0001`, inlineCodes[i]);
    }
    return masked;
  });

  let joined = processedLines.join('\n');
  const segments = joined.split(/(```[\s\S]*?```)/g);
  joined = segments
    .map((seg, idx) => {
      if (idx % 2 === 1) return seg;
      return seg.replace(/\$\$([\s\S]+?)\$\$/g, (_, latex: string) => {
        const fi = formulaTokens.length;
        const esc = escapeHtml(latex.trim());
        formulaTokens.push(`<span class="rt-formula" data-formula="${esc}">${esc}</span>`);
        return `\u0001FM${fi}\u0001`;
      });
    })
    .join('');

  let html = markdownToHtml(joined);
  for (let i = 0; i < formulaTokens.length; i++) {
    html = html.replace(`\u0001FM${i}\u0001`, formulaTokens[i]);
  }
  return html;
}
