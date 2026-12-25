import { appMessage as message, appModal as modal } from '../../utils/antdFeedback';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Button, Drawer, Empty, Popover, Segmented, Spin, Tag } from 'antd';
import { notifyErrorOnce } from '../../utils/notify';
import { ArrowLeftOutlined, FlagFilled, FlagOutlined, LeftOutlined, MenuOutlined, MoonOutlined, RightOutlined, SettingOutlined, StarFilled, StarOutlined, SunOutlined } from '@ant-design/icons';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { get, getWithPagination, post } from '../../api';
import ZoomControl from '../../components/ZoomControl';
import AnswerSheetView from '../../components/AnswerSheetView';
import { groupAnswerSheetItems, readSheetViewMode, writeSheetViewMode, type SheetViewMode } from '../../utils/answerSheet';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useThemeMode } from '../../theme/ThemeProvider';
import { applyZoom, readZoom } from '../../utils/uiZoom';
import type { AnswerValue } from '../../renderer/types';
import SchemaRenderer from '../../renderer/SchemaRenderer';
import {
  QuestionFavoriteContext,
  QuestionMarkContext,
  type QuestionFavoriteApi,
  type QuestionMarkApi,
} from '../../renderer/questions/shared';
import { isEmptyAnswer } from '../../schema/empty';
import { readMarks, writeMarks } from '../../utils/answerStorage';
import { flattenSchema } from '../../schema/flatten';
import type { SurveySchema } from '../../schema/types';
import { buildView, QuestionCard } from '../../features/exam/ExamResult';
import { PRACTICE_CHOICE_TYPES, PracticeFeedback, practiceVerdict } from '../../components/PracticeFeedback';
import '../../styles/answer.css';


interface TemplateView {
  id: string;
  name?: string;
  questionType?: string;
  template?: SurveySchema;
}


const PRACTICE_TYPES = ['Radio', 'Checkbox', 'Judge', 'FillBlank', 'Textarea'] as const;
type Layout = 'single' | 'scroll';





const PAGE_SIZE = 20;

interface PracticeProgress {
  repoId: string;
  repoName: string;
  root: SurveySchema;
  values: Record<string, AnswerValue>;
  index: number;
  layout: Layout;
  updatedAt: number;

  total?: number;
  paged?: boolean;
}

const practiceKey = (repoId: string) => `practice:${repoId}`;

function parseCounts(value: string | null): { type: string; count: number }[] {
  if (!value) return [];
  return value
    .split(',')
    .map((part) => {
      const [type, count] = part.split(':');
      return { type: String(type || '').trim(), count: Number(count) };
    })
    .filter(
      (item) =>
        (PRACTICE_TYPES as readonly string[]).includes(item.type) &&
        Number.isFinite(item.count) &&
        item.count > 0,
    );
}

/** 题目统一挂在根节点的 children 上，根节点只是个容器 */
function buildRoot(id: string, title: string, children: SurveySchema[]): SurveySchema {
  return { id, title, type: 'Survey', attribute: {}, children };
}

/** 拍平题目列表：只用来数「已加载几题」和取第 N 题的 id，题号与渲染无关 */
function flatOf(items: SurveySchema[]): ReturnType<typeof flattenSchema> {
  return flattenSchema(buildRoot('practice-flat', '', items));
}

/** 模板行 → 可直接渲染的题目 schema（行里没有 template 时用行上的字段兜底） */
function rowToQuestion(row: TemplateView): SurveySchema {
  return (
    row.template ?? {
      id: row.id,
      title: row.name ?? '',
      type: (row.questionType ?? 'Radio') as SurveySchema['type'],
      attribute: {},
      children: [],
    }
  );
}

/** 答题卡序号样式：未加载灰色虚线（可点，点了先取题）、已答蓝底、当前题橙边 */
function sheetButtonStyle(state: {
  answered: boolean;
  isCurrent: boolean;
  loaded: boolean;
  loading: boolean;
}): CSSProperties {
  const base: CSSProperties = {
    height: 34,
    border: '1px solid var(--bp-line-soft)',
    background: 'transparent',
    color: 'var(--bp-text-soft)',
    fontFamily: 'inherit',
    fontSize: 12,
    cursor: 'pointer',
    borderRadius: 'var(--xuri-radius-md)',
  };
  if (!state.loaded) {
    return { ...base, borderStyle: 'dashed', color: 'var(--bp-hint)', opacity: 0.55 };
  }
  const style: CSSProperties = { ...base };
  if (state.answered) {
    style.background = 'var(--bp-answered-bg)';
    style.borderColor = 'var(--bp-blue)';
    style.color = 'var(--bp-answered-text)';
  }
  if (state.isCurrent) {
    style.borderColor = 'var(--bp-orange)';
    style.color = 'var(--bp-orange)';
  }
  if (state.loading) {
    style.opacity = 0.5;
    style.cursor = 'progress';
  }
  return style;
}

