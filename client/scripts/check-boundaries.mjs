#!/usr/bin/env node
// 前端架构边界自动检查脚本（零额外依赖，可直接接入 CI）：
// 1. 禁止 components/layout/features/utils/api/extensions 反向引用 pages/
// 2. 禁止 pages/<A>/ 跨目录引用 pages/<B>/
// 3. 禁止开源底座出现 modules/demo 或废弃的 @xuri-ext-entry 引用
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(__dirname, '../src');
const IMP_RE = /(?:from|import)\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]/g;
const FORBIDDEN_RE = /(?:modules\/demo|@xuri-ext-entry)/;
const STATIC_MODAL_RE = /\bModal\.(?:confirm|info|warning|warn|error|success)\s*\(/;
const STATIC_ANTD_FEEDBACK_IMPORT_RE = /import\s*\{[^}]*\b(?:message|notification)\b[^}]*\}\s*from\s*['"]antd['"]/;

function stripLineComments(text) {
  return text.replace(/^\s*\/\/.*$/gm, '');
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'pro') continue; // 忽略构建时临时挂载的商业扩展目录
      walk(full, out);
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

function resolveImport(baseDir, imp) {
  const cand = path.resolve(baseDir, imp);
  for (const ext of ['', '.ts', '.tsx', '.css', '/index.ts', '/index.tsx']) {
    if (fs.existsSync(cand + ext) && fs.statSync(cand + ext).isFile()) {
      return cand + ext;
    }
  }
  return null;
}

const errors = [];
const files = walk(SRC);
const RESTRICTED_TOP = new Set(['components', 'layout', 'features', 'utils', 'api', 'extensions']);

for (const fp of files) {
  const rel = path.relative(SRC, fp).replace(/\\/g, '/');
  const parts = rel.split('/');
  const top = parts[0];
  const isTestFile = /\.(?:test|spec)\.(?:ts|tsx)$/.test(rel);
  const txt = fs.readFileSync(fp, 'utf8');
  const codeTxt = stripLineComments(txt);

  if (FORBIDDEN_RE.test(txt)) {
    errors.push(`[FORBIDDEN] ${rel} 包含已移除的演示/废弃扩展引用`);
  }
  if (isTestFile) continue;

  if (rel !== 'utils/antdFeedback.ts' && STATIC_MODAL_RE.test(codeTxt)) {
    errors.push(`[THEME-SAFE] ${rel} 禁止调用静态 Modal.confirm/info/warning/warn/error/success，请改用 App.useApp() 或 appModal`);
  }
  if (rel !== 'utils/antdFeedback.ts' && STATIC_ANTD_FEEDBACK_IMPORT_RE.test(codeTxt)) {
    errors.push(`[THEME-SAFE] ${rel} 禁止直接从 antd 导入静态 message/notification，请改用 App.useApp() 或 utils/antdFeedback`);
  }

  for (const m of txt.matchAll(IMP_RE)) {
    const imp = m[1] || m[2];
    if (!imp) continue;
    const target = resolveImport(path.dirname(fp), imp);
    if (!target) continue;
    const tRel = path.relative(SRC, target).replace(/\\/g, '/');
    if (RESTRICTED_TOP.has(top) && tRel.startsWith('pages/')) {
      errors.push(`[REVERSE-LAYER] ${rel} -> ${tRel}`);
    }
    if (rel.startsWith('pages/') && tRel.startsWith('pages/')) {
      const pA = parts.length > 2 ? parts[1] : '';
      const tParts = tRel.split('/');
      const pB = tParts.length > 2 ? tParts[1] : '';
      if (pA && pB && pA !== pB) {
        errors.push(`[CROSS-PAGE] ${rel} -> ${tRel}`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`前端架构边界检查失败（共 ${errors.length} 处违规）：`);
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}
console.log(`前端架构边界检查通过（已扫描 ${files.length} 个文件，0 违规）。`);
