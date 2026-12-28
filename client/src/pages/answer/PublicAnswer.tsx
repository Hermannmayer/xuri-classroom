import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App, Spin } from 'antd';
import { AnswerLoginGate, AnswerPasswordGate, AnswerResultView } from './AnswerGateViews';
import { AnswerTopBar } from './AnswerTopBar';
import { AnswerOnePageBar, AnswerSheetAndFooterBar } from './AnswerSubmitBars';
import { AnswerFatalGate, AnswerWechatGate } from './AnswerEarlyGates';
import { AnswerCanvasArea } from './AnswerCanvasArea';
import {
  buildAnswerFlowNodes,
  buildCalculateRulesList,
  buildJumpRulesMap,
  computeJumpFlowState,
  evalRuleExprText,
} from './answerFlowHelpers';
import { useAnswerBatchLoader } from './useAnswerBatchLoader';
import { useAnswerAntiCheat, useAnswerFullscreen } from './useAnswerAntiCheat';
import { useAnswerDraftEffects } from './useAnswerDraftEffects';
import { useAnswerProjectLoader } from './useAnswerProjectLoader';
import { useAnswerSubmit } from './useAnswerSubmit';
import { useAnswerPassMode } from './useAnswerPassMode';
import { AnswerNameAndBanners } from './AnswerNameAndBanners';
import { useAnswerSheetAndMarks } from './useAnswerSheetAndMarks';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { PublicSessionFields } from '../../api/project';
import { readSheetViewMode, writeSheetViewMode, type SheetViewMode } from '../../utils/answerSheet';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useDeepLinkBackGuard } from '../../navigation/mobileNav';
import { useThemeMode } from '../../theme/ThemeProvider';
import { useI18n } from '../../i18n/I18nProvider';
import BrandFooter from '../../components/BrandFooter';
import { applyZoom, readZoom } from '../../utils/uiZoom';
import type { AnswerValue } from '../../renderer/types';
import { isEmptyAnswer } from '../../schema/empty';
import { type FlatQuestion } from '../../schema/flatten';
import { evaluateHierarchyVisible, type VisibilityNode } from '../../schema/rules/visibility';
import { type EvalContext } from '../../schema/rules/engine';
import { evaluateJump } from '../../schema/rules/jump';
import { calculateValue } from '../../schema/rules/calculate';
import type { PublicAnswerView, PublicProjectView } from '../../schema/project';
import { DATA_TYPES, type SurveySchema } from '../../schema/types';
import { readMarks } from '../../utils/answerStorage';
import AnonymousAnswersDrawer from './AnonymousAnswersDrawer';
import '../../styles/answer.css';


import {
  ANSWERER_NAME_KEY,
  calculatedAnswer,
  type AnswerFlowNode,
} from './answerHelpers';

/** 从整棵树里摘出单道题（一页一题时用） */
export function pickQuestionNode(root: SurveySchema, id: string): SurveySchema | undefined {
  if (root.id === id) return root;
  for (const child of root.children ?? []) {
    const hit = pickQuestionNode(child, id);
    if (hit) return hit;
  }
  return undefined;
}

