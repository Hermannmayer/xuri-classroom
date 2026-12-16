/**
 * 练习模式即时判题反馈组件（供公开答题页与题库练习页共用）。
 */
import { isEmptyAnswer } from '../schema/empty';
import type { SurveySchema } from '../schema/types';
import type { AnswerValue } from '../renderer/types';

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
