import { appMessage as message, appModal } from '../../utils/antdFeedback';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Drawer, Empty, Popover, Segmented, Spin, Tag } from 'antd';
import { notifyErrorOnce } from '../../utils/notify';
import { ArrowLeftOutlined, LeftOutlined, MenuOutlined, MoonOutlined, RightOutlined, SettingOutlined, SunOutlined } from '@ant-design/icons';
import '../../styles/answer.css';
import dayjs from 'dayjs';
import { useNavigate, useSearchParams } from 'react-router-dom';
import LinkAction from '../../components/LinkAction';
import ZoomControl from '../../components/ZoomControl';
import AnswerSheetView from '../../components/AnswerSheetView';
import { groupAnswerSheetItems, readSheetViewMode, writeSheetViewMode, type SheetViewMode } from '../../utils/answerSheet';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useThemeMode } from '../../theme/ThemeProvider';
import { applyZoom, readZoom } from '../../utils/uiZoom';
import { get, getWithPagination, post } from '../../api';
import SchemaRenderer from '../../renderer/SchemaRenderer';
import type { AnswerValue } from '../../renderer/types';
import { blankId, blankText, toOptions } from '../../renderer/questions/answers';
import { isEmptyAnswer } from '../../schema/empty';
import { flattenSchema, type FlatQuestion } from '../../schema/flatten';
import { DATA_TYPES, type SurveySchema } from '../../schema/types';
import {
  BOOK_STATUS_MASTERED,
  BOOK_TYPE_FAVORITE,
  bookFilterFromParams,
  bookListParams,
  bookNeedsClientFilter,
  bookRowMatches,
  loadProjectOptions,
  type BookFilter,
  type UserBookView,
} from './Book';



const MAX_QUESTIONS = 100;

const CONCURRENCY = 6;

type Layout = 'single' | 'scroll';
type Verdict = 'correct' | 'wrong' | 'unknown';
type RowVerdict = Verdict | 'unanswered';

const CHOICE_TYPES = new Set<SurveySchema['type']>(['Radio', 'Checkbox', 'Select', 'Judge']);

const VERDICT_LABEL: Record<RowVerdict, string> = {
  correct: '答对',
  wrong: '答错',
  unknown: '未判定',
  unanswered: '未作答',
};

const VERDICT_COLOR: Record<RowVerdict, string | undefined> = {
  correct: 'blue',
  wrong: 'orange',
  unknown: undefined,
  unanswered: undefined,
};


const SINGLE_CHOICE_TYPES = new Set<SurveySchema['type']>(['Radio', 'Select', 'Judge']);

/* ---------------------------------------------------------------- 判分 */

/** 题目树里所有会存答案的节点 id（错题本一条记录通常只有 1 道题） */
function questionIdsOf(schema: SurveySchema): string[] {
  if (DATA_TYPES.has(schema.type)) return [schema.id];
  return (schema.children ?? []).flatMap(questionIdsOf);
}

function pickedOptionIds(value: AnswerValue): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  return Object.keys(value as Record<string, unknown>);
}

/** 题库里大量题目是从 Excel 导入的：选项只存在 children 里，dataSource 是空的， 而且这些 Option 子节点没有 type（后端 RepoTemplateExcelParseHelper 造节点时没写 type） */
function normalizeChoiceSchema(schema: SurveySchema): SurveySchema {
  const normalizedChildren = schema.children?.map((child) =>
    child.type && child.type !== 'Option' ? normalizeChoiceSchema(child) : child,
  );
  const next = normalizedChildren ? { ...schema, children: normalizedChildren } : schema;
  if (!CHOICE_TYPES.has(next.type)) return next;
  if (next.dataSource?.length) return next;
  // 选择类题目的 children 就是选项，type 缺省也按 Option 处理
  const options = (next.children ?? []).filter((child) => !child.type || child.type === 'Option');
  if (!options.length) return next;
  return { ...next, dataSource: options.map((child) => ({ label: child.title, value: child.id })) };
}

/** 选择题的正确答案记在选项节点上（children[].attribute.examCorrectAnswer）， 与后端 AnswerScoreEvaluator / 题库编辑页同一套约定 */
function correctOptionIds(schema: SurveySchema): string[] {
  return (schema.children ?? [])
    .filter((child) => {
      const answer = child.attribute?.examCorrectAnswer;
      return typeof answer === 'string' && answer.trim() !== '';
    })
    .map((child) => child.id);
}

function fillText(schema: SurveySchema, value: AnswerValue): string {
  return blankText(value, blankId(schema)).trim();
}

/** 与后端 AnswerScoreEvaluator 对齐：多答案换行分隔；contain 时包含即算对 */
function textMatches(schema: SurveySchema, expected: string, actual: string): boolean {
  if (!actual) return false;
  const candidates = expected
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean);
  if (!candidates.length) return false;
  if (schema.attribute?.examMatchRule === 'contain') return candidates.some((item) => actual.includes(item));

  return candidates.some((item) => item === actual);
}

