#!/usr/bin/env node
/**
 * i18n consistency & coverage gatekeeper for xuri-classroom.
 *
 * Automatically discovers ALL *.json locale packs under client/src/i18n/locales/
 * and checks:
 *  1. 100% key symmetry against the base locale (zh-CN.json).
 *  2. No empty string values in any locale file.
 *  3. Interpolation placeholder parity ({var}) across all locales.
 *  4. Remaining hardcoded Chinese scan across client/src (fails only with --strict).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, '..');
const localesDir = path.join(clientRoot, 'src', 'i18n', 'locales');
const strict = process.argv.includes('--strict');

const localeFiles = fs
  .readdirSync(localesDir)
  .filter((f) => f.endsWith('.json'))
  .sort();

if (!localeFiles.includes('zh-CN.json')) {
  console.error('[i18n] Base locale zh-CN.json not found in', localesDir);
  process.exit(1);
}

const packs = Object.fromEntries(
  localeFiles.map((f) => [f.replace(/\.json$/, ''), JSON.parse(fs.readFileSync(path.join(localesDir, f), 'utf8'))]),
);

const baseLocale = 'zh-CN';
const baseKeys = Object.keys(packs[baseLocale]);
const baseSet = new Set(baseKeys);
const placeholderRe = /\{(\w+)\}/g;
const getPlaceholders = (s) => [...String(s).matchAll(placeholderRe)].map((m) => m[1]).sort().join(',');

let failed = false;

for (const [code, dict] of Object.entries(packs)) {
  const keys = Object.keys(dict);
  const keySet = new Set(keys);
  const empty = keys.filter((k) => typeof dict[k] !== 'string' || dict[k].trim() === '');
  if (empty.length) {
    failed = true;
    console.error(`[i18n] Empty values in ${code}.json (${empty.length}):`, empty.slice(0, 20));
  }
  if (code === baseLocale) continue;

  const missing = baseKeys.filter((k) => !keySet.has(k));
  const extra = keys.filter((k) => !baseSet.has(k));
  const mismatches = baseKeys.filter(
    (k) => keySet.has(k) && getPlaceholders(packs[baseLocale][k]) !== getPlaceholders(dict[k]),
  );

  if (missing.length) {
    failed = true;
    console.error(`[i18n] Missing in ${code}.json (${missing.length}):`, missing.slice(0, 20));
  }
  if (extra.length) {
    failed = true;
    console.error(`[i18n] Extra keys in ${code}.json not in ${baseLocale}.json (${extra.length}):`, extra.slice(0, 20));
  }
  if (mismatches.length) {
    failed = true;
    console.error(`[i18n] Placeholder mismatch in ${code}.json (${mismatches.length}):`, mismatches.slice(0, 20));
  }
}

// Scan hardcoded Chinese lines across client/src (excluding i18n/)
const zhCharRe = /[\u4e00-\u9fff]/;
let totalFiles = 0;
let filesWithZh = 0;
let totalZhLines = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full === path.join(clientRoot, 'src', 'i18n')) continue;
      walk(full);
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      totalFiles += 1;
      const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
      let hits = 0;
      for (const ln of lines) {
        const s = ln.trim();
        if (s.startsWith('//') || s.startsWith('*') || s.startsWith('/*')) continue;
        if (zhCharRe.test(ln)) hits += 1;
      }
      if (hits > 0) {
        filesWithZh += 1;
        totalZhLines += hits;
      }
    }
  }
}

walk(path.join(clientRoot, 'src'));

const summary = Object.entries(packs)
  .map(([k, v]) => `${k}=${Object.keys(v).length}`)
  .join(', ');
console.log(`[i18n] Discovered ${localeFiles.length} locale pack(s): ${summary} | symmetry=${failed ? 'FAIL' : 'OK'}`);
console.log(`[i18n] Remaining hardcoded Chinese scan: ${filesWithZh}/${totalFiles} files (${totalZhLines} lines)`);

if (failed || (strict && totalZhLines > 0)) {
  process.exit(1);
}
