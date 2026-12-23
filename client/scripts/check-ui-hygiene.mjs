// 静态 UI 规范门禁：禁止业务代码直接调用脱离 ConfigProvider 主题上下文的静态 Modal.* 方法。
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('../src', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const IGNORE_FILES = new Set(['utils/antdFeedback.ts']);
const BAD_MODAL_RE = /\bModal\.(confirm|warning|warn|info|error|success)\s*\(/g;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

const hits = [];
for (const file of walk(ROOT)) {
  const rel = relative(ROOT, file).replace(/\\/g, '/');
  if (IGNORE_FILES.has(rel)) continue;
  const content = readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('//')) continue;
    BAD_MODAL_RE.lastIndex = 0;
    const match = BAD_MODAL_RE.exec(line);
    if (match) {
      hits.push(`${rel}:${i + 1}: 禁止静态调用 Modal.${match[1]}(...)，请改用 appModal 或 App.useApp()`);
    }
  }
}

if (hits.length > 0) {
  console.error('\n[check-ui-hygiene] 发现脱离主题上下文的静态弹窗调用：');
  for (const h of hits) console.error('  ' + h);
  process.exit(1);
}
console.log('[check-ui-hygiene] OK');
