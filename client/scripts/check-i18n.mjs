#!/usr/bin/env node
/**
 * i18n consistency & coverage gatekeeper for xuri-classroom.
 *
 * Checks:
 *  1. 100% key symmetry between client/src/i18n/locales/zh-CN.json and en-US.json.
 *  2. No empty string values in either locale file.
 *  3. Interpolation placeholder parity ({var}) between zh-CN and en-US.
 *  4. Per-module hardcoded Chinese coverage report (fails only with --strict).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, '..');
const localesDir = path.join(clientRoot, 'src', 'i18n', 'locales');
const strict = process.argv.includes('--strict');

const zhPath = path.join(localesDir, 'zh-CN.json');
const enPath = path.join(localesDir, 'en-US.json');

const zh = JSON.parse(fs.readFileSync(zhPath, 'utf8'));
const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));

const zhKeys = Object.keys(zh);
const enKeys = Object.keys(en);
const zhSet = new Set(zhKeys);
const enSet = new Set(enKeys);

const missingInEn = zhKeys.filter((k) => !enSet.has(k));
const missingInZh = enKeys.filter((k) => !zhSet.has(k));
const emptyInZh = zhKeys.filter((k) => typeof zh[k] !== 'string' || zh[k].trim() === '');
const emptyInEn = enKeys.filter((k) => typeof en[k] !== 'string' || en[k].trim() === '');

const placeholderRe = /\{(\w+)\}/g;
const getPlaceholders = (s) => [...String(s).matchAll(placeholderRe)].map((m) => m[1]).sort().join(',');
const placeholderMismatches = zhKeys.filter(
  (k) => enSet.has(k) && getPlaceholders(zh[k]) !== getPlaceholders(en[k]),
);

let failed = false;
if (missingInEn.length) {
  failed = true;
  console.error(`[i18n] Missing in en-US.json (${missingInEn.length}):`, missingInEn.slice(0, 20));
}
if (missingInZh.length) {
  failed = true;
  console.error(`[i18n] Missing in zh-CN.json (${missingInZh.length}):`, missingInZh.slice(0, 20));
}
if (emptyInZh.length) {
  failed = true;
  console.error(`[i18n] Empty values in zh-CN.json (${emptyInZh.length}):`, emptyInZh.slice(0, 20));
}
if (emptyInEn.length) {
  failed = true;
  console.error(`[i18n] Empty values in en-US.json (${emptyInEn.length}):`, emptyInEn.slice(0, 20));
}
if (placeholderMismatches.length) {
  failed = true;
  console.error(`[i18n] Placeholder mismatch (${placeholderMismatches.length}):`, placeholderMismatches.slice(0, 20));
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

console.log(
  `[i18n] Locale keys: zh-CN=${zhKeys.length}, en-US=${enKeys.length} | symmetry=${failed ? 'FAIL' : 'OK'}`,
);
console.log(
  `[i18n] Remaining hardcoded Chinese scan: ${filesWithZh}/${totalFiles} files (${totalZhLines} lines)`,
);

if (failed || (strict && totalZhLines > 0)) {
  process.exit(1);
}