/** 单题判分 */
function gradeAnswer(schema: SurveySchema, value: AnswerValue): Verdict {
  if (CHOICE_TYPES.has(schema.type)) {
    const correct = correctOptionIds(schema);
    if (!correct.length) return 'unknown';
    const picked = pickedOptionIds(value);
    if (!picked.length) return 'wrong';
    if (picked.length !== correct.length) return 'wrong';
    const expected = new Set(correct);
    return picked.every((id) => expected.has(id)) ? 'correct' : 'wrong';
  }

  if (schema.type === 'FillBlank' || schema.type === 'Textarea') {
    const expected = (
      schema.attribute?.examCorrectAnswer ??
      schema.children?.[0]?.attribute?.examCorrectAnswer ??
      ''
    ).trim();
    if (!expected) return 'unknown';
    return textMatches(schema, expected, fillText(schema, value)) ? 'correct' : 'wrong';
  }

  if (schema.type === 'MultipleBlank') {

    const blanks = schema.children ?? [];
    const expectedByBlank = blanks.map((child) => (child.attribute?.examCorrectAnswer ?? '').trim());
    if (!blanks.length || expectedByBlank.some((item) => !item)) return 'unknown';
    const answers =
      value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
    const allCorrect = blanks.every((child, i) => {
      const raw = answers[child.id];
      return typeof raw === 'string' && textMatches(schema, expectedByBlank[i], raw.trim());
    });
    return allCorrect ? 'correct' : 'wrong';
  }


  return 'unknown';
}

/** 展示标准答案文本（用于即时解析与结果复盘） */
function correctAnswerSummary(schema: SurveySchema): string {
  if (CHOICE_TYPES.has(schema.type)) {
    const ids = new Set(correctOptionIds(schema));
    if (!ids.size) return '';
    const options = toOptions(schema.dataSource);
    const labels = options.filter((opt) => ids.has(opt.value)).map((opt) => opt.label);
    return labels.join('、');
  }
  if (schema.type === 'FillBlank' || schema.type === 'Textarea') {
    const raw = (schema.attribute?.examCorrectAnswer ?? schema.children?.[0]?.attribute?.examCorrectAnswer ?? '').trim();
    return raw
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' / ');
  }
  if (schema.type === 'MultipleBlank') {
    const parts = (schema.children ?? []).map((c, idx) => {
      const ans = (c.attribute?.examCorrectAnswer ?? '').trim();
      return ans ? `空${idx + 1}：${ans.split('\n').map((s) => s.trim()).filter(Boolean).join(' / ')}` : '';
    });
    return parts.filter(Boolean).join('；');
  }
  return '';
}

/** 结果页展示「你的答案」 */
function answerSummary(schema: SurveySchema, value: AnswerValue): string {
  if (isEmptyAnswer(value, true)) return '未作答';
  if (CHOICE_TYPES.has(schema.type)) {
    const options = toOptions(schema.dataSource);
    const labels = pickedOptionIds(value).map((id) => options.find((option) => option.value === id)?.label ?? id);
    return labels.length ? labels.join('、') : '未作答';
  }
  if (schema.type === 'FillBlank' || schema.type === 'Textarea') return fillText(schema, value) || '未作答';
  if (schema.type === 'MultipleBlank' || schema.type === 'HorzBlank') {
    const record = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
    const blanks = schema.children ?? [];
    const parts = blanks.length
      ? blanks.map((c, idx) => {
          const text = typeof record[c.id] === 'string' ? (record[c.id] as string).trim() : '';
          return text ? `空${idx + 1}：${text}` : '';
        })
      : Object.values(record).map((v) => (typeof v === 'string' ? v.trim() : ''));
    const joined = parts.filter(Boolean).join('；');
    return joined || '未作答';
  }
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  return '已作答';
}



interface SavedProgress {
  values: Record<string, AnswerValue>;
  index: number;
  layout: Layout;
}

const progressKey = (key: string) => `book-practice:${key}`;

function readProgress(key: string): SavedProgress | undefined {
  try {
    const raw = localStorage.getItem(progressKey(key));
    if (!raw) return undefined;
    const saved = JSON.parse(raw) as Partial<SavedProgress>;
    if (!saved || typeof saved !== 'object' || !saved.values) return undefined;
    return {
      values: saved.values,
      index: Number(saved.index) || 0,
      layout: saved.layout === 'scroll' ? 'scroll' : 'single',
    };
  } catch {
    return undefined;
  }
}

function clearProgress(key: string) {
  try {
    localStorage.removeItem(progressKey(key));
  } catch {
    // localStorage 被禁用时忽略
  }
}

/** 顶部筛选摘要：让学员清楚这次练的是哪一批题 */
function filterChips(filter: BookFilter): string[] {
  const chips: string[] = [];
  if (filter.type != null) chips.push(filter.type === BOOK_TYPE_FAVORITE ? '仅收藏' : '仅错题');
  if (filter.wrongTimesMin != null) chips.push(`累计错 ≥ ${filter.wrongTimesMin} 次`);
  if (filter.unmasteredOnly) chips.push('待攻克');
  if (filter.status === BOOK_STATUS_MASTERED) chips.push('已掌握');
  else if (filter.status != null) chips.push('只看重点');
  if (filter.startDate || filter.endDate) {

    const end = filter.endDate ? dayjs(filter.endDate).subtract(1, 'day').format('YYYY-MM-DD') : '不限';
    chips.push(`${filter.startDate || '不限'} ~ ${end}`);
  }
  if (filter.name) chips.push(`题目含「${filter.name}」`);
  if (filter.note) chips.push(`笔记含「${filter.note}」`);
  return chips;
}

