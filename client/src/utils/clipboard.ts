/**
 * 跨浏览器剪贴板复制工具：
 * 1. HTTPS / localhost 安全上下文优先使用 navigator.clipboard.writeText；
 * 2. 信创内网 HTTP 部署或旧版 Safari / Firefox 自动降级为 textarea + document.execCommand('copy')。
 */
export async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 安全上下文权限受限时继续尝试 execCommand 降级
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
