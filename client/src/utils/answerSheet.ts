import type { QuestionType } from '../schema/types';

export type SheetViewMode = 'grouped' | 'flat';

const SHEET_MODE_KEY = 'sk-answer-sheet-mode';

export function readSheetViewMode(): SheetViewMode {
  try {
    const raw = localStorage.getItem(SHEET_MODE_KEY);
    return raw === 'flat' ? 'flat' : 'grouped';
  } catch {
    return 'grouped';
  }
}

export function writeSheetViewMode(mode: SheetViewMode): void {
  try {
    localStorage.setItem(SHEET_MODE_KEY, mode);
  } catch {
    // ignore storage errors (private browsing / restricted iframe)
  }
}

export interface SheetGroupMeta {
  key: string;
  label: string;
}

const GROUP_META: Partial<Record<QuestionType, SheetGroupMeta>> = {
  Radio: { key: 'Radio', label: '单选题' },
  Checkbox: { key: 'Checkbox', label: '多选题' },
  Judge: { key: 'Judge', label: '判断题' },
  FillBlank: { key: 'FillBlank', label: '填空题' },
  MultipleBlank: { key: 'FillBlank', label: '填空题' },
  HorzBlank: { key: 'FillBlank', label: '填空题' },
  Textarea: { key: 'Textarea', label: '简答题' },
  Select: { key: 'Select', label: '下拉选择' },
  File: { key: 'File', label: '资料题' },
  Score: { key: 'Score', label: '评分题' },
  Nps: { key: 'Nps', label: 'NPS 评分' },
  Cascader: { key: 'Cascader', label: '级联选择' },
  Address: { key: 'Address', label: '地址题' },
  Upload: { key: 'Upload', label: '上传题' },
  Signature: { key: 'Signature', label: '签名题' },
  User: { key: 'User', label: '人员选择' },
  Dept: { key: 'Dept', label: '部门选择' },
  Barcode: { key: 'Barcode', label: '扫码题' },
  RichText: { key: 'RichText', label: '图文题' },
  MatrixRadio: { key: 'MatrixRadio', label: '矩阵单选' },
  MatrixCheckbox: { key: 'MatrixCheckbox', label: '矩阵多选' },
  MatrixFillBlank: { key: 'MatrixFillBlank', label: '矩阵填空' },
  MatrixAuto: { key: 'MatrixAuto', label: '矩阵自增' },
  MatrixScore: { key: 'MatrixScore', label: '矩阵评分' },
  MatrixNps: { key: 'MatrixNps', label: '矩阵 NPS' },
};

const FALLBACK_META: SheetGroupMeta = { key: 'Other', label: '其他题型' };

export function sheetGroupMeta(type?: QuestionType): SheetGroupMeta {
  if (!type) return FALLBACK_META;
  return GROUP_META[type] ?? FALLBACK_META;
}

export interface AnswerSheetGroup<T> {
  key: string;
  label: string;
  items: Array<{ item: T; index: number }>;
  answeredCount: number;
}

export interface AnswerSheetGrouping<T> {
  groups: AnswerSheetGroup<T>[];
  hasMultipleGroups: boolean;
  /** 同一题型在试卷中是否不连续出现（混排场景） */
  isInterleaved: boolean;
}

/**
 * 按题型聚合答题卡条目（粉笔风格）：
 * - 分组顺序按该题型在试卷中首次出现的顺序排列
 * - 组内保留原卷索引（不改题号、不改作答顺序）
 * - 同时检测是否存在同题型不连续混排，以便 UI 仅在混排时展示「按题型 / 按顺序」切换
 */
export function groupAnswerSheetItems<T>(
  items: T[],
  getType: (item: T) => QuestionType | undefined,
  isAnswered: (item: T) => boolean,
): AnswerSheetGrouping<T> {
  const groupMap = new Map<string, AnswerSheetGroup<T>>();
  const groups: AnswerSheetGroup<T>[] = [];
  const seenKeys = new Set<string>();
  let prevKey: string | null = null;
  let isInterleaved = false;

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const meta = sheetGroupMeta(getType(item));
    if (prevKey !== null && prevKey !== meta.key && seenKeys.has(meta.key)) {
      isInterleaved = true;
    }
    seenKeys.add(meta.key);
    prevKey = meta.key;

    let group = groupMap.get(meta.key);
    if (!group) {
      group = { key: meta.key, label: meta.label, items: [], answeredCount: 0 };
      groupMap.set(meta.key, group);
      groups.push(group);
    }
    group.items.push({ item, index });
    if (isAnswered(item)) {
      group.answeredCount += 1;
    }
  }

  return {
    groups,
    hasMultipleGroups: groups.length > 1,
    isInterleaved,
  };
}
