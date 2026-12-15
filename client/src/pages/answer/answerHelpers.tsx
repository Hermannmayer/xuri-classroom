/**
 * 公开答题页辅助函数、大纲转换与练习模式即时判题反馈组件。
 */
import type { PublicQuestionOutline, PublicProjectView } from '../../schema/project';
import type { FlatQuestion } from '../../schema/flatten';
import { isEmptyAnswer } from '../../schema/empty';
import type { DataSource, SurveySchema } from '../../schema/types';
import type { AnswerValue } from '../../renderer/types';
import { blankId } from '../../renderer/questions/answers';

export const ERROR_ANSWER_CHANGE_DISABLED = 4020;
export const ANSWERER_NAME_KEY = 'sk-answerer-name';

export function answerPlainText(value: AnswerValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map((item) => answerPlainText(item as AnswerValue)).filter(Boolean).join(' ');
  if (typeof value !== 'object') return String(value);
  return Object.values(value as Record<string, unknown>)
    .map((item) => (typeof item === 'string' ? item : ''))
    .filter(Boolean)
    .join(' ');
}

export function formFieldIds(p?: PublicProjectView): string[] {
  return (p?.survey?.children ?? []).map((c) => c.id);
}

export async function mapWithConcurrency<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  let cursor = 0;
  const run = async () => {
    while (cursor < items.length) {
      const index = cursor++;
      await worker(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}

export function calculatedAnswer(schema: SurveySchema, result: number): AnswerValue {
  const text = String(result);
  const id = blankId(schema);
  return schema.type === 'FillBlank' && id ? { [id]: text } : text;
}

export type AnswerOutlineItem = PublicQuestionOutline & {
  fileIds?: string[];
  fileTitle?: string;
  fileDisplay?: 'auto' | 'download';
  answerMode?: 'none' | 'upload' | 'text' | 'choice';
  multiple?: boolean;
  dataSource?: DataSource[];
  maxFileCount?: number;
  maxFileSize?: number;
  rows?: number;
};

export type AnswerFlowNode =
  | { kind: 'question'; question: FlatQuestion; parentId?: string }
  | { kind: 'material'; schema: SurveySchema; parentId?: string }
  | { kind: 'structure'; schema: SurveySchema; parentId?: string };

export function fileAnswerable(answerMode?: string): boolean {
  return answerMode === 'upload' || answerMode === 'text' || answerMode === 'choice';
}

export function structureNodeForCanvas(node: SurveySchema): SurveySchema {
  if (node.type !== 'QuestionSet') return node;
  return { ...node, children: [] };
}

export function structureSchemaFromOutline(item: AnswerOutlineItem): SurveySchema {
  return {
    id: item.id,
    title: item.title ?? '',
    type: item.type,
    attribute: {
      ...(item.type === 'Remark' ? { content: item.content ?? '' } : {}),
      ...(item.visibleRule ? { visibleRule: item.visibleRule } : {}),
    },
  };
}

export function materialSchemaFromOutline(item: AnswerOutlineItem): SurveySchema {
  return {
    id: item.id,
    title: '文件资料',
    type: 'File',
    attribute: {
      fileIds: Array.isArray(item.fileIds) ? item.fileIds : [],
      fileTitle: item.fileTitle,
      fileDisplay: item.fileDisplay,
      answerMode: item.answerMode,
      multiple: item.multiple,
      maxFileCount: item.maxFileCount,
      maxFileSize: item.maxFileSize,
      rows: item.rows,
      ...(item.visibleRule ? { visibleRule: item.visibleRule } : {}),
    },
    dataSource: item.dataSource,
  };
}

export async function fetchLoggedIn(): Promise<boolean> {
  try {
    const res = await fetch('/api/currentUser', {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (res.status === 401) return false;
    const json = (await res.json()) as { code?: number; data?: { authorityList?: string[] } };
    return json.code === 200 && (json.data?.authorityList?.length ?? 0) > 0;
  } catch {
    return false;
  }
}

export const PRACTICE_CHOICE_TYPES: ReadonlySet<string> = new Set(['Radio', 'Checkbox', 'Select', 'Judge']);

export function pickedOptionIds(value: AnswerValue): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  return Object.entries(value as Record<string, unknown>)
    .filter(([, picked]) => picked === true || picked === 1 || (typeof picked === 'string' && picked !== ''))
    .map(([optionId]) => optionId);
}

export function practiceCorrectText(schema: SurveySchema): string {
  if (PRACTICE_CHOICE_TYPES.has(schema.type)) {
    return (schema.children ?? [])
      .filter((child) => Boolean((child.attribute?.examCorrectAnswer ?? '').trim()))
      .map(
        (child) =>
          schema.dataSource?.find((option) => option.value === child.id)?.label ?? child.title ?? child.id,
      )
      .join('、');
  }
  return (schema.attribute?.examCorrectAnswer ?? schema.children?.[0]?.attribute?.examCorrectAnswer ?? '').trim();
}

export function practiceVerdict(schema: SurveySchema, value: AnswerValue): boolean | null {
  if (isEmptyAnswer(value)) return null;
  if (PRACTICE_CHOICE_TYPES.has(schema.type)) {
    const correct = (schema.children ?? [])
      .filter((child) => Boolean((child.attribute?.examCorrectAnswer ?? '').trim()))
      .map((child) => child.id);
    if (!correct.length) return null;
    const picked = pickedOptionIds(value);
    if (!picked.length) return null;
    const expected = new Set(correct);
    return picked.length === correct.length && picked.every((id) => expected.has(id));
  }
  if (schema.type === 'FillBlank' || schema.type === 'Textarea') {
    const expected = practiceCorrectText(schema);
    if (!expected) return null;
    let actual = '';
    if (typeof value === 'string') {
      actual = value.trim();
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      const first = Object.values(value as Record<string, unknown>).find(
        (v) => typeof v === 'string' && v.trim(),
      );
      if (typeof first === 'string') actual = first.trim();
    }
    if (!actual) return null;
    const candidates = expected
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean);
    return schema.attribute?.examMatchRule === 'contain'
      ? candidates.some((item) => actual.includes(item))
      : candidates.some((item) => item === actual);
  }
  return null;
}

export function PracticeFeedback({
  schema,
  value,
  touched,
  timedOut = false,
}: {
  schema: SurveySchema;
  value: AnswerValue;
  touched: boolean;
  timedOut?: boolean;
}) {
  if (!timedOut && !PRACTICE_CHOICE_TYPES.has(schema.type) && !touched) return null;
  const verdict = practiceVerdict(schema, value);
  if (verdict === null && !timedOut) return null;
  const correctText = practiceCorrectText(schema);
  const analysis = (schema.attribute?.examAnalysis ?? '').trim();
  const ok = verdict === true;
  const header = timedOut ? '✕ 本题超时（按 0 分计）' : ok ? '✓ 回答正确' : '✕ 回答错误';
  return (
    <div
      style={{
        marginTop: 10,
        marginBottom: 4,
        padding: '8px 12px',
        border: '1px solid var(--bp-line-soft)',
        borderLeft: `3px solid ${ok ? 'var(--bp-blue)' : 'var(--bp-orange)'}`,
        background: ok ? 'var(--bp-blue-weak)' : 'var(--bp-orange-tint)',
        borderRadius: 'var(--xuri-radius-sm)',
        fontSize: 13,
        lineHeight: 1.8,
      }}
    >
      <div style={{ color: ok ? 'var(--bp-blue)' : 'var(--bp-orange)', letterSpacing: '0.04em' }}>{header}</div>
      {!ok && correctText && <div style={{ marginTop: 2 }}>正确答案：{correctText}</div>}
      {analysis && <div style={{ marginTop: 2, fontSize: 12, color: 'var(--bp-text-soft)' }}>解析：{analysis}</div>}
    </div>
  );
}
