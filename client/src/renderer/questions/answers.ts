/** 题型答案格式的唯一出口（与后端一致，改这里就够）： */
import type { Attribute, DataSource, SurveySchema } from '../../schema/types';
import { isOptionSelected, type AnswerValue } from '../types';

export interface Option {
  label: string;
  value: string;
  rich?: boolean;
}

/** 选项标签是否按富文本渲染：导入/AI 写入的图片、加粗等 HTML */
export function isRichOptionLabel(label?: string): boolean {
  return Boolean(label && /<\/?(?:img|p|br|strong|b|em|i|u|s|strike|span|div|ul|ol|li|table|a)\b/i.test(label));
}

/** 下拉/答案下拉等纯文本位置的选项摘要：去掉 HTML，只保留可读文字 */
export function optionPlainText(label?: string): string {
  const text = (label ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text || '（图片选项）';
}

/** dataSource → 选项；value 即后端 answer 里的 optionId */
export function toOptions(dataSource?: DataSource[]): Option[] {
  return (dataSource ?? []).map(({ label, value }) => ({
    label,
    value,
    rich: isRichOptionLabel(label),
  }));
}

/** 取一道题的选项，带兜底；richTitle 以选项节点上的属性为准 */
export function optionsOf(schema: SurveySchema): Option[] {
  const children = new Map((schema.children ?? []).map((child) => [child.id, child]));
  const fromDataSource = toOptions(schema.dataSource);
  if (fromDataSource.length) {
    return fromDataSource.map((option) => {
      const child = children.get(option.value);
      const rich = Boolean(child?.attribute?.richTitle) || option.rich;
      return {
        ...option,
        label: rich && child?.title ? child.title : option.label,
        rich,
      };
    });
  }
  return (schema.children ?? [])
    .filter((child) => Boolean(child.id) && String(child.title ?? '').trim() !== '')
    .map((child) => ({
      label: child.title ?? '',
      value: child.id,
      rich: Boolean(child.attribute?.richTitle) || isRichOptionLabel(child.title),
    }));
}

/** 已选的 optionId（key 存在即选中，不看值真假） */
export function selectedIds(answer: AnswerValue, options: Option[]): string[] {
  return options.filter((o) => isOptionSelected(answer, o.value)).map((o) => o.value);
}

/** 单选题答案：{ [optionId]: true } */
export function optionAnswer(option: Option): Record<string, true> {
  return { [option.value]: true };
}

/** 多选题答案：只保留选中的 option，退选即删 key */
export function answersOf(options: Option[], ids: string[]): Record<string, true> {
  const picked = new Set(ids.map(String));
  const out: Record<string, true> = {};
  for (const o of options) if (picked.has(o.value)) out[o.value] = true;
  return out;
}

/** 填空题的"空位"节点 id：后端 answer 的 key 就是它（见 AnswerServiceImpl 造 schema 的方式） */
export function blankId(schema: Partial<SurveySchema>): string | undefined {
  return schema.children?.[0]?.id;
}


export function blankAnswer(id: string | undefined, text: string): AnswerValue {
  return id ? { [id]: text } : text;
}

export function blankText(answer: AnswerValue, id?: string): string {
  if (typeof answer === 'string') return answer;
  if (id && answer && typeof answer === 'object' && !Array.isArray(answer)) {
    const raw = (answer as Record<string, unknown>)[id];
    return typeof raw === 'string' ? raw : '';
  }
  return '';
}

/* ---------------- 多空填空 ---------------- */

/** 多空填空答案：{ [空位id]: 文本 }；空位列表来自 schema.children */
export function blankValues(answer: AnswerValue): Record<string, string> {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return {};
  const out: Record<string, string> = {};
  for (const [id, raw] of Object.entries(answer)) if (typeof raw === 'string') out[id] = raw;
  return out;
}




export type MatrixAnswer = Record<string, Record<string, unknown>>;

export function matrixAnswer(answer: AnswerValue): MatrixAnswer {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return {};
  const out: MatrixAnswer = {};
  for (const [rowId, row] of Object.entries(answer)) {
    if (row && typeof row === 'object' && !Array.isArray(row)) out[rowId] = row as Record<string, unknown>;
  }
  return out;
}


export function matrixColumns(schema: Partial<SurveySchema>): Option[] {
  const columns = toOptions(schema.dataSource);
  if (columns.length) return columns;
  return (schema.children ?? []).map((child) => ({ label: child.title, value: child.id }));
}

/** 点格子：单选整行替换，多选切 key；行内无选中时删掉该行，避免后端把空对象当已答 */
export function matrixPick(
  answer: AnswerValue,
  rowId: string,
  colId: string,
  multiple: boolean,
): MatrixAnswer {
  const matrix = matrixAnswer(answer);
  const row = { ...(matrix[rowId] ?? {}) };
  if (multiple) {
    if (Object.prototype.hasOwnProperty.call(row, colId)) delete row[colId];
    else row[colId] = true;
  } else {
    for (const key of Object.keys(row)) delete row[key];
    row[colId] = true;
  }
  if (Object.keys(row).length) matrix[rowId] = row;
  else delete matrix[rowId];
  return matrix;
}

export function matrixCell(answer: AnswerValue, rowId: string, colId: string): unknown {
  return matrixAnswer(answer)[rowId]?.[colId];
}

export function matrixText(answer: AnswerValue, rowId: string, colId: string): string {
  const raw = matrixCell(answer, rowId, colId);
  return typeof raw === 'string' ? raw : '';
}

/** 矩阵填空：空格子删 key，与选择类保持同一套"无 key = 未答"语义 */
export function matrixSetText(
  answer: AnswerValue,
  rowId: string,
  colId: string,
  text: string,
): MatrixAnswer {
  const matrix = matrixAnswer(answer);
  const row = { ...(matrix[rowId] ?? {}) };
  if (text) row[colId] = text;
  else delete row[colId];
  if (Object.keys(row).length) matrix[rowId] = row;
  else delete matrix[rowId];
  return matrix;
}

/* ---------------- NPS / 级联 / 地址 ---------------- */

/** 单选类答案里的第一个 key（NPS/级联答案都只有一个 key） */
export function firstSelectedId(answer: AnswerValue): string | undefined {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return undefined;
  return Object.keys(answer)[0];
}

/** NPS 分值：attribute.npsStartNum 起、npsTotalNum 个，默认 0..10 */
export function npsRange(attribute?: Attribute): number[] {
  const start = Number(attribute?.npsStartNum);
  const total = Number(attribute?.npsTotalNum);
  const from = Number.isFinite(start) ? start : 0;
  const count = Number.isFinite(total) && total >= 2 ? Math.min(total, 21) : 11;
  return Array.from({ length: count }, (_, i) => from + i);
}

/** 级联答案：{ [末级value]: 末级label }；反查路径给 antd Cascader 回填 */
export function cascaderPath(dataSource: DataSource[] | undefined, leaf: string): string[] {
  const walk = (nodes: DataSource[] | undefined, path: string[]): string[] | undefined => {
    for (const node of nodes ?? []) {
      const next = [...path, node.value];
      if (node.value === leaf && !node.children?.length) return next;
      const found = walk(node.children, next);
      if (found) return found;
    }
    return undefined;
  };
  return walk(dataSource, []) ?? [];
}

export function cascaderLabel(dataSource: DataSource[] | undefined, leaf: string): string | undefined {
  for (const node of dataSource ?? []) {
    if (node.value === leaf) return node.label;
    const found = cascaderLabel(node.children, leaf);
    if (found !== undefined) return found;
  }
  return undefined;
}


export function addressText(answer: AnswerValue, questionId: string): string {
  if (typeof answer === 'string') return answer;
  if (answer && typeof answer === 'object' && !Array.isArray(answer)) {
    const raw = (answer as Record<string, unknown>)[questionId];
    return typeof raw === 'string' ? raw : '';
  }
  return '';
}

export function addressAnswer(questionId: string, text: string): Record<string, string> {
  return { [questionId]: text };
}

/** 评分题范围来自 attribute.scope（默认 [0,5]，与原前端一致），Rate 星数取上限 */
export function scoreMax(scope?: string): number {
  const m = /[([]\s*(\d*)\s*,\s*(\d*)\s*[)\]]/.exec(scope ?? '');
  const max = m ? Number(m[2]) : NaN;
  return Number.isFinite(max) && max > 0 ? max : 5;
}

/** ---------------- 输入校验：按 attribute.dataType 限制与校验 ---------------- */

function textLimitMax(textLimit?: string): number | undefined {
  const m = /[([]\s*(\d*)\s*,\s*(\d*)\s*[)\]]/.exec(textLimit ?? '');
  const max = m ? Number(m[2]) : NaN;
  return Number.isFinite(max) && max > 0 ? max : undefined;
}

export interface InputRule {
  inputMode?: 'numeric' | 'tel' | 'email' | 'decimal' | 'text';
  maxLength?: number;

  filter?: (raw: string) => string;

  validate?: (value: string) => string | undefined;
}

const CHINA_PROVINCE_CODES = new Set([
  '11', '12', '13', '14', '15',
  '21', '22', '23',
  '31', '32', '33', '34', '35', '36', '37',
  '41', '42', '43', '44', '45', '46',
  '50', '51', '52', '53', '54',
  '61', '62', '63', '64', '65',
  '71', '81', '82', '91',
]);

const ID_CARD_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
const ID_CARD_CHECKS = '10X98765432';

/** 校验 18 位中国大陆居民身份证号（GB 11643-1999：省级代码 + 真实出生日期 + 第 18 位加权校验码） */
export function isValidChinaIdCard(raw: string): boolean {
  const code = raw.trim().toUpperCase();
  if (!/^\d{17}[\dX]$/.test(code)) return false;
  if (!CHINA_PROVINCE_CODES.has(code.slice(0, 2))) return false;
  const year = Number(code.slice(6, 10));
  const month = Number(code.slice(10, 12));
  const day = Number(code.slice(12, 14));
  const maxYear = new Date().getFullYear() + 1;
  if (year < 1900 || year > maxYear || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) return false;
  let sum = 0;
  for (let i = 0; i < 17; i += 1) sum += Number(code[i]) * ID_CARD_WEIGHTS[i];
  return ID_CARD_CHECKS[sum % 11] === code[17];
}

export function isValidChinaMobile(raw: string): boolean {
  return /^1[3-9]\d{9}$/.test(raw.trim());
}

export function inputRule(dataType?: string, textLimit?: string): InputRule {
  const limit = textLimitMax(textLimit);
  switch (dataType) {
    case 'number':
      return {
        inputMode: 'decimal',
        maxLength: limit,
        filter: (s) => s.replace(/[^\d.-]/g, ''),
        validate: (v) => (v && !/^-?\d+(\.\d+)?$/.test(v.trim()) ? '请输入有效的数字' : undefined),
      };
    case 'mobile':
      return {
        inputMode: 'tel',
        maxLength: 11,
        filter: (s) => s.replace(/\D/g, ''),
        validate: (v) => (v && !isValidChinaMobile(v) ? '请输入正确的 11 位手机号' : undefined),
      };
    case 'idCard':
      return {
        maxLength: 18,
        filter: (s) => s.replace(/[^\dXx]/g, '').toUpperCase(),
        validate: (v) => (v && !isValidChinaIdCard(v) ? '请输入有效的 18 位身份证号' : undefined),
      };
    case 'email':
      return {
        inputMode: 'email',
        maxLength: limit,
        validate: (v) => (v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? '邮箱格式不正确' : undefined),
      };
    case 'chinese':
      return { maxLength: limit, filter: (s) => s.replace(/[^\u4e00-\u9fa5]/g, '') };
    case 'alphabet':
      return { maxLength: limit, filter: (s) => s.replace(/[^a-zA-Z]/g, '') };
    case 'password':
      return { maxLength: limit };
    default:
      return { maxLength: limit };
  }
}

function parseRangeBounds(raw?: string): { min?: number; max?: number } {
  if (!raw) return {};
  const m = /[([]\s*(-?\d*(?:\.\d+)?)\s*,\s*(-?\d*(?:\.\d+)?)\s*[)\]]/.exec(raw);
  if (!m) return {};
  const min = m[1] !== '' ? Number(m[1]) : undefined;
  const max = m[2] !== '' ? Number(m[2]) : undefined;
  return {
    min: min !== undefined && Number.isFinite(min) ? min : undefined,
    max: max !== undefined && Number.isFinite(max) ? max : undefined,
  };
}

function checkTextLimit(text: string, limitRaw?: string): string | undefined {
  if (!limitRaw) return undefined;
  const { min, max } = parseRangeBounds(limitRaw);
  if (min !== undefined && text.length < min) return `至少输入 ${min} 个字`;
  if (max !== undefined && text.length > max) return `最多输入 ${max} 个字`;
  return undefined;
}

/** 交卷前统一格式校验（覆盖填空/简答/多空字数、多选项数、数值范围与小数位） */
export function validateQuestionAnswer(schema: SurveySchema, value: AnswerValue): string | undefined {
  if (schema.type === 'Checkbox') {
    const count = selectedIds(value, optionsOf(schema)).length;
    if (count === 0) return undefined;
    const { min, max } = parseRangeBounds(schema.attribute?.answerLimit);
    if (min !== undefined && count < min) return `至少选择 ${min} 项`;
    if (max !== undefined && count > max) return `最多选择 ${max} 项`;
    return undefined;
  }

  if (schema.type === 'Textarea') {
    const text = blankText(value, blankId(schema)).trim();
    if (!text) return undefined;
    return checkTextLimit(text, schema.attribute?.textLimit);
  }

  if (schema.type === 'MultipleBlank' || schema.type === 'HorzBlank') {
    const blanks = blankValues(value);
    for (const raw of Object.values(blanks)) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const err = checkTextLimit(trimmed, schema.attribute?.textLimit);
      if (err) return err;
    }
    return undefined;
  }

  if (schema.type !== 'FillBlank') return undefined;
  const text = blankText(value, blankId(schema)).trim();
  if (!text) return undefined;
  const rule = inputRule(schema.attribute?.dataType, schema.attribute?.textLimit);
  const err = rule.validate?.(text);
  if (err) return err;

  const limitErr = checkTextLimit(text, schema.attribute?.textLimit);
  if (limitErr) return limitErr;

  const scopeRaw = schema.attribute?.scope;
  const scaleRaw = schema.attribute?.numericScale;
  const needNumeric = Boolean(scopeRaw) || (typeof scaleRaw === 'number' && Number.isFinite(scaleRaw) && scaleRaw >= 0);
  if (needNumeric) {
    if (!/^-?\d+(\.\d+)?$/.test(text)) {
      return '请输入有效的数字';
    }
    const num = Number(text);
    if (scopeRaw) {
      const { min, max } = parseRangeBounds(scopeRaw);
      if (min !== undefined && num < min) return `数值不能小于 ${min}`;
      if (max !== undefined && num > max) return `数值不能大于 ${max}`;
    }
    if (typeof scaleRaw === 'number' && Number.isFinite(scaleRaw) && scaleRaw >= 0) {
      const scale = Math.floor(scaleRaw);
      const dotIndex = text.indexOf('.');
      const decimals = dotIndex >= 0 ? text.length - dotIndex - 1 : 0;
      if (decimals > scale) {
        return scale === 0 ? '请输入整数' : `最多保留 ${scale} 位小数`;
      }
    }
  }
  return undefined;
}