/** 错题本练习页：按列表页带过来的筛选条件取题，逐题取完整 schema 交给 SchemaRenderer */
export default function BookPractice() {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const searchKey = search.toString();
  const filter = useMemo(() => bookFilterFromParams(new URLSearchParams(searchKey)), [searchKey]);

  const scope = search.get('scope') || 'filter';
  const projectNameParam = search.get('projectName') || '';
  const [projectNames, setProjectNames] = useState<Record<string, string>>({});


  useEffect(() => {
    if (!filter.projectId || projectNameParam) return;
    let alive = true;
    void loadProjectOptions().then((list) => {
      if (!alive) return;
      const map: Record<string, string> = {};
      for (const project of list) map[project.id] = project.name;
      setProjectNames(map);
    });
    return () => {
      alive = false;
    };
  }, [filter.projectId, projectNameParam]);

  const projectLabel = (id?: string) => {
    if (!id) return '';
    if (projectNames[id]) return projectNames[id];
    if (projectNameParam) return projectNameParam;
    return `考试 ${id.slice(0, 6)}`;
  };

  const [items, setItems] = useState<Array<{ row: UserBookView; schema: SurveySchema }>>([]);
  const [skipped, setSkipped] = useState(0);

  const [skipReason, setSkipReason] = useState<string>();
  const [truncated, setTruncated] = useState(0);
  const [loading, setLoading] = useState(true);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState<string>();

  const [values, setValues] = useState<Record<string, AnswerValue>>({});
  const [index, setIndex] = useState(0);
  const [layout, setLayout] = useState<Layout>('single');
  const [reviewMode, setReviewMode] = useState<'instant' | 'exam'>('instant');
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [phase, setPhase] = useState<'answer' | 'result'>('answer');
  const [mastered, setMastered] = useState<Set<string>>(() => new Set());
  const [syncedCount, setSyncedCount] = useState(0);
  const syncedRowIdsRef = useRef<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const isMobile = useIsMobile();
  const { mode, toggle: toggleTheme } = useThemeMode();
  const [zoom, setZoom] = useState(() => readZoom());
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetViewMode, setSheetViewMode] = useState<SheetViewMode>(() => readSheetViewMode());
  const handleSheetViewModeChange = (mode: SheetViewMode) => {
    setSheetViewMode(mode);
    writeSheetViewMode(mode);
  };
  const autoNextRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(autoNextRef.current), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(undefined);
    setItems([]);
    setSkipped(0);
    setSkipReason(undefined);
    setTruncated(0);
    setValues({});
    setIndex(0);
    setLayout('single');
    setPhase('answer');
    setRevealed(new Set());
    setSyncedCount(0);
    syncedRowIdsRef.current = new Set();
    setMastered(new Set());
    setProgressText('');

    const load = async () => {
      try {
        const res = await getWithPagination<UserBookView>('/api/repo/book/list', {
          current: 1,
          pageSize: -1,
          ...bookListParams(filter),
        });
        let rows = bookNeedsClientFilter(filter) ? res.data.filter((row) => bookRowMatches(row, filter)) : res.data;

        const idParam = new URLSearchParams(searchKey).get('ids');
        if (idParam) {
          const wanted = new Set(idParam.split(',').filter(Boolean));
          rows = rows.filter((row) => wanted.has(row.id));
        }


        const seen = new Set<string>();
        rows = rows.filter((row) => {
          const key = row.templateId || row.id;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });

        if (rows.length > MAX_QUESTIONS) {
          if (!cancelled) setTruncated(rows.length - MAX_QUESTIONS);
          rows = rows.slice(0, MAX_QUESTIONS);
        }

        if (!rows.length) {
          if (!cancelled) setLoading(false);
          return;
        }
        if (!cancelled) setProgressText(`0 / ${rows.length}`);

        const collected: Array<{ row: UserBookView; schema: SurveySchema }> = [];
        let skipCount = 0;
        let cursor = 0;
        let done = 0;
        const worker = async () => {
          while (!cancelled) {
            const i = cursor;
            cursor += 1;
            if (i >= rows.length) return;
            try {


              const raw = await get<SurveySchema>('/api/repo/book/question', {
                id: rows[i].id,
                withAnswer: 1,
              });
              const schema = raw ? normalizeChoiceSchema(raw) : undefined;
              if (schema && questionIdsOf(schema).length) collected.push({ row: rows[i], schema });
              else skipCount += 1;
            } catch (e) {

              skipCount += 1;
              const reason = (e as Error)?.message;
              if (reason && !cancelled) setSkipReason((prev) => prev ?? reason);
            }
            done += 1;
            if (!cancelled) setProgressText(`${done} / ${rows.length}`);
          }
        };
        await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, () => worker()));
        if (cancelled) return;

        // 并行返回顺序不定，按列表原顺序还原
        const order = new Map(rows.map((row, i) => [row.id, i]));
        collected.sort((a, b) => (order.get(a.row.id) ?? 0) - (order.get(b.row.id) ?? 0));

        setItems(collected);
        setSkipped(skipCount);
        setMastered(
          new Set(
            collected.filter((item) => (item.row.status ?? 0) === BOOK_STATUS_MASTERED).map((item) => item.row.id),
          ),
        );

        const saved = readProgress(searchKey);
        if (saved) {
          const known = new Set(collected.flatMap((item) => questionIdsOf(item.schema)));
          const restored: Record<string, AnswerValue> = {};
          for (const [qid, value] of Object.entries(saved.values)) {
            if (known.has(qid)) restored[qid] = value;
          }
          setValues(restored);
          setLayout(saved.layout);
          setIndex(Math.max(0, saved.index));
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message || '加载错题失败');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [searchKey, filter]);

  const root = useMemo<SurveySchema | undefined>(() => {
    if (!items.length) return undefined;
    return {
      id: 'book-practice',
      title: '错题练习',
      type: 'Survey',
      attribute: {},
      children: items.map((item) => item.schema),
    };
  }, [items]);

  const flat = useMemo(() => (root ? flattenSchema(root) : []), [root]);

  // 题目 id → 错题本记录 id：结果页要按记录做「标记已掌握」
  const rowIdByQuestion = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      for (const qid of questionIdsOf(item.schema)) map.set(qid, item.row.id);
    }
    return map;
  }, [items]);

  const questionsByRow = useMemo(() => {
    const map = new Map<string, FlatQuestion[]>();
    for (const q of flat) {
      const rowId = rowIdByQuestion.get(q.id);
      if (!rowId) continue;
      const list = map.get(rowId) ?? [];
      list.push(q);
      map.set(rowId, list);
    }
    return map;
  }, [flat, rowIdByQuestion]);

  const answeredCount = useMemo(
    () => flat.filter((q) => !isEmptyAnswer(values[q.id], true)).length,
    [flat, values],
  );

  const rowVerdicts = useMemo(() => {
    const acc = new Map<string, RowVerdict>();
    for (const [rowId, qs] of questionsByRow.entries()) {
      const subVerdicts: RowVerdict[] = qs.map((q) => {
        const answered = !isEmptyAnswer(values[q.id], true);
        return answered ? gradeAnswer(q.schema, values[q.id]) : 'unanswered';
      });
      if (subVerdicts.length === 0 || subVerdicts.every((v) => v === 'unanswered')) {
        acc.set(rowId, 'unanswered');
      } else if (subVerdicts.some((v) => v === 'wrong' || v === 'unanswered')) {
        acc.set(rowId, 'wrong');
      } else if (subVerdicts.every((v) => v === 'correct')) {
        acc.set(rowId, 'correct');
      } else {
        acc.set(rowId, 'unknown');
      }
    }
    return acc;
  }, [questionsByRow, values]);

  const stats = useMemo(() => {
    const counts = { total: items.length, answered: 0, correct: 0, wrong: 0, unknown: 0, unanswered: 0 };
    for (const item of items) {
      const verdict = rowVerdicts.get(item.row.id) ?? 'unanswered';
      if (verdict === 'unanswered') counts.unanswered += 1;
      else {
        counts.answered += 1;
        if (verdict === 'correct') counts.correct += 1;
        else if (verdict === 'wrong') counts.wrong += 1;
        else counts.unknown += 1;
      }
    }
    return counts;
  }, [items, rowVerdicts]);


  useEffect(() => {
    if (loading || phase !== 'answer' || !items.length) return;
    try {
      localStorage.setItem(progressKey(searchKey), JSON.stringify({ values, index, layout }));
    } catch {
      // localStorage 满/被禁用不影响答题
    }
  }, [loading, phase, items.length, values, index, layout, searchKey]);

  const setZoomTier = (value: number) => {
    setZoom(applyZoom(value));
  };

  const qIndex = Math.min(index, Math.max(flat.length - 1, 0));
  const pageSchema = flat[qIndex] ? { ...(root as SurveySchema), children: [flat[qIndex].schema] } : undefined;

  const syncingRef = useRef(false);

  /** 将本次判题结果回写到错题本（累计答对/答错次数，连续答对 2 次后端自动标为已掌握） */
  const syncPracticeResults = async () => {
    if (syncingRef.current) return;
    const targets = items.filter((item) => {
      if (syncedRowIdsRef.current.has(item.row.id)) return false;
      const v = rowVerdicts.get(item.row.id);
      return v === 'correct' || v === 'wrong';
    });
    if (!targets.length) return;
    syncingRef.current = true;
    let okCount = 0;
    const newlyMastered: string[] = [];
    const BATCH_SIZE = 5;
    try {
      for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        const batch = targets.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (item) => {
            const isCorrect = rowVerdicts.get(item.row.id) === 'correct';
            try {
              const res = await post<UserBookView>('/api/repo/book/update', {
                id: item.row.id,
                practiceCorrect: isCorrect,
              });
              syncedRowIdsRef.current.add(item.row.id);
              okCount += 1;
              if (res?.status === BOOK_STATUS_MASTERED) {
                newlyMastered.push(item.row.id);
              }
            } catch {
              // 单条回写失败不阻断结果页展示
            }
          }),
        );
      }
    } finally {
      syncingRef.current = false;
    }
    setSyncedCount((prev) => prev + okCount);
    if (newlyMastered.length) {
      setMastered((prev) => {
        const next = new Set(prev);
        for (const id of newlyMastered) next.add(id);
        return next;
      });
    }
  };

  const finish = () => {
    const go = () => {
      setPhase('result');
      clearProgress(searchKey);
      void syncPracticeResults();
    };
    const unanswered = flat.length - answeredCount;
    if (unanswered > 0) {
      appModal.confirm({
        title: `还有 ${unanswered} 道题没作答`,
        content: '现在结束练习并查看结果吗？未作答的题会计入结果。',
        okText: '结束练习',
        cancelText: '继续作答',
        onOk: go,
      });
      return;
    }
    go();
  };

  const restart = () => {
    setValues({});
    setIndex(0);
    setRevealed(new Set());
    setSyncedCount(0);
    syncedRowIdsRef.current = new Set();
    setPhase('answer');
    clearProgress(searchKey);
  };

  const retryWrongOnly = () => {
    const wrongItems = items.filter((item) => {
      const v = rowVerdicts.get(item.row.id);
      return v === 'wrong' || v === 'unanswered';
    });
    if (!wrongItems.length) return;
    setItems(wrongItems);
    setValues({});
    setIndex(0);
    setRevealed(new Set());
    setSyncedCount(0);
    syncedRowIdsRef.current = new Set();
    setPhase('answer');
    clearProgress(searchKey);
  };

  /** 标记已掌握：POST /api/repo/book/update { id, status: 1 }，不自动删除记录 */
  const markMastered = async (rowId: string) => {
    try {
      await post('/api/repo/book/update', { id: rowId, status: BOOK_STATUS_MASTERED });
      setMastered((prev) => new Set(prev).add(rowId));
      message.success('已标记为「已掌握」，记录仍留在错题本');
    } catch (e) {
      notifyErrorOnce((e as Error).message);
    }
  };

  const markAllCorrect = async () => {
    const targets = items.filter(
      (item) => rowVerdicts.get(item.row.id) === 'correct' && !mastered.has(item.row.id),
    );
    if (!targets.length) return;
    setBusy(true);
    let done = 0;
    for (const item of targets) {
      try {
        await post('/api/repo/book/update', { id: item.row.id, status: BOOK_STATUS_MASTERED });
        done += 1;
        setMastered((prev) => new Set(prev).add(item.row.id));
      } catch {
        // 单条失败继续
      }
    }
    setBusy(false);
    if (done) message.success(`已把 ${done} 道答对的题标记为已掌握`);
    else notifyErrorOnce('标记失败，请稍后重试');
  };

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === 'number' && idx > 0) navigate(-1);
    else navigate('/repo/book', { replace: true });
  };

  if (loading) {
    return (
      <div style={{ padding: 60, textAlign: 'center' }}>
        <Spin />
        <div style={{ marginTop: 12, fontSize: 12, color: 'var(--bp-text-soft)' }}>
          正在取题 {progressText ? `${progressText} 道` : '…'}
        </div>
      </div>
    );
  }

  if (error || !root || !flat.length) {
    return (
      <div className="bp-card" style={{ padding: 30 }}>
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            error ||
            (skipped > 0 && skipReason ? `这 ${skipped} 道题都打不开：${skipReason}` : '没有符合条件的错题可练')
          }
        >
          <Button onClick={goBack}>返回错题本</Button>
        </Empty>
      </div>
    );
  }


  const chips = [
    ...(filter.projectId ? [`来源考试：${projectLabel(filter.projectId)}`] : []),
    ...filterChips(filter),
  ];
  const scopeLabel = scope === 'project' ? '本场考试错题' : '错题本';
  const restoredNote =
    skipped > 0
      ? `有 ${skipped} 道题读取失败或题型不支持，已跳过${skipReason ? `（原因：${skipReason}）` : ''}`
      : '';
  const truncatedNote = truncated > 0 ? `错题较多，本次只练前 ${MAX_QUESTIONS} 题（另有 ${truncated} 题未取）` : '';

  return (
    <div className="sk-answer" style={{ maxWidth: 900, margin: '0 auto' }}>
      <div
        className="bp-card"
        style={{
          padding: 14,
          marginBottom: 14,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        {!isMobile && <Button type="text" icon={<ArrowLeftOutlined />} onClick={goBack} />}
        <div style={{ minWidth: 0, flex: '1 1 160px' }}>
          <div className="bp-title" style={{ fontSize: 16 }}>
            错题练习
          </div>
          <div
            style={{
              fontSize: 11,
              color: 'var(--bp-text-soft)',
              marginTop: 4,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexWrap: 'wrap',
            }}
          >
            <Tag color="orange">{phase === 'result' ? '练习结果' : scopeLabel}</Tag>
            {chips.length ? (
              chips.map((chip) => (
                <span key={chip} style={{ border: '1px solid var(--bp-line-soft)', padding: '0 6px', lineHeight: '16px' }}>
                  {chip}
                </span>
              ))
            ) : (
              <span>全部错题</span>
            )}
            <span>
              ·{' '}
              {phase === 'result'
                ? `共 ${stats.total} 题`
                : layout === 'single'
                  ? `第 ${qIndex + 1} / ${flat.length} 题`
                  : `已答 ${answeredCount} / ${flat.length} 题`}
            </span>
          </div>
        </div>
        {phase === 'answer' && (
          isMobile ? (
            <Popover
              trigger="click"
              placement="bottomRight"
              content={
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 210, padding: '2px 0' }}>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 4 }}>答题模式</div>
                    <Segmented
                      block
                      value={reviewMode}
                      onChange={(value) => setReviewMode(value as 'instant' | 'exam')}
                      options={[
                        { label: '刷题看解析', value: 'instant' },
                        { label: '整套自测', value: 'exam' },
                      ]}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 4 }}>排版方式</div>
                    <Segmented
                      block
                      value={layout}
                      onChange={(value) => setLayout(value as Layout)}
                      options={[
                        { label: '一页一题', value: 'single' },
                        { label: '瀑布流', value: 'scroll' },
                      ]}
                    />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>字号</span>
                    <ZoomControl value={zoom} onChange={setZoomTier} compact hideLabel />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>外观</span>
                    <Button
                      size="small"
                      icon={mode === 'dark' ? <SunOutlined /> : <MoonOutlined />}
                      onClick={toggleTheme}
                    >
                      {mode === 'dark' ? '亮色模式' : '暗色模式'}
                    </Button>
                  </div>
                </div>
              }
            >
              <Button type="text" icon={<SettingOutlined />} aria-label="练习偏好设置" />
            </Popover>
          ) : (
            <>
              <Segmented
                value={reviewMode}
                onChange={(value) => setReviewMode(value as 'instant' | 'exam')}
                options={[
                  { label: '刷题看解析', value: 'instant' },
                  { label: '整套自测', value: 'exam' },
                ]}
              />
              <Segmented
                value={layout}
                onChange={(value) => setLayout(value as Layout)}
                options={[
                  { label: '一页一题', value: 'single' },
                  { label: '瀑布流', value: 'scroll' },
                ]}
              />
              <ZoomControl value={zoom} onChange={setZoomTier} compact={isMobile} hideLabel />
              <Button
                type="text"
                size="small"
                aria-label={mode === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
                title={mode === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
                icon={mode === 'dark' ? <SunOutlined /> : <MoonOutlined />}
                onClick={toggleTheme}
              />
            </>
          )
        )}
      </div>

      {(restoredNote || truncatedNote) && (
        <div style={{ fontSize: 11, color: 'var(--bp-orange)', marginBottom: 10 }}>
          {[restoredNote, truncatedNote].filter(Boolean).join('；')}
        </div>
      )}

      {phase === 'answer' ? (
        <div className={`sk-answer${layout === 'single' ? ' sk-onepage-compact sk-onepage-pad' : ''}`}>
          <div className="bp-card sk-practice-card">
            {(() => {
              const handleInstantChange = (qId: string, value: AnswerValue, qType?: SurveySchema['type'], qSchema?: SurveySchema) => {
                setValues((prev) => ({ ...prev, [qId]: value }));
                const isSingle = Boolean(qType && SINGLE_CHOICE_TYPES.has(qType));
                const hasVal = !isEmptyAnswer(value, true);
                if (reviewMode === 'instant' && isSingle && hasVal) {
                  setRevealed((prev) => (prev.has(qId) ? prev : new Set(prev).add(qId)));
                }
                if (layout === 'single' && isSingle && hasVal && qIndex < flat.length - 1) {
                  // 练习/即时模式答错停留在当前题看解析，不自动跳下一题
                  if (reviewMode === 'instant' && qSchema && gradeAnswer(qSchema, value) === 'wrong') {
                    return;
                  }
                  const targetIdx = Math.min(flat.length - 1, qIndex + 1);
                  window.clearTimeout(autoNextRef.current);
                  autoNextRef.current = window.setTimeout(() => {
                    setIndex(targetIdx);
                  }, reviewMode === 'instant' ? 450 : 350);
                }
              };
              const renderInstantFeedback = (curQ: FlatQuestion) => {
                if (reviewMode !== 'instant') return null;
                const hasAns = !isEmptyAnswer(values[curQ.id], true);
                if (!revealed.has(curQ.id)) {
                  if (!hasAns || SINGLE_CHOICE_TYPES.has(curQ.type)) return null;
                  return (
                    <div style={{ marginTop: 10 }}>
                      <Button
                        size="small"
                        onClick={() => setRevealed((prev) => new Set(prev).add(curQ.id))}
                      >
                        核对答案并看解析
                      </Button>
                    </div>
                  );
                }
                if (!hasAns) return null;
                const v = gradeAnswer(curQ.schema, values[curQ.id]);
                const stdAns = correctAnswerSummary(curQ.schema);
                const analysis = (curQ.schema.attribute?.examAnalysis ?? '').trim();
                const curRow = items.find((it) => it.row.id === rowIdByQuestion.get(curQ.id))?.row;
                return (
                  <div
                    style={{
                      marginTop: 14,
                      padding: '10px 12px',
                      borderRadius: 6,
                      background: 'var(--bp-surface-2)',
                      borderLeft: `3px solid ${v === 'correct' ? 'var(--bp-blue)' : v === 'wrong' ? 'var(--bp-orange)' : 'var(--bp-line)'}`,
                      fontSize: 12,
                      lineHeight: 1.7,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <Tag color={VERDICT_COLOR[v]}>{VERDICT_LABEL[v]}</Tag>
                      {stdAns ? (
                        <span>
                          正确答案：<strong style={{ color: 'var(--bp-blue)' }}>{stdAns}</strong>
                        </span>
                      ) : (
                        <span style={{ color: 'var(--bp-text-soft)' }}>本题未设置标准答案</span>
                      )}
                    </div>
                    {analysis ? <div style={{ color: 'var(--bp-text-soft)' }}>解析：{analysis}</div> : null}
                    {curRow?.note ? (
                      <div style={{ color: 'var(--bp-orange)', marginTop: 4 }}>我的笔记：{curRow.note}</div>
                    ) : null}
                  </div>
                );
              };

              if (layout === 'single' && pageSchema && flat[qIndex]) {
                const curQ = flat[qIndex];
                return (
                  <>
                    <SchemaRenderer
                      schema={pageSchema}
                      values={values}
                      onChange={(qId, value) => handleInstantChange(qId, value, curQ.type, curQ.schema)}
                      mode="answer"
                      numberOffset={qIndex}
                    />
                    {renderInstantFeedback(curQ)}
                  </>
                );
              }
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  {flat.map((q, idx) => (
                    <div key={q.id} data-qid={q.id}>
                      <SchemaRenderer
                        schema={{ ...(root as SurveySchema), children: [q.schema] }}
                        values={values}
                        onChange={(qId, value) => handleInstantChange(qId, value, q.type, q.schema)}
                        mode="answer"
                        numberOffset={idx}
                      />
                      {renderInstantFeedback(q)}
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          {layout === 'single' ? (
            <div className="sk-onepage-bar">
              <Button
                icon={<LeftOutlined />}
                disabled={qIndex <= 0}
                onClick={() => {
                  window.clearTimeout(autoNextRef.current);
                  setIndex(Math.max(0, qIndex - 1));
                }}
              >
                上一题
              </Button>
              <span style={{ fontSize: 12, color: 'var(--bp-text-soft)', whiteSpace: 'nowrap' }}>
                {qIndex + 1} / {flat.length}
              </span>
              <Button
                icon={<RightOutlined />}
                iconPosition="end"
                disabled={qIndex >= flat.length - 1}
                onClick={() => {
                  window.clearTimeout(autoNextRef.current);
                  setIndex(Math.min(flat.length - 1, qIndex + 1));
                }}
              >
                下一题
              </Button>
              <Button type="primary" onClick={finish}>
                完成练习
              </Button>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: 10,
                marginTop: 14,
                flexWrap: 'wrap',
              }}
            >
              <Button type="primary" onClick={finish}>
                完成练习
              </Button>
            </div>
          )}

          {flat.length > 1 && (
            <>
              <button
                type="button"
                className="sk-sheet-fab sk-sheet-fab--always"
                onClick={() => setSheetOpen(true)}
                aria-label="打开答题卡"
              >
                <MenuOutlined style={{ fontSize: 15 }} />
                <span className="sk-sheet-fab-label">题卡</span>
                <span className="sk-sheet-fab-count">
                  {answeredCount}/{flat.length}
                </span>
              </button>
              <Drawer
                title={`答题卡 · 已答 ${answeredCount} / ${flat.length}`}
                placement="right"
                width={isMobile ? '84vw' : 340}
                open={sheetOpen}
                onClose={() => setSheetOpen(false)}
              >
                <AnswerSheetView
                  items={flat}
                  grouping={groupAnswerSheetItems(flat, (q) => q.type, (q) => !isEmptyAnswer(values[q.id], true))}
                  mode={sheetViewMode}
                  onModeChange={handleSheetViewModeChange}
                  renderItem={(q, i) => {
                    const cls = [
                      !isEmptyAnswer(values[q.id], true) ? 'answered' : '',
                      i === qIndex ? 'current' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    return (
                      <button
                        key={q.id}
                        type="button"
                        className={cls}
                        title={q.title}
                        onClick={() => {
                          window.clearTimeout(autoNextRef.current);
                          setIndex(i);
                          setSheetOpen(false);
                          if (layout === 'scroll') {
                            window.requestAnimationFrame(() => {
                              document
                                .querySelector(`[data-qid="${q.id}"]`)
                                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            });
                          }
                        }}
                      >
                        {i + 1}
                      </button>
                    );
                  }}
                />
              </Drawer>
            </>
          )}
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(112px, 1fr))',
              gap: 10,
              marginBottom: 14,
            }}
          >
            {[
              { label: '总题数', value: stats.total, color: 'var(--bp-text)' },
              { label: '已作答', value: stats.answered, color: 'var(--bp-text)' },
              { label: '答对', value: stats.correct, color: 'var(--bp-blue)' },
              { label: '答错', value: stats.wrong, color: 'var(--bp-orange)' },
              { label: '未判定', value: stats.unknown, color: 'var(--bp-text-soft)' },
              { label: '未作答', value: stats.unanswered, color: 'var(--bp-text-soft)' },
            ].map((cell) => (
              <div key={cell.label} style={{ border: '1px solid var(--bp-line-soft)', padding: '10px 12px' }}>
                <div style={{ fontSize: 10, letterSpacing: '0.16em', color: 'var(--bp-text-soft)' }}>{cell.label}</div>
                <div style={{ fontSize: 22, color: cell.color, marginTop: 4 }}>{cell.value}</div>
              </div>
            ))}
          </div>

          <div className="bp-card" style={{ padding: 18 }}>
            <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', lineHeight: 1.9, marginBottom: 6 }}>
              本次练习已自动回写掌握进度{syncedCount > 0 ? `（已更新 ${syncedCount} 题）` : ''}：连续答对 2 次会自动标为「已掌握」，答错会累加错题次数。
            </div>
            {stats.unknown > 0 && (
              <div style={{ fontSize: 11, color: 'var(--bp-orange)', marginBottom: 6 }}>
                有 {stats.unknown} 道题题库没有提供标准答案，标记为「未判定」，请对照题目自行判断。
              </div>
            )}
            <hr className="bp-dim" style={{ margin: '10px 0' }} />
            {items.map((item, i) => {
              const verdict = rowVerdicts.get(item.row.id) ?? 'unanswered';
              const questions = questionsByRow.get(item.row.id) ?? [];
              const first = questions[0];
              const isMastered = mastered.has(item.row.id);
              const canMark = !isMastered && (verdict === 'correct' || verdict === 'unknown');
              return (
                <div
                  key={item.row.id}
                  style={{
                    borderTop: i === 0 ? undefined : '1px dashed var(--bp-line-soft)',
                    padding: '10px 0',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <span className="bp-tag">{i + 1}</span>
                  <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                    {questions.length <= 1 ? (
                      <>
                        <div style={{ fontSize: 13, lineHeight: 1.6 }}>
                          {first?.title || item.row.name || '(无标题)'}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 3 }}>
                          你的答案：{first ? answerSummary(first.schema, values[first.id]) : '—'}
                          {first && correctAnswerSummary(first.schema) ? (
                            <span style={{ marginLeft: 10, color: 'var(--bp-blue)' }}>
                              正确答案：{correctAnswerSummary(first.schema)}
                            </span>
                          ) : null}
                          {isMastered ? ' · 已标记掌握' : ''}
                        </div>
                        {first?.schema.attribute?.examAnalysis ? (
                          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 3 }}>
                            解析：{first.schema.attribute.examAnalysis}
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <div style={{ fontSize: 13, fontWeight: 500, lineHeight: 1.6 }}>
                          {item.schema.title || item.row.name || '(题组)'}
                          {isMastered ? <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--bp-text-soft)' }}> · 已标记掌握</span> : null}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                          {questions.map((subQ, subIdx) => {
                            const subStd = correctAnswerSummary(subQ.schema);
                            return (
                              <div key={subQ.id} style={{ paddingLeft: 8, borderLeft: '2px solid var(--bp-line-soft)' }}>
                                <div style={{ fontSize: 12, lineHeight: 1.5 }}>
                                  ({subIdx + 1}) {subQ.title || '(无标题)'}
                                </div>
                                <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 2 }}>
                                  你的答案：{answerSummary(subQ.schema, values[subQ.id])}
                                  {subStd ? (
                                    <span style={{ marginLeft: 10, color: 'var(--bp-blue)' }}>
                                      正确答案：{subStd}
                                    </span>
                                  ) : null}
                                </div>
                                {subQ.schema.attribute?.examAnalysis ? (
                                  <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 2 }}>
                                    解析：{subQ.schema.attribute.examAnalysis}
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                  <Tag color={VERDICT_COLOR[verdict]}>{VERDICT_LABEL[verdict]}</Tag>
                  <div style={{ display: 'flex', gap: 10, fontSize: 12 }}>
                    {canMark && <LinkAction onClick={() => void markMastered(item.row.id)}>标记已掌握</LinkAction>}
                    <LinkAction
                      onClick={() => {
                        setIndex(Math.min(questions[0]?.index ?? i, Math.max(flat.length - 1, 0)));
                        setPhase('answer');
                      }}
                    >
                      回到这题
                    </LinkAction>
                  </div>
                </div>
              );
            })}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 10,
              marginTop: 14,
              flexWrap: 'wrap',
            }}
          >
            {stats.correct > 0 && (
              <Button loading={busy} onClick={() => void markAllCorrect()}>
                答对的全部标为已掌握
              </Button>
            )}
            {stats.wrong + stats.unanswered > 0 && (
              <Button onClick={retryWrongOnly}>
                只重练答错/未答 ({stats.wrong + stats.unanswered})
              </Button>
            )}
            <Button onClick={restart}>再练一遍</Button>
            <Button type="primary" onClick={goBack}>
              返回错题本
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
