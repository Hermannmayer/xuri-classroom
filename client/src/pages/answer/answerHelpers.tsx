/**
 * 公开答题页辅助函数、大纲转换与练习模式即时判题反馈组件。
 */
import type { PublicQuestionOutline, PublicProjectView } from '../../schema/project';
import type { FlatQuestion } from '../../schema/flatten';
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

export {
  PRACTICE_CHOICE_TYPES,
  pickedOptionIds,
  practiceCorrectText,
  practiceVerdict,
  PracticeFeedback,
} from '../../components/PracticeFeedback';