export default function PublicAnswer() {
  const { t } = useI18n();
  const { id = '', answerId: routeAnswerId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();





  const previewMode = searchParams.get('preview') === '1';

  const classToken = searchParams.get('classToken') || undefined;

  const sessionToken = searchParams.get('s') || undefined;

  const freshAttempt = searchParams.get('fresh') === '1';
  const { modal } = App.useApp();
  const [loading, setLoading] = useState(true);
  const [project, setProject] = useState<PublicProjectView>();
  const [questionCache, setQuestionCache] = useState<Record<string, SurveySchema>>({});
  const [questionLoading, setQuestionLoading] = useState<Record<string, boolean>>({});
  const [questionErrors, setQuestionErrors] = useState<Record<string, boolean>>({});
  const questionCacheRef = useRef<Record<string, SurveySchema>>({});
  const questionPendingRef = useRef<Map<string, Promise<SurveySchema>>>(new Map());
  const [values, setValues] = useState<Record<string, AnswerValue>>({});
  const [displays, setDisplays] = useState<Record<string, boolean>>({});
  const [jumpEndId, setJumpEndId] = useState<string>();
  const [needPassword, setNeedPassword] = useState(false);
  const [needLogin, setNeedLogin] = useState(false);
  const [needWechatAuth, setNeedWechatAuth] = useState(false);
  const [wechatAuthLoading, setWechatAuthLoading] = useState(false);
  const [password, setPassword] = useState('');
  const [fatal, setFatal] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<PublicAnswerView>();
  const [resultSurvey, setResultSurvey] = useState<SurveySchema>();
  const [answerId, setAnswerId] = useState<string>();
  /** 题目标记（只存本地，见 marksKey 注释）：{ 题目 id: true } */
  const [marks, setMarks] = useState<Record<string, boolean>>(() => readMarks(id));
  /** 当前用户收藏的题目 id；登录后拉一次，按钮状态即时更新 */
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());

  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const isMobile = useIsMobile();
  useDeepLinkBackGuard(isMobile, '/tasks');
  const { mode, toggle: toggleTheme } = useThemeMode();
  const [zoom, setZoom] = useState<number>(() => readZoom());
  const { canFullscreen, isFullscreen, toggleFullscreen } = useAnswerFullscreen();

  const [answererName, setAnswererName] = useState<string>(() => {
    try {
      return localStorage.getItem(ANSWERER_NAME_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [page, setPage] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetViewMode, setSheetViewMode] = useState<SheetViewMode>(() => readSheetViewMode());
  const handleSheetViewModeChange = (mode: SheetViewMode) => {
    setSheetViewMode(mode);
    writeSheetViewMode(mode);
  };

  const [answersOpen, setAnswersOpen] = useState(false);
  const [overlayDocExpanded, setOverlayDocExpanded] = useState(true);
  const [nearBottom, setNearBottom] = useState(false);
  const [switchCount, setSwitchCount] = useState(0);

  const [startedAt, setStartedAt] = useState<number>();
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const [examLocked, setExamLocked] = useState(false);

  const [passLockedQuestion, setPassLockedQuestion] = useState<string | null>(null);

  const [redirectLeft, setRedirectLeft] = useState<number | null>(null);

  const passTimesRef = useRef<Record<string, number>>({});

  const passTimeoutsRef = useRef<string[]>([]);

  const passDeadlineRef = useRef(0);
  const confirmModalRef = useRef<{ destroy: () => void } | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const tempSaveTimerRef = useRef<number | null>(null);

  const passSettledRef = useRef<string | null>(null);
  const passTimerRef = useRef<number | undefined>(undefined);

  const valuesRef = useRef(values);
  useEffect(() => {
    valuesRef.current = values;
  });

  const [practiceTouched, setPracticeTouched] = useState<Record<string, boolean>>({});
  const contentRef = useRef<HTMLDivElement>(null);

  const submittedRef = useRef(false);

  const submittingRef = useRef(false);

  const submittedOnceRef = useRef(false);

  const { submitPassword } = useAnswerProjectLoader({
    id,
    routeAnswerId,
    classToken,
    sessionToken,
    freshAttempt,
    previewMode,
    password,
    setPassword,
    setLoading,
    setFatal,
    setProject,
    setNeedWechatAuth,
    setNeedPassword,
    setNeedLogin,
    setServerOffsetMs,
    setStartedAt,
    setExamLocked,
    setAnswerId,
    setValues,
    setSwitchCount,
    setQuestionCache,
    setQuestionLoading,
    setQuestionErrors,
    setPracticeTouched,
    setPassLockedQuestion,
    questionCacheRef,
    questionPendingRef,
    idempotencyKeyRef,
    submittedRef,
    submittedOnceRef,
    passTimerRef,
    passTimesRef,
    passTimeoutsRef,
    passSettledRef,
  });

  useAnswerDraftEffects({
    id,
    classToken,
    project,
    result,
    values,
    setValues,
    loggedIn,
    setLoggedIn,
    setFavorites,
    tempSaveTimerRef,
    submittingRef,
    submittedRef,
  });

  const exerciseMode = project?.setting?.examSetting?.exerciseMode === true;

  const showProgress = project?.setting?.answerSetting?.progressBar !== false;
  const showSheet = project?.setting?.answerSetting?.answerSheetVisible !== false;

  const passMode = project?.setting?.examSetting?.passMode === true;
  const passModePerSeconds = project?.setting?.examSetting?.passModePerSeconds;

  const onePage = Boolean(project?.setting?.answerSetting?.onePageOneQuestion) || passMode;
  const autoNextRef = useRef<number | undefined>(undefined);
  const autoNext = project?.setting?.answerSetting?.autoNextAfterAnswer !== false;

  useEffect(() => () => window.clearTimeout(autoNextRef.current), []);

  const showQuestionNumber = project?.setting?.answerSetting?.questionNumber !== false;

  const copyEnabled = project?.setting?.answerSetting?.copyEnabled !== false;

  const redirectUrl = project?.setting?.submittedSetting?.redirectUrl?.trim() || '';
  const safeRedirectUrl = useMemo(() => {
    if (!redirectUrl) return undefined;
    try {
      const url = new URL(redirectUrl, location.origin);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : undefined;
    } catch {
      return undefined;
    }
  }, [redirectUrl]);

  const wrongPracticeEnabled = loggedIn === true && exerciseMode;
  /** 填空/简答类在失焦后才判题 */
  const markPracticeTouched = (qId: string) => {
    setPracticeTouched((prev) => (prev[qId] ? prev : { ...prev, [qId]: true }));
  };

  /** 预览内嵌在编辑器的弹窗里，返回会在 iframe 内加载主界面并叠一层，预览态直接不给返回入口 */
  const canGoBack = loggedIn === true && !previewMode;

  /** 从「我的答卷」里选一条：考试走现有成绩单路由，问卷走答题页的 answerId 路由 */
  const openPickedAnswer = (pickedId: string) => {
    setAnswersOpen(false);
    const qs = new URLSearchParams();
    if (sessionToken) qs.set('s', sessionToken);
    const fromCourse = searchParams.get('fromCourse');
    if (fromCourse) qs.set('fromCourse', fromCourse);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    if (project?.mode === 'exam') navigate(`/s/${id}/exam-result/${pickedId}${query}`);
    else navigate(`/s/${id}/${pickedId}${query}`);
  };
  const flowNodes = useMemo<AnswerFlowNode[]>(
    () => buildAnswerFlowNodes(project, questionCache),
    [project, questionCache],
  );

  const flatQuestions = useMemo(
    () =>
      flowNodes
        .filter((node): node is { kind: 'question'; question: FlatQuestion } => node.kind === 'question')
        .map((node) => node.question),
    [flowNodes],
  );

  const jumpRules = useMemo(() => buildJumpRulesMap(flatQuestions), [flatQuestions]);
  const calculateRules = useMemo(() => buildCalculateRulesList(flatQuestions), [flatQuestions]);

  const displaysForEngine = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [key, visible] of Object.entries(displays)) {
      map[key] = visible === false ? 'hidden' : 'visible';
    }
    return map;
  }, [displays]);

  const ruleTitles = useMemo(() => {
    const map: Record<string, string> = {};
    for (const q of flatQuestions) map[q.id] = q.title;
    return map;
  }, [flatQuestions]);

  const evalRuleExpr = useCallback(evalRuleExprText, []);

  const jumpFlowState = useMemo(
    () =>
      computeJumpFlowState({
        flatQuestions,
        displays,
        jumpRules,
        values,
        ruleTitles,
        displaysForEngine,
      }),
    [flatQuestions, displays, jumpRules, values, ruleTitles, displaysForEngine],
  );

  const effectiveJumpEndId = jumpEndId ?? jumpFlowState.autoEndId;

  const visibleQuestions = useMemo(() => {
    const list = flatQuestions.filter((q) => displays[q.id] !== false && !jumpFlowState.skipped.has(q.id));
    if (!effectiveJumpEndId) return list;
    const cut = list.findIndex((q) => q.id === effectiveJumpEndId);
    return cut < 0 ? list : list.slice(0, cut + 1);
  }, [flatQuestions, displays, jumpFlowState.skipped, effectiveJumpEndId]);
  const total = visibleQuestions.length;
  const currentIndex = Math.min(page, Math.max(total - 1, 0));
  const currentQuestion = visibleQuestions[currentIndex];

  /** 题号只按数据题累计：文件题进答题流后不占编号，避免既有题号漂移 */
  const dataNumberOffset = (questionId?: string) => {
    const at = questionId ? visibleQuestions.findIndex((question) => question.id === questionId) : -1;
    if (at < 0) return 0;
    let count = 0;
    for (let i = 0; i < at; i += 1) if (DATA_TYPES.has(visibleQuestions[i].type)) count += 1;
    return count;
  };

  const jumpCutId =
    effectiveJumpEndId && visibleQuestions.some((question) => question.id === effectiveJumpEndId)
      ? effectiveJumpEndId
      : undefined;

  const visibleFlowSchemas = useMemo(() => {
    const visibleIds = new Set(visibleQuestions.map((question) => question.id));
    const schemas: SurveySchema[] = [];
    for (const node of flowNodes) {
      if (node.kind === 'material') {
        if (displays[node.schema.id] !== false) schemas.push(node.schema);
        continue;
      }
      if (node.kind === 'structure') {
        if (displays[node.schema.id] !== false) schemas.push(node.schema);
        continue;
      }
      if (visibleIds.has(node.question.id)) {
        const schema = questionCache[node.question.id];
        if (schema) schemas.push(schema);
      }
      if (jumpCutId && node.question.id === jumpCutId) break;
    }
    return schemas;
  }, [displays, flowNodes, jumpCutId, questionCache, visibleQuestions]);

  const materialsForCurrent = useMemo<SurveySchema[]>(() => {
    if (!onePage || !currentQuestion) return [];
    const materials: SurveySchema[] = [];
    for (const node of flowNodes) {
      if (node.kind === 'material' || node.kind === 'structure') {
        if (displays[node.schema.id] !== false) materials.push(node.schema);
        continue;
      }
      if (node.question.id === currentQuestion.id) break;
      materials.length = 0;
    }
    return materials;
  }, [currentQuestion, displays, flowNodes, onePage]);

  const trailingMaterials = useMemo<SurveySchema[]>(() => {
    const materials: SurveySchema[] = [];
    for (const node of flowNodes) {
      if (node.kind === 'material' || node.kind === 'structure') {
        if (displays[node.schema.id] !== false) materials.push(node.schema);
      } else materials.length = 0;
    }
    return materials;
  }, [displays, flowNodes]);

  const orderOf = useMemo(() => new Map(flatQuestions.map((q, index) => [q.id, index])), [flatQuestions]);

  /** 跳转结果：end 表示结束答题，targetId 是下一道可见题；规则不成立或目标不合法时退回默认下一题 */
  const jumpStep = (qId: string): { end: boolean; targetId?: string } => {
    const index = visibleQuestions.findIndex((q) => q.id === qId);
    const fallback = { end: false, targetId: index < 0 ? undefined : visibleQuestions[index + 1]?.id };
    const rule = jumpRules.get(qId);
    if (!rule) return fallback;
    const jump = evaluateJump(rule, {
      values: valuesRef.current,
      titles: ruleTitles,
      displays: displaysForEngine,
    });
    if (!jump) return fallback;
    if (jump.end) return { end: true };
    const from = orderOf.get(qId) ?? -1;
    const target = orderOf.get(jump.targetQuestionId ?? '') ?? -1;
    if (target <= from) return fallback;
    const next = visibleQuestions.find((q) => (orderOf.get(q.id) ?? -1) >= target);
    return next ? { end: false, targetId: next.id } : { end: true };
  };

  const { loadQuestion } = useAnswerBatchLoader({
    id,
    answerId,
    classToken,
    previewMode,
    project,
    result,
    onePage,
    currentIndex,
    visibleQuestions,
    questionCache,
    questionCacheRef,
    questionPendingRef,
    questionErrors,
    setQuestionCache,
    setQuestionLoading,
    setQuestionErrors,
  });

  useEffect(() => {
    const nodes: VisibilityNode[] = flowNodes.map((node) =>
      node.kind === 'question'
        ? {
            id: node.question.id,
            type: node.question.type,
            parentId: node.parentId,
            visibleRule: node.question.schema.attribute?.visibleRule,
            title: node.question.title,
            isQuestion: true,
          }
        : {
            id: node.schema.id,
            type: node.schema.type,
            parentId: node.parentId,
            visibleRule: node.schema.attribute?.visibleRule,
            title: node.schema.title,
            isQuestion: false,
          },
    );
    setDisplays(evaluateHierarchyVisible(nodes, values));
  }, [flowNodes, values]);

  /** 来源题变化时重算：先算 next，只有目标值真的变了才写回，来源全为空时清空 */
  useEffect(() => {
    if (!calculateRules.length || result) return;
    setValues((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const item of calculateRules) {
        const computed = calculateValue(item.rule, (questionId) => prev[questionId]);
        const value = computed === undefined ? undefined : calculatedAnswer(item.schema, computed);
        if (value === undefined) {
          if (next[item.id] !== undefined) {
            delete next[item.id];
            changed = true;
          }
          continue;
        }
        if (JSON.stringify(next[item.id] ?? null) !== JSON.stringify(value)) {
          next[item.id] = value;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [values, calculateRules, result]);

  const answered = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const q of visibleQuestions) map[q.id] = !isEmptyAnswer(values[q.id], true);
    return map;
  }, [visibleQuestions, values]);

  const requiredMap = useMemo(() => {
    const map: Record<string, boolean> = {};
    const ctx: EvalContext = { values, titles: ruleTitles, displays: displaysForEngine };
    for (const q of visibleQuestions) {
      if (q.schema.attribute?.required) {
        map[q.id] = true;
      } else if (q.schema.attribute?.requiredRule) {
        map[q.id] = evalRuleExpr(q.schema.attribute.requiredRule, ctx).passed;
      } else {
        map[q.id] = false;
      }
    }
    return map;
  }, [visibleQuestions, values, ruleTitles, displaysForEngine, evalRuleExpr]);

  const unansweredRequired = visibleQuestions.filter(
    (q) => requiredMap[q.id] && !answered[q.id],
  );


  useEffect(() => {
    if (onePage) return;
    const el = contentRef.current;
    if (!el) return;
    const onScroll = () => {
      const rest = el.scrollHeight - el.scrollTop - el.clientHeight;
      setNearBottom(rest < 160);
    };
    el.addEventListener('scroll', onScroll);
    onScroll();
    return () => el.removeEventListener('scroll', onScroll);
  }, [onePage, values, visibleQuestions.length]);

  /** 答题人姓名改动：同步写 localStorage，刷新/断网续答时不丢 */
  const changeAnswererName = (next: string) => {
    setAnswererName(next);
    try {
      localStorage.setItem(ANSWERER_NAME_KEY, next);
    } catch {
      // 隐私模式/配额满：存不下就算了，不影响交卷
    }
  };

  const changeZoom = (value: number) => {
    setZoom(applyZoom(value));
  };

  const publicSession = project as (PublicProjectView & PublicSessionFields) | undefined;
  const sessionName = publicSession?.sessionName;
  const sessionEndAt = publicSession?.sessionEndAt;

  const minSubmitMinutes = project?.setting?.examSetting?.minSubmitMinutes;
  const switchLimit = project?.setting?.examSetting?.maxSwitchScreenTimes;

  const nameQuestion = flatQuestions.find(
    (q) => (q.type === 'FillBlank' || q.type === 'Textarea') && /姓名|名字/.test(q.title ?? ''),
  );

  const goToQuestion = (qId: string) => {
    const index = visibleQuestions.findIndex((q) => q.id === qId);
    if (index < 0) return;
    if (onePage) {
      setPage(index);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      document.querySelector(`[data-qid="${qId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const advanceFrom = (qId: string) => {
    const step = jumpStep(qId);
    if (step.end) {
      setJumpEndId(qId);
      return;
    }
    if (step.targetId) goToQuestion(step.targetId);
  };

  const { doSubmitRef, confirmSubmit } = useAnswerSubmit({
    id,
    answerId,
    setAnswerId,
    classToken,
    sessionToken,
    freshAttempt,
    previewMode,
    loggedIn,
    project,
    flatQuestions,
    visibleQuestions,
    values,
    nameQuestion,
    answererName,
    examLocked,
    passMode,
    passModePerSeconds,
    currentQuestion,
    startedAt,
    serverOffsetMs,
    minSubmitMinutes,
    unansweredRequired,
    ruleTitles,
    displaysForEngine,
    setSubmitting,
    setResultSurvey,
    setResult,
    setMarks,
    goToQuestion,
    modal,
    questionCacheRef,
    confirmModalRef,
    idempotencyKeyRef,
    tempSaveTimerRef,
    passTimesRef,
    passTimeoutsRef,
    passDeadlineRef,
    submittedRef,
    submittingRef,
    submittedOnceRef,
  });

  useAnswerAntiCheat({
    id,
    answerId,
    project,
    previewMode,
    copyEnabled,
    result,
    safeRedirectUrl,
    submittedRef,
    doSubmitRef,
    setSwitchCount,
    setExamLocked,
    setRedirectLeft,
  });


  const modifyAnswer = () => {
    submittedRef.current = false;
    idempotencyKeyRef.current = null;
    setResultSurvey(undefined);
    setResult(undefined);
  };


  const goBack = () => {
    if (previewMode) return;
    const fromCourse = searchParams.get('fromCourse');
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else if (fromCourse) navigate(`/learning/vod-courses/${encodeURIComponent(fromCourse)}`, { replace: true });
    else navigate('/home');
  };

  const { jumpTo, finishPassQuestion, handleAutoNextBlur, handleChange, handlePassBlur } = useAnswerPassMode({
    passMode,
    passModePerSeconds,
    autoNext,
    examLocked,
    onePage,
    exerciseMode,
    currentIndex,
    total,
    currentQuestion,
    visibleQuestions,
    values,
    valuesRef,
    setValues,
    setJumpEndId,
    setPage,
    setSheetOpen,
    setPassLockedQuestion,
    jumpStep,
    advanceFrom,
    doSubmitRef,
    autoNextRef,
    contentRef,
    passDeadlineRef,
    passTimesRef,
    passTimeoutsRef,
    passSettledRef,
    passTimerRef,
  });

  const { toggleFavorite, toggleMark, markedCount, markApi, favoriteApi, Sheet } = useAnswerSheetAndMarks({
    id,
    loggedIn,
    project,
    onePage,
    passMode,
    currentIndex,
    visibleQuestions,
    answered,
    requiredMap,
    marks,
    setMarks,
    favorites,
    setFavorites,
    sheetViewMode,
    handleSheetViewModeChange,
    jumpTo,
    dataNumberOffset,
  });

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Spin />
      </div>
    );
  }

  if (fatal) {
    return (
      <AnswerFatalGate
        id={id}
        fatal={fatal}
        classToken={classToken}
        sessionToken={sessionToken}
        loggedIn={loggedIn === true}
        previewMode={previewMode}
        navigate={navigate}
      />
    );
  }

  if (needWechatAuth) {
    return (
      <AnswerWechatGate
        id={id}
        wechatAuthLoading={wechatAuthLoading}
        setWechatAuthLoading={setWechatAuthLoading}
      />
    );
  }

  if (needPassword) {
    return (
      <AnswerPasswordGate
        password={password}
        setPassword={setPassword}
        submitPassword={submitPassword}
        showHomeButton={loggedIn === true && !previewMode}
        onGoHome={() => navigate('/home')}
      />
    );
  }

  if (needLogin) {
    return <AnswerLoginGate />;
  }

  if (!project) return null;

  if (result) {
    return (
      <AnswerResultView
        id={id}
        project={project}
        result={result}
        resultSurvey={resultSurvey}
        values={values}
        answersOpen={answersOpen}
        setAnswersOpen={setAnswersOpen}
        loggedIn={loggedIn}
        previewMode={previewMode}
        wrongPracticeEnabled={wrongPracticeEnabled}
        safeRedirectUrl={safeRedirectUrl}
        redirectLeft={redirectLeft}
        setRedirectLeft={setRedirectLeft}
        modifyAnswer={modifyAnswer}
        openPickedAnswer={openPickedAnswer}
        navigate={navigate}
      />
    );
  }

  const currentSchema = currentQuestion ? questionCache[currentQuestion.id] : undefined;
  const pageMaterials = onePage
    ? [...materialsForCurrent, ...(currentIndex >= total - 1 && !jumpCutId ? trailingMaterials : [])]
    : [];
  const schemaForCanvas: SurveySchema = {
    ...(project.survey ?? { id: project.id, title: project.name ?? '', type: 'Survey', attribute: {} }),
    children: onePage ? [...pageMaterials, ...(currentSchema ? [currentSchema] : [])] : visibleFlowSchemas,
  };
  const loadedCount = visibleQuestions.filter((question) => Boolean(questionCache[question.id])).length;
  const missingVisibleQuestions = visibleQuestions.filter((question) => !questionCache[question.id]);
  const loadingVisibleQuestions = missingVisibleQuestions.filter((question) => questionLoading[question.id]);
  const failedVisibleQuestions = missingVisibleQuestions.filter((question) => questionErrors[question.id]);

  const showSubmit = onePage ? currentIndex >= total - 1 : nearBottom;

  const jumpEnded = Boolean(effectiveJumpEndId) && visibleQuestions.some((question) => question.id === effectiveJumpEndId);

  const nameRequired = Boolean(project?.setting?.answerSetting?.answererNameRequired);
  const showAnswererName = !nameQuestion && loggedIn !== true;

  return (
    <div
      className={`sk-answer${onePage ? ' sk-onepage-compact' : ''}`}
      style={{
        minHeight: '100vh',
        paddingBottom: 96,
        backgroundImage: project.survey?.attribute?.backgroundImage
          ? `url(${project.survey.attribute.backgroundImage})`
          : undefined,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      {project.survey?.attribute?.headerImage && (
        <div style={{ maxWidth: 960, margin: '0 auto', padding: '12px 16px 0' }}>
          <img
            src={project.survey.attribute.headerImage}
            alt="页眉"
            style={{ width: '100%', display: 'block', objectFit: 'cover' }}
          />
        </div>
      )}
      <AnonymousAnswersDrawer
        open={answersOpen}
        projectId={id}
        projectName={project.name}
        loggedIn={loggedIn === true}
        onClose={() => setAnswersOpen(false)}
        onPick={openPickedAnswer}
      />


      {!showQuestionNumber && <style>{'.sk-answer .sk-question-number{display:none!important}'}</style>}
      {previewMode && (
        <div
          style={{
            maxWidth: 1080,
            margin: '10px auto 0',
            padding: '8px 14px',
            border: '1px dashed var(--bp-orange)',
            background: 'var(--bp-orange-weak)',
            color: 'var(--bp-orange)',
            fontSize: 12,
            lineHeight: 1.7,
          }}
        >
          预览模式：这是发布方视角的效果预览，作答不会保存，也不能交卷。
        </div>
      )}


      <AnswerTopBar
        id={id}
        project={project}
        canGoBack={canGoBack}
        goBack={goBack}
        exerciseMode={exerciseMode}
        sessionName={sessionName}
        setAnswersOpen={setAnswersOpen}
        classToken={classToken}
        freshAttempt={freshAttempt}
        startedAt={startedAt}
        serverOffsetMs={serverOffsetMs}
        minSubmitMinutes={minSubmitMinutes}
        sessionEndAt={sessionEndAt}
        passMode={passMode}
        passModePerSeconds={passModePerSeconds}
        passQuestionId={currentQuestion?.id}
        passDeadlineRef={passDeadlineRef}
        submittedRef={submittedRef}
        doSubmitRef={doSubmitRef}
        finishPassQuestion={finishPassQuestion}
        switchCount={switchCount}
        switchLimit={switchLimit}
        canFullscreen={canFullscreen}
        isFullscreen={isFullscreen}
        toggleFullscreen={toggleFullscreen}
        zoom={zoom}
        changeZoom={changeZoom}
        isMobile={isMobile}
        mode={mode}
        toggleTheme={toggleTheme}
      />



      <AnswerNameAndBanners
        showAnswererName={showAnswererName}
        nameRequired={nameRequired}
        answererName={answererName}
        changeAnswererName={changeAnswererName}
        showProgress={showProgress}
        onePage={onePage}
        currentIndex={currentIndex}
        total={total}
        answeredCount={Object.values(answered).filter(Boolean).length}
        passMode={passMode}
        passModePerSeconds={passModePerSeconds}
        examLocked={examLocked}
        jumpEnded={jumpEnded}
      />

      <div
        className="sk-answer-layout"
        ref={contentRef}
        style={examLocked ? { pointerEvents: 'none', opacity: 0.55 } : undefined}
      >

        {showSheet && (
          <aside className="sk-answer-sheet-side">
          <div style={{ fontSize: 10, letterSpacing: '0.16em', color: 'var(--bp-text-soft)', marginBottom: 8 }}>
            ANSWER SHEET / 答题卡
            {markedCount > 0 && (
              <div className="sk-sheet-marked-count">已标记 {markedCount} 题</div>
            )}
          </div>
          {Sheet}
          <div style={{ marginTop: 10, fontSize: 10, color: 'var(--bp-hint)', lineHeight: 1.8 }}>
            已答 {Object.values(answered).filter(Boolean).length} / {total}
            {unansweredRequired.length ? (
              <div style={{ color: 'var(--bp-orange)' }}>必填未答 {unansweredRequired.length}</div>
            ) : null}
          </div>
        </aside>
        )}

        <div style={{ flex: 1, minWidth: 0 }}>
          {onePage && (
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 10 }}>
              第 {currentIndex + 1} / {total} 题
            </div>
          )}

          {project?.setting?.pdfOverlayTemplate?.fileId &&
            project.setting.pdfOverlayTemplate.showInSurveyHeader !== false && (
              <div
                style={{
                  marginBottom: 16,
                  border: '1px solid var(--bp-border, #e5e7eb)',
                  borderRadius: 10,
                  background: 'var(--bp-surface, #fff)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    background: 'var(--bp-surface-soft, #fafafa)',
                    borderBottom: overlayDocExpanded ? '1px solid var(--bp-border, #e5e7eb)' : 'none',
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    请先阅读原件正文（{project.setting.pdfOverlayTemplate.fileName || '文档原件'}）
                  </span>
                  <button
                    type="button"
                    onClick={() => setOverlayDocExpanded((v) => !v)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--bp-primary, #1677ff)',
                      cursor: 'pointer',
                      fontSize: 12,
                      padding: 0,
                      flexShrink: 0,
                    }}
                  >
                    {overlayDocExpanded ? '收起原件' : '展开原件'}
                  </button>
                </div>
                {overlayDocExpanded && (
                  <div
                    style={{
                      padding: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 10,
                      background: '#f5f6f8',
                    }}
                  >
                    {Array.from(
                      { length: Math.max(1, project.setting.pdfOverlayTemplate.pageCount || 1) },
                      (_, idx) => (
                        <img
                          key={idx}
                          src={`/api/public/project/${encodeURIComponent(project.id)}/pdf-overlay/page/${idx}`}
                          alt={`原件第 ${idx + 1} 页`}
                          loading="lazy"
                          style={{
                            width: '100%',
                            maxWidth: 720,
                            height: 'auto',
                            display: 'block',
                            background: '#fff',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
                            borderRadius: 4,
                          }}
                        />
                      ),
                    )}
                  </div>
                )}
              </div>
            )}

          <AnswerCanvasArea
            project={project}
            onePage={onePage}
            currentIndex={currentIndex}
            total={total}
            currentQuestion={currentQuestion}
            currentSchema={currentSchema}
            missingVisibleQuestions={missingVisibleQuestions}
            loadingVisibleQuestions={loadingVisibleQuestions}
            failedVisibleQuestions={failedVisibleQuestions}
            loadedCount={loadedCount}
            questionLoading={questionLoading}
            setQuestionErrors={setQuestionErrors}
            loadQuestion={loadQuestion}
            exerciseMode={exerciseMode}
            schemaForCanvas={schemaForCanvas}
            visibleFlowSchemas={visibleFlowSchemas}
            visibleQuestions={visibleQuestions}
            passMode={passMode}
            passLockedQuestion={passLockedQuestion}
            values={values}
            displays={displays}
            practiceTouched={practiceTouched}
            markPracticeTouched={markPracticeTouched}
            handlePassBlur={handlePassBlur}
            handleAutoNextBlur={handleAutoNextBlur}
            handleChange={handleChange}
            dataNumberOffset={dataNumberOffset}
            favoriteApi={favoriteApi}
            markApi={markApi}
          />
          {onePage && (
            <AnswerOnePageBar
              isMobile={isMobile}
              passMode={passMode}
              currentIndex={currentIndex}
              total={total}
              currentQuestion={currentQuestion ? { id: currentQuestion.id, schema: currentQuestion.schema } : undefined}
              marks={marks}
              toggleMark={toggleMark}
              favoriteEnabled={favoriteApi.enabled}
              favorites={favorites}
              toggleFavorite={toggleFavorite}
              jumpTo={jumpTo}
              submitting={submitting}
              confirmSubmit={confirmSubmit}
              finishPassQuestion={finishPassQuestion}
              advanceFrom={advanceFrom}
            />
          )}

          {!onePage && (
            <div style={{ paddingTop: 24, paddingBottom: 8, textAlign: 'center', color: 'var(--bp-hint)', fontSize: 11 }}>
              {t('answer.reachedBottomHint', '到底了 · 检查无误后再提交')}
            </div>
          )}
          <div className={onePage ? 'sk-onepage-pad' : undefined} style={{ paddingBottom: onePage ? undefined : 84 }}>
            <BrandFooter variant="answer" />
          </div>
        </div>
      </div>

      <AnswerSheetAndFooterBar
        showSheet={showSheet}
        setSheetOpen={setSheetOpen}
        sheetOpen={sheetOpen}
        isMobile={isMobile}
        Sheet={Sheet}
        answeredCount={Object.values(answered).filter(Boolean).length}
        total={total}
        markedCount={markedCount}
        onePage={onePage}
        examLocked={examLocked}
        showSubmit={showSubmit}
        submitting={submitting}
        unansweredRequiredCount={unansweredRequired.length}
        confirmSubmit={confirmSubmit}
      />
    </div>
  );
}
