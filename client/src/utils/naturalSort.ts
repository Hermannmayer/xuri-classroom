// 中文与数字混合自然排序工具（支持第一章/第二章/第十章、第2讲/第10讲及上/中/下序次）。

const CN_DIGIT_MAP: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

const CN_UNIT_MAP: Record<string, number> = {
  十: 10,
  百: 100,
  千: 1000,
};

const PART_RANK: Record<string, number> = {
  上: 1,
  前: 1,
  甲: 1,
  中: 2,
  乙: 2,
  下: 3,
  后: 3,
  丙: 3,
};

const SEGMENT_RE = /(\d+|[零〇一二两三四五六七八九十百千]+)/g;
const zhCollator = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' });

function parseChineseNumber(raw: string): number {
  let section = 0;
  let num = 0;
  let hasUnit = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch in CN_DIGIT_MAP) {
      num = CN_DIGIT_MAP[ch];
    } else if (ch in CN_UNIT_MAP) {
      hasUnit = true;
      section += (num === 0 ? 1 : num) * CN_UNIT_MAP[ch];
      num = 0;
    }
  }
  if (!hasUnit && raw.length > 1) {
    let val = 0;
    for (let i = 0; i < raw.length; i += 1) {
      if (raw[i] in CN_DIGIT_MAP) val = val * 10 + CN_DIGIT_MAP[raw[i]];
    }
    return val;
  }
  return section + num;
}

function tokenize(text: string): Array<{ num?: number; text?: string }> {
  const tokens: Array<{ num?: number; text?: string }> = [];
  let last = 0;
  SEGMENT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = SEGMENT_RE.exec(text)) !== null) {
    if (m.index > last) tokens.push({ text: text.slice(last, m.index) });
    const raw = m[0];
    const num = /^\d+$/.test(raw) ? Number(raw) : parseChineseNumber(raw);
    tokens.push({ num });
    last = m.index + raw.length;
  }
  if (last < text.length) tokens.push({ text: text.slice(last) });
  return tokens;
}

/** 按中文数字与阿拉伯数字自然序比较两个字符串。 */
export function naturalCompareZh(a: string | undefined | null, b: string | undefined | null): number {
  const sa = a ?? '';
  const sb = b ?? '';
  if (sa === sb) return 0;
  const ta = tokenize(sa);
  const tb = tokenize(sb);
  const len = Math.min(ta.length, tb.length);
  for (let i = 0; i < len; i += 1) {
    const pa = ta[i];
    const pb = tb[i];
    if (pa.num !== undefined && pb.num !== undefined) {
      if (pa.num !== pb.num) return pa.num - pb.num;
      continue;
    }
    if (pa.text !== undefined && pb.text !== undefined) {
      if (pa.text === pb.text) continue;
      const minLen = Math.min(pa.text.length, pb.text.length);
      for (let k = 0; k < minLen; k += 1) {
        const ca = pa.text[k];
        const cb = pb.text[k];
        if (ca === cb) continue;
        const ra = PART_RANK[ca] || 0;
        const rb = PART_RANK[cb] || 0;
        if (ra > 0 && rb > 0 && ra !== rb) return ra - rb;
        const cmp = zhCollator.compare(ca, cb);
        if (cmp !== 0) return cmp;
      }
      if (pa.text.length !== pb.text.length) return pa.text.length - pb.text.length;
      continue;
    }
    return pa.num !== undefined ? -1 : 1;
  }
  return ta.length - tb.length;
}

/** 对数组按名称字段返回自然排序后的新副本。 */
export function sortByNaturalName<T>(items: T[], getName: (item: T) => string | undefined | null): T[] {
  return [...items].sort((a, b) => naturalCompareZh(getName(a), getName(b)));
}
