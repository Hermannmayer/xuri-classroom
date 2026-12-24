// 零新增依赖的前端纯逻辑测试运行器：使用 esbuild 打包为 Node 20+ 兼容 ESM 后交由 node:test 执行。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(__dirname, '../src');

function findTests(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'pro') continue;
      findTests(full, out);
    } else if (/\.test\.(?:ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const entryPoints = findTests(SRC).sort();
if (entryPoints.length === 0) {
  console.log('未发现任何 *.test.ts 文件');
  process.exit(0);
}

const started = Date.now();
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xuri-fe-test-'));
try {
  await build({
    entryPoints,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outdir: outDir,
    outbase: SRC,
    outExtension: { '.js': '.mjs' },
    logLevel: 'silent',
    external: ['node:*'],
  });

  const compiled = entryPoints.map((file) => {
    const rel = path.relative(SRC, file).replace(/\.(?:ts|tsx)$/, '.mjs');
    return path.join(outDir, rel);
  });

  const result = spawnSync(process.execPath, ['--test', ...compiled], {
    stdio: 'inherit',
  });
  const elapsed = ((Date.now() - started) / 1000).toFixed(2);
  console.log(`\n[fe-test] ${entryPoints.length} 个测试文件执行完成，耗时 ${elapsed}s`);
  process.exit(result.status ?? 1);
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