export default function Practice() {
  const { repoId = '' } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const stateRepoName = (location.state as { repoName?: string } | null)?.repoName;
  const [repoName, setRepoName] = useState<string>(() => {
    if (stateRepoName) return stateRepoName;
    try {
      const raw = localStorage.getItem(practiceKey(repoId));
      const saved = raw ? (JSON.parse(raw) as Partial<PracticeProgress>) : undefined;
      if (saved?.repoName && saved.repoName !== '题库练习') return saved.repoName;
    } catch {
      // ignore storage errors
    }
    return '题库练习';
  });
  const [phase, setPhase] = useState<'answer' | 'result'>('answer');
  /** 默认开启练习模式：选完选项立即展示对错与解析；可切换为测验模式（交卷后统一看答案） */
  const [instantMode, setInstantMode] = useState(true);
  const [practiceTouched, setPracticeTouched] = useState<Record<string, boolean>>({});
  const [resultFilter, setResultFilter] = useState<'wrong' | 'unanswered' | 'all'>('wrong');
  const mode = search.get('mode') || 'full';

  useEffect(() => {
    if (stateRepoName) {
      setRepoName(stateRepoName);
      return;
    }
    if (!repoId || repoName !== '题库练习') return;
    let alive = true;
    void getWithPagination<{ id: string; name?: string }>('/api/repo/list', { current: 1, pageSize: 200 })
      .then((res) => {
        if (!alive) return;
        const hit = (res.data ?? []).find((item) => item.id === repoId);
        if (hit?.name) setRepoName(hit.name);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [repoId, stateRepoName, repoName]);


  const [questions, setQuestions] = useState<SurveySchema[]>([]);

  const [total, setTotal] = useState(0);

  const [paged, setPaged] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [jumpingTo, setJumpingTo] = useState<number>();

  const [scrollTarget, setScrollTarget] = useState<string>();
  const [values, setValues] = useState<Record<string, AnswerValue>>({});
  const [index, setIndex] = useState(0);
  const [layout, setLayout] = useState<Layout>('single');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();
  const isMobile = useIsMobile();
  const { mode: themeMode, toggle: toggleTheme } = useThemeMode();
  const [zoom, setZoom] = useState(() => readZoom());
  const [initialized, setInitialized] = useState(false);
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const [marks, setMarks] = useState<Record<string, boolean>>(() => readMarks(repoId));
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetViewMode, setSheetViewMode] = useState<SheetViewMode>(() => readSheetViewMode());
  const handleSheetViewModeChange = (mode: SheetViewMode) => {
    setSheetViewMode(mode);
    writeSheetViewMode(mode);
  };
  const autoNextRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(autoNextRef.current), []);
  useEffect(() => {
    setMarks(readMarks(repoId));
  }, [repoId]);


  const questionsRef = useRef<SurveySchema[]>([]);
  const totalRef = useRef(0);
  const pagedRef = useRef(false);
  const loadingMoreRef = useRef(false);

  const jumpLockRef = useRef(false);
  const submittedRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const commitQuestions = useCallback((next: SurveySchema[]) => {
    questionsRef.current = next;
    setQuestions(next);
  }, []);

  const resetPool = useCallback(() => {
    questionsRef.current = [];
    totalRef.current = 0;
    pagedRef.current = false;
    setQuestions([]);
    setTotal(0);
    setPaged(false);
  }, []);

  /** 取一页题目；返回本页行数与题库总题数 */
  const fetchPage = useCallback(
    async (page: number) => {
      const res = await getWithPagination<TemplateView>('/api/template/practiceList', {
        repoId,
        current: page,
        pageSize: PAGE_SIZE,
      });
      return { rows: res.data ?? [], total: res.total ?? 0 };
    },
    [repoId],
  );

  /** 追加下一页（按 id 去重）；返回本次是否真的追加到新题 */
  const loadMore = useCallback(async (): Promise<boolean> => {
    if (loadingMoreRef.current) return false;
    if (!pagedRef.current || questionsRef.current.length >= totalRef.current) return false;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = Math.floor(questionsRef.current.length / PAGE_SIZE) + 1;
      const { rows, total: serverTotal } = await fetchPage(page);
      if (serverTotal > 0) {
        totalRef.current = serverTotal;
        setTotal(serverTotal);
      }
      const seen = new Set(questionsRef.current.map((item) => item.id));
      const merged = [...questionsRef.current];
      for (const row of rows) {
        const question = rowToQuestion(row);
        if (question.id && !seen.has(question.id)) {
          seen.add(question.id);
          merged.push(question);
        }
      }
      const added = merged.length - questionsRef.current.length;
      if (added > 0) commitQuestions(merged);

      if (!rows.length || added === 0) {
        pagedRef.current = false;
        totalRef.current = merged.length;
        setPaged(false);
        setTotal(merged.length);
        commitQuestions(merged);
      }
      return added > 0;
    } catch (e) {
      notifyErrorOnce((e as Error).message || '题目加载失败，请重试');
      return false;
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [commitQuestions, fetchPage]);

  /** 保证第 target 道题（0 基）已经在内存里，不够就一页页补 */
  const ensureLoaded = useCallback(
    async (target: number) => {
      let guard = 0;
      while (flatOf(questionsRef.current).length <= target && pagedRef.current && guard < 200) {
        const ok = await loadMore();
        if (!ok) break;
        guard += 1;
      }
      return flatOf(questionsRef.current).length > target;
    },
    [loadMore],
  );

  /** 跳题：未加载的先补加载，加载完再切页（一页一题）或滚过去（瀑布流） */
  const goTo = useCallback(
    async (target: number) => {
      window.clearTimeout(autoNextRef.current);
      const limit = Math.max(totalRef.current, flatOf(questionsRef.current).length);
      if (target < 0 || target >= limit) return;
      if (flatOf(questionsRef.current).length <= target) {
        if (jumpLockRef.current) return;
        jumpLockRef.current = true;
        setJumpingTo(target);
        const ok = await ensureLoaded(target);
        setJumpingTo(undefined);
        jumpLockRef.current = false;
        if (!ok) {
          notifyErrorOnce(`第 ${target + 1} 题加载失败，请重试`, 'practice-jump');
          return;
        }
      }
      if (layout === 'single') {
        setIndex(target);
        return;
      }
      const questionId = flatOf(questionsRef.current)[target]?.id;
      if (questionId) setScrollTarget(questionId);
    },
    [ensureLoaded, layout],
  );

  useEffect(() => {
    let alive = true;
    const key = practiceKey(repoId);
    submittedRef.current = false;
    setPhase('answer');
    setInitialized(false);
    setLoading(true);
    setError(undefined);
    setJumpingTo(undefined);
    setScrollTarget(undefined);
    resetPool();
    setValues({});
    setIndex(0);

    /** 首屏/恢复时一次性写入题目池（不做增量合并） */
    const applyQuestions = (items: SurveySchema[], nextTotal: number, canPage: boolean) => {
      if (!alive) return;
      questionsRef.current = items;
      totalRef.current = nextTotal;
      pagedRef.current = canPage;
      setQuestions(items);
      setTotal(nextTotal);
      setPaged(canPage);
    };

    const load = async () => {
      try {
        if (!repoId) throw new Error('缺少题库 id');
        if (mode === 'resume') {
          const raw = localStorage.getItem(key);
          if (!raw) throw new Error('没有找到上次练习进度');
          const saved = JSON.parse(raw) as PracticeProgress;
          const items = saved.root?.children ?? [];
          if (!items.length) throw new Error('上次练习进度已损坏');
          if (!alive) return;

          const savedTotal = Math.max(saved.total ?? items.length, items.length);



          const resumedPaged = Boolean(saved.paged) && savedTotal > items.length;
          const displayTotal = resumedPaged ? savedTotal : items.length;
          const flatLen = flatOf(items).length;
          const safeIndex = Math.min(Math.max(saved.index ?? 0, 0), Math.max(flatLen - 1, 0));
          applyQuestions(items, displayTotal, resumedPaged);
          setValues(saved.values ?? {});
          setIndex(safeIndex);
          setLayout(saved.layout === 'scroll' ? 'scroll' : 'single');
          return;
        }

        if (mode === 'random') {
          const counts = parseCounts(search.get('counts'));
          if (!counts.length) throw new Error('随机练习没有选择题型数量');
          const picked = await post<SurveySchema[]>(
            '/api/repo/pick',
            counts.map((item) => ({
              repoId,
              types: [item.type],
              questionsNum: item.count,
              examScore: 0,
            })),
          );
          const items = picked ?? [];
          if (!items.length) throw new Error('这个题库还没有可练习的题目');
          if (!alive) return;

          applyQuestions(items, items.length, false);
          setValues({});
          setIndex(0);
          setLayout('single');
          return;
        }


        const { rows, total: serverTotal } = await fetchPage(1);
        const items = rows.map(rowToQuestion);
        if (!items.length) throw new Error('这个题库还没有可练习的题目');
        if (!alive) return;
        applyQuestions(items, Math.max(serverTotal, items.length), items.length < serverTotal);
        setValues({});
        setIndex(0);
        setLayout('single');
      } catch (e) {
        if (alive) setError((e as Error).message || '加载练习失败');
      } finally {
        if (alive) setLoading(false);
      }
    };

    void load();
    return () => {
      alive = false;
    };
  }, [repoId, mode, search, fetchPage, resetPool]);

  const root = useMemo(
    () => (questions.length ? buildRoot(`practice-${repoId}`, repoName, questions) : undefined),
    [questions, repoId, repoName],
  );

  const flat = useMemo(() => (root ? flattenSchema(root) : []), [root]);

  const sheetTotal = Math.max(total, flat.length);
  const hasMore = paged && questions.length < total;
  const answeredIds = useMemo(() => {
    const set = new Set<string>();
    for (const question of flat) {
      if (!isEmptyAnswer(values[question.id], true)) set.add(question.id);
    }
    return set;
  }, [flat, values]);
  const answeredCount = answeredIds.size;
  const currentIndex = Math.min(index, Math.max(sheetTotal - 1, 0));
  const currentQuestion = flat[currentIndex];


  useEffect(() => {
    if (!flat.length) return;
    if (index > flat.length - 1) setIndex(flat.length - 1);
  }, [flat.length, index]);


  useEffect(() => {
    if (!initialized || !root || phase === 'result' || submittedRef.current) return;

    if (root.id !== `practice-${repoId}`) return;
    const progress: PracticeProgress = {
      repoId,
      repoName,
      root,
      values,
      index,
      layout,
      updatedAt: Date.now(),
      total: sheetTotal,
      paged,
    };
    try {
      localStorage.setItem(practiceKey(repoId), JSON.stringify(progress));
    } catch {
      // localStorage 满/被禁用时不影响继续答题
    }
  }, [initialized, root, phase, values, index, layout, repoId, repoName, sheetTotal, paged]);

  useEffect(() => {
    if (questions.length) setInitialized(true);
  }, [questions.length]);



  useEffect(() => {
    if (layout !== 'scroll' || !hasMore) return;
    const sentinel = sentinelRef.current;
    let observer: IntersectionObserver | undefined;
    if (sentinel && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) void loadMore();
        },
        { rootMargin: '320px' },
      );
      observer.observe(sentinel);
    }
    let ticking = false;
    const check = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        ticking = false;
        const el = sentinelRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight + 320 && rect.bottom > -100) void loadMore();
      });
    };
    window.addEventListener('scroll', check, true);
    window.addEventListener('resize', check);
    check();
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', check, true);
      window.removeEventListener('resize', check);
    };
  }, [layout, hasMore, loadMore, flat.length]);


  useEffect(() => {
    if (!scrollTarget) return;
    const element = document.querySelector(`[data-qid="${scrollTarget}"]`);
    if (!element) return;
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setScrollTarget(undefined);
  }, [scrollTarget, questions]);

  const setZoomTier = (value: number) => {
    setZoom(applyZoom(value));
  };

  const submit = async () => {
    if (!root) return;
    setSubmitting(true);
    try {


      const finalRoot = buildRoot(`practice-${repoId}`, repoName, questionsRef.current);

      await post('/api/public/saveAnswer', {
        projectId: 'exercise',
        repoId,
        examExerciseType: mode === 'random' ? 'R' : 'O',
        survey: finalRoot,
        answer: values,
        tempSave: 1,
      });
      submittedRef.current = true;
      localStorage.removeItem(practiceKey(repoId));
      message.success(`练习已提交，共 ${flatOf(questionsRef.current).length} 道题`);
      setPhase('result');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const confirmSubmit = () => {
    if (!root || submitting) return;
    const unanswered = Math.max(0, sheetTotal - answeredCount);
    const title =
      answeredCount === 0
        ? '尚未作答，确认提交？'
        : unanswered > 0
          ? `还有 ${unanswered} 题未作答，确认提交？`
          : '确认提交本次练习？';
    const content =
      answeredCount === 0
        ? '您还没有作答任何题目，直接提交不会产生错题记录。'
        : unanswered > 0
          ? `当前已答 ${answeredCount} / ${sheetTotal} 题，还有 ${unanswered} 题未答。仅答错的客观题会加入错题本，未作答的题目不会记入错题本。`
          : `全部 ${sheetTotal} 题已作答，提交后可查看完整复盘与解析。`;
    modal.confirm({
      title,
      content,
      okText: '确认提交',
      cancelText: '继续练习',
      onOk: () => submit(),
    });
  };

  useEffect(() => {
    void get<string[]>('/api/repo/book/favorites')
      .then((ids) => setFavorites(new Set(ids ?? [])))
      .catch(() => undefined);
  }, []);

  const toggleFavorite = async (schema: SurveySchema) => {
    try {
      const next = await post<boolean>('/api/repo/book/favorite', {
        templateId: schema.id,
        name: schema.title,
      });
      setFavorites((prev) => {
        const copy = new Set(prev);
        if (next) copy.add(schema.id);
        else copy.delete(schema.id);
        return copy;
      });
      message.success(next ? '已收藏，可在练习册里继续做' : '已取消收藏');
    } catch (e) {
      message.error((e as Error).message || '收藏失败');
    }
  };

  const toggleMark = (schema: SurveySchema) => {
    const next = { ...marks };
    if (next[schema.id]) delete next[schema.id];
    else next[schema.id] = true;
    setMarks(next);
    writeMarks(repoId, next);
  };

  const autoNextStateRef = useRef({
    layout,
    instantMode,
    currentIndex,
    sheetTotal,
    currentQuestion,
    goTo,
  });
  autoNextStateRef.current = { layout, instantMode, currentIndex, sheetTotal, currentQuestion, goTo };

  const handleValueChange = useCallback((qId: string, value: AnswerValue) => {
    setValues((prev) => ({ ...prev, [qId]: value }));
    const st = autoNextStateRef.current;
    if (st.layout !== 'single' || !st.currentQuestion || st.currentQuestion.id !== qId) return;
    if (isEmptyAnswer(value, true) || st.currentIndex >= st.sheetTotal - 1) return;
    const qType = st.currentQuestion.schema.type;
    if (qType !== 'Radio' && qType !== 'Judge' && qType !== 'Select') return;
    // 练习模式答错时停留在当前题查看解析，不自动跳下一题
    if (st.instantMode && practiceVerdict(st.currentQuestion.schema, value) === false) return;
    const nextIdx = st.currentIndex + 1;
    window.clearTimeout(autoNextRef.current);
    autoNextRef.current = window.setTimeout(() => {
      void autoNextStateRef.current.goTo(nextIdx);
    }, st.instantMode ? 450 : 350);
  }, []);

  const markApi = useMemo<QuestionMarkApi>(
    () => ({
      isMarked: (qId) => Boolean(marks[qId]),
      toggle: (qId) => {
        const question = flat.find((item) => item.id === qId);
        if (question) toggleMark(question.schema);
      },
    }),
    [marks, flat],
  );
  const favoriteApi = useMemo<QuestionFavoriteApi>(
    () => ({
      enabled: true,
      showInline: layout === 'scroll',
      isFavorite: (qId) => favorites.has(qId),
      toggleFavorite: (schema) => void toggleFavorite(schema),
    }),
    [layout, favorites],
  );

  const goBack = () => {
    if (repoId) navigate(`/repo/${repoId}/practice`);
    else navigate('/repo/index', { replace: true });
  };

  if (loading) {
    return (
      <div style={{ padding: 60, textAlign: 'center' }}>
        <Spin />
      </div>
    );
  }

  if (error || !root || !flat.length) {
    return (
      <div className="bp-card" style={{ padding: 30 }}>
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={error || '这个题库还没有可练习的题目'}
        >
          <Button onClick={goBack}>返回题库</Button>
        </Empty>
      </div>
    );
  }

  const pageSchema: SurveySchema | undefined = currentQuestion
    ? { ...root, children: [currentQuestion.schema] }
    : undefined;

  if (phase === 'result' && root) {
    const reviewViews = flat.map((q) => buildView(q, values[q.id]));
    const correctCount = reviewViews.filter((v) => v.status === 'correct').length;
    const onlyWrongViews = reviewViews.filter((v) => v.judgeable && v.status === 'wrong');
    const unansweredViews = reviewViews.filter((v) => v.status === 'unanswered');
    const activeFilter =
      resultFilter === 'wrong' && onlyWrongViews.length === 0
        ? unansweredViews.length > 0
          ? 'unanswered'
          : 'all'
        : resultFilter === 'unanswered' && unansweredViews.length === 0
          ? 'all'
          : resultFilter;
    const shownViews =
      activeFilter === 'wrong' ? onlyWrongViews : activeFilter === 'unanswered' ? unansweredViews : reviewViews;
    const restartPractice = () => {
      setValues({});
      setPracticeTouched({});
      setIndex(0);
      setPhase('answer');
    };
    return (
      <div className="sk-answer" style={{ maxWidth: 900, margin: '0 auto' }}>
        <div
          className="bp-card"
          style={{
            padding: 16,
            marginBottom: 14,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div className="bp-title" style={{ fontSize: 16 }}>
              {repoName} · 练习复盘
            </div>
            <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginTop: 4 }}>
              共 {reviewViews.length} 题 · 答对 {correctCount} 题 · 答错 {onlyWrongViews.length} 题 · 未答 {unansweredViews.length} 题
            </div>
            {unansweredViews.length > 0 && (
              <div style={{ fontSize: 11, color: 'var(--bp-hint)', marginTop: 4 }}>
                注：仅答错的客观题已自动记入错题本，未作答的题目不会记入错题本。
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {onlyWrongViews.length > 0 && (
              <Button onClick={() => navigate(`/repo/book?type=1&repoId=${encodeURIComponent(repoId)}`)}>
                去错题本复刷（{onlyWrongViews.length}）
              </Button>
            )}
            <Button onClick={restartPractice}>再练一遍</Button>
            <Button type="primary" onClick={goBack}>
              返回题库
            </Button>
          </div>
        </div>
        <div style={{ marginBottom: 12 }}>
          <Segmented
            value={activeFilter}
            onChange={(value) => setResultFilter(value as 'wrong' | 'unanswered' | 'all')}
            options={[
              { label: `答错 (${onlyWrongViews.length})`, value: 'wrong', disabled: onlyWrongViews.length === 0 },
              { label: `未答 (${unansweredViews.length})`, value: 'unanswered', disabled: unansweredViews.length === 0 },
              { label: `全部 (${reviewViews.length})`, value: 'all' },
            ]}
          />
        </div>
        {shownViews.map((view) => (
          <QuestionCard key={view.q.id} view={view} />
        ))}
      </div>
    );
  }

  const markedCount = Object.values(marks).filter(Boolean).length;

  return (
    <div
      className={`sk-answer sk-practice-wrap${layout === 'single' ? ' sk-onepage-compact sk-onepage-pad' : ''}`}
    >
      <div className="bp-card sk-practice-topbar">
        {!isMobile && <Button type="text" icon={<ArrowLeftOutlined />} onClick={goBack} />}
        <div style={{ minWidth: 0, flex: '1 1 160px' }}>
          <div className="bp-title" style={{ fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {repoName}
          </div>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 3 }}>
            <Tag color={mode === 'random' ? 'orange' : 'blue'}>
              {mode === 'random' ? '随机练习' : mode === 'resume' ? '继续练习' : '顺序练习'}
            </Tag>
            {layout === 'single'
              ? `第 ${currentIndex + 1} / ${sheetTotal} 题`
              : `已答 ${answeredCount} / ${sheetTotal} 题`}
            {paged && (
              <span style={{ color: 'var(--bp-hint)' }}>
                {` · 已加载 ${flat.length} / 共 ${sheetTotal} 题`}
              </span>
            )}
          </div>
        </div>
        {isMobile ? (
          <Popover
            trigger="click"
            placement="bottomRight"
            content={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 210, padding: '2px 0' }}>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 4 }}>练习模式</div>
                  <Segmented
                    block
                    value={instantMode ? 'practice' : 'exam'}
                    onChange={(value) => setInstantMode(value === 'practice')}
                    options={[
                      { label: '练习模式', value: 'practice' },
                      { label: '测验模式', value: 'exam' },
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
                    icon={themeMode === 'dark' ? <SunOutlined /> : <MoonOutlined />}
                    onClick={toggleTheme}
                  >
                    {themeMode === 'dark' ? '亮色模式' : '暗色模式'}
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
              value={instantMode ? 'practice' : 'exam'}
              onChange={(value) => setInstantMode(value === 'practice')}
              options={[
                { label: '练习模式', value: 'practice' },
                { label: '测验模式', value: 'exam' },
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
              aria-label={themeMode === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
              title={themeMode === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
              icon={themeMode === 'dark' ? <SunOutlined /> : <MoonOutlined />}
              onClick={toggleTheme}
            />
          </>
        )}
      </div>


      <div className="bp-card sk-practice-card">
        <QuestionFavoriteContext.Provider value={favoriteApi}>
          <QuestionMarkContext.Provider value={markApi}>
        {jumpingTo !== undefined && (
          <div style={{ fontSize: 11, color: 'var(--bp-orange)', marginBottom: 8 }}>
            {`正在加载第 ${jumpingTo + 1} 题…`}
          </div>
        )}
        {layout === 'single' ? (
          pageSchema && currentQuestion ? (
            <>
              <SchemaRenderer
                schema={pageSchema}
                values={values}
                onChange={handleValueChange}
                mode="answer"
                numberOffset={currentIndex}
              />
              {instantMode && (
                <>
                  {!PRACTICE_CHOICE_TYPES.has(currentQuestion.schema.type) &&
                    !practiceTouched[currentQuestion.schema.id] &&
                    !isEmptyAnswer(values[currentQuestion.schema.id]) && (
                      <div style={{ marginTop: 10 }}>
                        <Button
                          size="small"
                          onClick={() =>
                            setPracticeTouched((prev) => ({ ...prev, [currentQuestion.schema.id]: true }))
                          }
                        >
                          核对答案
                        </Button>
                      </div>
                    )}
                  <PracticeFeedback
                    schema={currentQuestion.schema}
                    value={values[currentQuestion.schema.id]}
                    touched={Boolean(practiceTouched[currentQuestion.schema.id])}
                  />
                </>
              )}
            </>
          ) : (
            <div style={{ padding: 24, textAlign: 'center' }}>
              <Spin />
            </div>
          )
        ) : (
          <>
            {instantMode ? (
              flat.map((item, idx) => (
                <div key={item.id} data-qid={item.id} style={{ marginBottom: 14 }}>
                  <SchemaRenderer
                    schema={{ ...root, children: [item.schema] }}
                    values={values}
                    onChange={handleValueChange}
                    mode="answer"
                    numberOffset={idx}
                  />
                  {!PRACTICE_CHOICE_TYPES.has(item.schema.type) &&
                    !practiceTouched[item.schema.id] &&
                    !isEmptyAnswer(values[item.schema.id]) && (
                      <div style={{ marginTop: 8 }}>
                        <Button
                          size="small"
                          onClick={() => setPracticeTouched((prev) => ({ ...prev, [item.schema.id]: true }))}
                        >
                          核对答案
                        </Button>
                      </div>
                    )}
                  <PracticeFeedback
                    schema={item.schema}
                    value={values[item.schema.id]}
                    touched={Boolean(practiceTouched[item.schema.id])}
                  />
                </div>
              ))
            ) : (
              <SchemaRenderer
                schema={root}
                values={values}
                onChange={handleValueChange}
                mode="answer"
              />
            )}
            {hasMore && (
              <div
                ref={sentinelRef}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 8,
                  padding: '18px 0 4px',
                  marginTop: 8,
                  borderTop: '1px dashed var(--bp-line-soft)',
                }}
              >
                <span style={{ fontSize: 11, color: 'var(--bp-hint)' }}>
                  {`已加载 ${flat.length} / 共 ${sheetTotal} 题`}
                </span>
                <Button size="small" loading={loadingMore} onClick={() => void loadMore()}>
                  加载更多
                </Button>
              </div>
            )}
          </>
        )}
          </QuestionMarkContext.Provider>
        </QuestionFavoriteContext.Provider>
      </div>

      {layout === 'single' ? (
        <div className="sk-onepage-bar">
          <Button
            icon={<LeftOutlined />}
            disabled={currentIndex <= 0 || jumpingTo !== undefined}
            onClick={() => void goTo(currentIndex - 1)}
            style={{ flexShrink: 0, paddingInline: isMobile ? 8 : undefined }}
          >
            {isMobile ? '上题' : '上一题'}
          </Button>
          {currentQuestion && (
            <Button
              icon={marks[currentQuestion.schema.id] ? <FlagFilled /> : <FlagOutlined />}
              onClick={() => toggleMark(currentQuestion.schema)}
              title={marks[currentQuestion.schema.id] ? '已标记' : '标记'}
              style={{ flexShrink: 0, paddingInline: isMobile ? 8 : undefined }}
            >
              {!isMobile && (marks[currentQuestion.schema.id] ? '已标记' : '标记')}
            </Button>
          )}
          {currentQuestion && (
            <Button
              icon={favorites.has(currentQuestion.schema.id) ? <StarFilled /> : <StarOutlined />}
              onClick={() => void toggleFavorite(currentQuestion.schema)}
              title={favorites.has(currentQuestion.schema.id) ? '已收藏' : '收藏'}
              style={{ flexShrink: 0, paddingInline: isMobile ? 8 : undefined }}
            >
              {!isMobile && (favorites.has(currentQuestion.schema.id) ? '已收藏' : '收藏')}
            </Button>
          )}
          <Button
            icon={<RightOutlined />}
            iconPosition="end"
            disabled={currentIndex >= sheetTotal - 1 || jumpingTo !== undefined}
            onClick={() => void goTo(currentIndex + 1)}
            style={{ flexShrink: 0, paddingInline: isMobile ? 8 : undefined }}
          >
            {isMobile ? '下题' : '下一题'}
          </Button>
          <Button
            type="primary"
            loading={submitting}
            onClick={confirmSubmit}
            style={{ flexShrink: 0, paddingInline: isMobile ? 10 : undefined }}
          >
            提交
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
          <Button type="primary" loading={submitting} onClick={confirmSubmit}>
            标记完成
          </Button>
        </div>
      )}

      {sheetTotal > 1 && (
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
              {answeredCount}/{sheetTotal}
            </span>
            {markedCount > 0 && <span className="sk-sheet-fab-dot" aria-hidden="true" />}
          </button>
          <Drawer
            title={markedCount > 0 ? `答题卡 · 已答 ${answeredCount}/${sheetTotal} · 标记 ${markedCount}` : `答题卡 · 已答 ${answeredCount}/${sheetTotal}`}
            placement="right"
            width={isMobile ? '84vw' : 340}
            open={sheetOpen}
            onClose={() => setSheetOpen(false)}
          >
            <div style={{ fontSize: 11, color: 'var(--bp-hint)', marginBottom: 10 }}>
              {hasMore
                ? `已加载 ${flat.length} / 共 ${sheetTotal} 题 · 灰色序号点击后再取题`
                : `共 ${sheetTotal} 题`}
            </div>
            {(() => {
              const gridStyle = {
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(38px, 1fr))',
                gap: 8,
              } as const;
              const unloadedCount = Math.max(0, sheetTotal - flat.length);
              const unloadedButtons =
                unloadedCount > 0
                  ? Array.from({ length: unloadedCount }, (_, offset) => {
                      const itemIndex = flat.length + offset;
                      const isCurrent = itemIndex === currentIndex;
                      const isJumping = jumpingTo === itemIndex;
                      return (
                        <button
                          key={itemIndex}
                          type="button"
                          disabled={isJumping}
                          onClick={() => {
                            setSheetOpen(false);
                            void goTo(itemIndex);
                          }}
                          title={`第 ${itemIndex + 1} 题 · 未加载，点击后先取题`}
                          style={sheetButtonStyle({ answered: false, isCurrent, loaded: false, loading: isJumping })}
                        >
                          {itemIndex + 1}
                        </button>
                      );
                    })
                  : null;
              return (
                <AnswerSheetView
                  items={flat}
                  grouping={groupAnswerSheetItems(flat, (q) => q.type, (q) => answeredIds.has(q.id))}
                  mode={sheetViewMode}
                  onModeChange={handleSheetViewModeChange}
                  gridClassName=""
                  gridStyle={gridStyle}
                  renderItem={(question, itemIndex) => {
                    const answered = answeredIds.has(question.id);
                    const isCurrent = itemIndex === currentIndex;
                    const isJumping = jumpingTo === itemIndex;
                    return (
                      <button
                        key={question.id}
                        type="button"
                        disabled={isJumping}
                        onClick={() => {
                          setSheetOpen(false);
                          void goTo(itemIndex);
                        }}
                        title={`第 ${itemIndex + 1} 题${answered ? ' · 已答' : ''}`}
                        style={sheetButtonStyle({ answered, isCurrent, loaded: true, loading: isJumping })}
                      >
                        {itemIndex + 1}
                      </button>
                    );
                  }}
                  trailingGroup={
                    unloadedButtons
                      ? {
                          label: '待加载',
                          countLabel: `${unloadedCount} 题`,
                          content: unloadedButtons,
                        }
                      : null
                  }
                  flatTrailing={unloadedButtons}
                />
              );
            })()}
          </Drawer>
        </>
      )}
    </div>
  );
}
