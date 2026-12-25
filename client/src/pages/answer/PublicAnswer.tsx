import { appMessage as message } from '../../utils/antdFeedback';
import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent } from 'react';
import { Alert, App, Button, Drawer, Input, Spin } from 'antd';
import { ArrowLeftOutlined, FileTextOutlined, FlagFilled, FlagOutlined, FullscreenExitOutlined, FullscreenOutlined, MenuOutlined, MoonOutlined, StarFilled, StarOutlined, SunOutlined } from '@ant-design/icons';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import DOMPurify from 'dompurify';
import ExamCountdown from './ExamCountdown';
import { ApiError, get, post } from '../../api';
import { startSurveyWechatOAuth } from '../../api/oauth';
import type { PublicSessionFields } from '../../api/project';
import ZoomControl from '../../components/ZoomControl';
import AnswerSheetView from '../../components/AnswerSheetView';
import { groupAnswerSheetItems, readSheetViewMode, writeSheetViewMode, type SheetViewMode } from '../../utils/answerSheet';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useDeepLinkBackGuard } from '../../navigation/mobileNav';
import { useThemeMode } from '../../theme/ThemeProvider';
import { useI18n } from '../../i18n/I18nProvider';
import BrandFooter from '../../components/BrandFooter';
import { applyZoom, readZoom } from '../../utils/uiZoom';
import { COPY_PROTECT_EVENT } from '../../components/CopyGuard';
import type { AnswerValue } from '../../renderer/types';
import SchemaRenderer from '../../renderer/SchemaRenderer';
import {
  QuestionFavoriteContext,
  QuestionMarkContext,
  type QuestionFavoriteApi,
  type QuestionMarkApi,
} from '../../renderer/questions/shared';
import { isEmptyAnswer } from '../../schema/empty';
import { flattenSchema, type FlatQuestion } from '../../schema/flatten';
import { evaluateHierarchyVisible, type VisibilityNode } from '../../schema/rules/visibility';
import { evaluate, evaluateRule, type EvalContext } from '../../schema/rules/engine';
import { parseRule } from '../../schema/rules/buildExpression';
import { validateQuestionAnswer } from '../../renderer/questions/answers';
import { evaluateJump, parseJumpRule, type JumpRuleConfig } from '../../schema/rules/jump';
import {
  CALCULATE_TARGET_TYPES,
  calculateValue,
  parseCalculateRule,
  type CalculateRuleConfig,
} from '../../schema/rules/calculate';
import type { PublicAnswerView, PublicProjectView } from '../../schema/project';
import { DATA_TYPES, type SurveySchema } from '../../schema/types';
import {
  installAnswerStorageCleanup,
  readAnswerId,
  readDraft,
  readMarks,
  removeAnswerId,
  removeDraft,
  writeAnswerId,
  writeDraft,
  writeMarks,
} from '../../utils/answerStorage';
import { buildView, QuestionCard } from '../../features/exam/ExamResult';
import AnonymousAnswersDrawer from './AnonymousAnswersDrawer';
import { practiceVerdict } from '../../components/PracticeFeedback';
import '../../styles/answer.css';


import {
  ANSWERER_NAME_KEY,
  answerPlainText,
  calculatedAnswer,
  ERROR_ANSWER_CHANGE_DISABLED,
  fetchLoggedIn,
  fileAnswerable,
  formFieldIds,
  mapWithConcurrency,
  materialSchemaFromOutline,
  PracticeFeedback,
  structureNodeForCanvas,
  structureSchemaFromOutline,
  type AnswerFlowNode,
  type AnswerOutlineItem,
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
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const canFullscreen =
    typeof document !== 'undefined' && typeof document.documentElement.requestFullscreen === 'function';

  const toggleFullscreen = () => {
    if (!canFullscreen) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void document.documentElement.requestFullscreen().catch(() => undefined);
    }
  };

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

  const applyProject = useCallback((data: PublicProjectView) => {
    if (data.wechatAuthorizationRequired) {
      setNeedWechatAuth(true);
      return;
    }
    setNeedWechatAuth(false);
    const fields = formFieldIds(data);
    if (fields.includes('extraPassword')) {
      setNeedPassword(true);
      return;
    }
    if (fields.includes('username')) {
      setNeedLogin(true);
      return;
    }
    setProject(data);
    setNeedPassword(false);
    setNeedLogin(false);

    const timingData = data as PublicProjectView & { serverTime?: number; examStartedAt?: number };
    const nextOffset = typeof timingData.serverTime === 'number' ? timingData.serverTime - Date.now() : 0;
    setServerOffsetMs(nextOffset);

    const timerKey = `sk-exam-timer:${id}${classToken ? ':' + classToken : ''}`;
    let restoredStartedAt: number | null =
      typeof timingData.examStartedAt === 'number' && timingData.examStartedAt > 0
        ? timingData.examStartedAt
        : null;
    if (!restoredStartedAt && !freshAttempt) {
      try {
        const raw = sessionStorage.getItem(timerKey);
        if (raw) {
          const parsed = JSON.parse(raw) as { startedAt?: number };
          if (typeof parsed.startedAt === 'number' && parsed.startedAt > 0) {
            restoredStartedAt = parsed.startedAt;
          }
        }
      } catch {
        // ignore storage errors
      }
    }
    const nextStartedAt = restoredStartedAt ?? Date.now() + nextOffset;
    idempotencyKeyRef.current = null;
    try {
      sessionStorage.setItem(timerKey, JSON.stringify({ startedAt: nextStartedAt }));
    } catch {
      // ignore storage errors
    }
    setStartedAt(nextStartedAt);
    setExamLocked(false);
    if (freshAttempt) {

      setAnswerId(undefined);
      setValues({});
      setSwitchCount(0);
      return;
    }
    if (data.answerId) {
      setAnswerId(data.answerId);
      writeAnswerId(id, data.answerId);
    } else {
      setAnswerId(undefined);
      removeAnswerId(id);
    }
    if (data.answer) setValues(data.answer as Record<string, AnswerValue>);

    const meta = (data as PublicProjectView & { metaInfo?: { switchScreenTimes?: number } }).metaInfo;
    setSwitchCount(meta?.switchScreenTimes ?? 0);
  }, [id, freshAttempt]);

  const load = useCallback(async () => {

    submittedRef.current = false;
    submittedOnceRef.current = false;
    setLoading(true);
    setFatal(undefined);
    questionCacheRef.current = {};
    questionPendingRef.current.clear();
    setQuestionCache({});
    setQuestionLoading({});
    setQuestionErrors({});
    setPracticeTouched({});

    window.clearTimeout(passTimerRef.current);
    passTimesRef.current = {};
    passTimeoutsRef.current = [];
    passSettledRef.current = null;
    setPassLockedQuestion(null);
    try {
      if (freshAttempt) {

        removeAnswerId(id);
        removeDraft(id);
      }

      const savedId = freshAttempt ? undefined : (routeAnswerId ?? readAnswerId(id) ?? undefined);
      applyProject(
        await post<PublicProjectView>('/api/public/projectOutline', {
          id,
          answerId: savedId,
          classToken,
          session: sessionToken,
          preview: previewMode,
        }),
      );
    } catch (e) {
      setFatal((e as Error).message || t('answer.loadFailed', '加载失败'));
    } finally {
      setLoading(false);
    }
  }, [id, routeAnswerId, applyProject, freshAttempt, classToken, sessionToken, previewMode]);


  useEffect(() => {
    if (!project || result) return;
    if (project.answer && Object.keys(project.answer).length > 0) return;

    const draft = readDraft(id);
    const draftValues = draft?.values as Record<string, AnswerValue> | undefined;
    if (draftValues && Object.keys(draftValues).length > 0) {
      setValues(draftValues);
      message.info(t('answer.restoredDraft', '已恢复上次未提交的答案'));
    }
  }, [project, id, result]);


  useEffect(() => {
    if (!project || result) return;
    if (project.setting?.answerSetting?.autoSave === false) return;
    if (Object.keys(values).length === 0) return;
    const timer = window.setTimeout(() => {
      writeDraft(id, values);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [values, project, result, id]);










  useEffect(() => {
    if (!project || result) return;
    if (project.setting?.answerSetting?.autoSave === false) return;
    if (Object.keys(values).length === 0) return;
    const timer = window.setTimeout(async () => {
      tempSaveTimerRef.current = null;
      if (submittingRef.current || submittedRef.current) return;
      try {
        await post('/api/public/tempSaveAnswer', {
          projectId: id,
          classToken,
          tempSave: 0,
          answer: values,
          tempAnswer: values,
          survey: project.survey,
        });
      } catch {
        // 暂存失败不打扰用户，本地草稿仍然在
      }
    }, 8000);
    tempSaveTimerRef.current = timer;
    return () => {
      window.clearTimeout(timer);
      if (tempSaveTimerRef.current === timer) {
        tempSaveTimerRef.current = null;
      }
    };
  }, [values, project, result, id]);

  useEffect(() => {
    void load();
  }, [load]);






  useEffect(() => installAnswerStorageCleanup(), []);





  useEffect(() => {
    let alive = true;
    void fetchLoggedIn().then((ok) => {
      if (alive) setLoggedIn(ok);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (loggedIn !== true) return;
    let alive = true;
    void get<string[]>('/api/repo/book/favorites')
      .then((ids) => {
        if (alive) setFavorites(new Set(ids ?? []));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [loggedIn]);

  const toggleFavorite = useCallback(
    async (schema: SurveySchema) => {
      if (loggedIn !== true) {
        message.warning(t('answer.loginToFavorite', '登录后才能收藏题目'));
        return;
      }
      try {
        const next = await post<boolean>('/api/repo/book/favorite', {
          templateId: schema.id,
          name: schema.title,
          projectId: project?.mode === 'exam' ? id : undefined,
        });
        setFavorites((prev) => {
          const copy = new Set(prev);
          if (next) copy.add(schema.id);
          else copy.delete(schema.id);
          return copy;
        });
        message.success(next ? t('answer.favoritedToast', '已收藏，可在练习册里继续做') : t('answer.unfavoritedToast', '已取消收藏'));
      } catch (e) {
        message.error((e as Error).message || t('answer.favoriteFailed', '收藏失败'));
      }
    },
    [loggedIn, project?.mode, id],
  );

  /** 标记每次变化都写回本地；清空时把 key 一起删掉，别留空对象 */
  const toggleMark = useCallback(
    (qId: string) => {
      const next = { ...marks };
      if (next[qId]) delete next[qId];
      else next[qId] = true;
      setMarks(next);
      writeMarks(id, next);
    },
    [marks, id],
  );


  const marksProjectRef = useRef(id);
  useEffect(() => {
    if (marksProjectRef.current === id) return;
    marksProjectRef.current = id;
    setMarks(readMarks(id));
  }, [id]);

  const submitPassword = async () => {
    setLoading(true);
    try {
      applyProject(
        await post<PublicProjectView>('/api/public/validateProjectOutline', {
          id,
          classToken,
          answer: { extraPassword: { extraPassword: password } },
        }),
      );
      setPassword('');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  };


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





  useEffect(() => {
    if (!project || copyEnabled) return;
    let systemValue: boolean | undefined;
    window.dispatchEvent(new CustomEvent(COPY_PROTECT_EVENT, { detail: { copyProtected: true } }));
    void fetch('/api/system', { credentials: 'include' })
      .then((res) => res.json())
      .then((body: { data?: { setting?: { copyProtected?: boolean } } }) => {
        systemValue = body?.data?.setting?.copyProtected !== false;
      })
      .catch(() => {

        systemValue = true;
      });
    return () => {
      window.dispatchEvent(
        new CustomEvent(COPY_PROTECT_EVENT, { detail: { copyProtected: systemValue ?? true } }),
      );
    };
  }, [project, copyEnabled]);


  useEffect(() => {
    if (!result || !safeRedirectUrl) {
      setRedirectLeft(null);
      return;
    }
    setRedirectLeft(3);
    const timer = window.setInterval(() => {
      setRedirectLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(timer);
          window.location.href = safeRedirectUrl;
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [result, safeRedirectUrl]);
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
  const flowNodes = useMemo<AnswerFlowNode[]>(() => {
    if (project?.survey?.children?.length) {
      const nodes: AnswerFlowNode[] = [];
      let number = 0;
      let index = 0;
      const walk = (node: SurveySchema, parentSetId?: string) => {
        for (const child of node.children ?? []) {
          if (DATA_TYPES.has(child.type)) {
            number += 1;
            nodes.push({
              kind: 'question',
              parentId: parentSetId,
              question: { id: child.id, title: child.title, type: child.type, schema: child, index, number },
            });
            index += 1;
          } else if (child.type === 'File') {
            if (fileAnswerable(child.attribute?.answerMode)) {
              nodes.push({
                kind: 'question',
                parentId: parentSetId,
                question: { id: child.id, title: child.title, type: child.type, schema: child, index },
              });
              index += 1;
            } else {
              nodes.push({ kind: 'material', parentId: parentSetId, schema: child });
            }
          } else if (child.type === 'Remark' || child.type === 'SplitLine' || child.type === 'QuestionSet') {
            nodes.push({ kind: 'structure', parentId: parentSetId, schema: structureNodeForCanvas(child) });
          }
          const nextParent = child.type === 'QuestionSet' ? child.id : parentSetId;
          if (child.children?.length) walk(child, nextParent);
        }
      };
      walk(project.survey);
      return nodes;
    }
    return (project?.outline ?? []).map<AnswerFlowNode>((item: AnswerOutlineItem, index) => {
      if (item.type === 'Remark' || item.type === 'SplitLine' || item.type === 'QuestionSet') {
        return { kind: 'structure', parentId: item.parentId, schema: structureSchemaFromOutline(item) };
      }
      if (item.type === 'File') {
        const cached = questionCache[item.id];
        if (!cached && !fileAnswerable(item.answerMode)) {
          return { kind: 'material', parentId: item.parentId, schema: materialSchemaFromOutline(item) };
        }
        const base = cached ?? materialSchemaFromOutline(item);
        const schema: SurveySchema = cached
          ? cached
          : {
              ...base,
              attribute: {
                ...base.attribute,
                required: item.required,
                ...(item.visibleRule ? { visibleRule: item.visibleRule } : {}),
              },
            };
        if (fileAnswerable(schema.attribute?.answerMode)) {
          return {
            kind: 'question',
            parentId: item.parentId,
            question: { id: item.id, title: schema.title || '文件资料', type: item.type, schema, index },
          };
        }
        return { kind: 'material', parentId: item.parentId, schema };
      }
      const schema: SurveySchema =
        questionCache[item.id] ?? {
          id: item.id,
          title: `第 ${item.number} 题`,
          type: item.type,
          attribute: {
            required: item.required,
            ...(item.visibleRule ? { visibleRule: item.visibleRule } : {}),
          },
          children: [],
        };
      return {
        kind: 'question',
        parentId: item.parentId,
        question: {
          id: item.id,
          title: schema.title || `第 ${item.number} 题`,
          type: item.type,
          schema,
          index,
          number: item.number,
        },
      };
    });
  }, [project, questionCache]);

  const flatQuestions = useMemo(
    () =>
      flowNodes
        .filter((node): node is { kind: 'question'; question: FlatQuestion } => node.kind === 'question')
        .map((node) => node.question),
    [flowNodes],
  );

  /** 每题的跳转规则；旧 JSON / 损坏值解析失败时按未配置处理 */
  const jumpRules = useMemo(() => {
    const rules = new Map<string, JumpRuleConfig>();
    for (const question of flatQuestions) {
      const rule = parseJumpRule(question.schema.attribute?.jumpRule);
      if (rule) rules.set(question.id, rule);
    }
    return rules;
  }, [flatQuestions]);

  /** 每题的计算规则；来源含本题或与他人互相引用时跳过，避免来回写值 */
  const calculateRules = useMemo(() => {
    const byId = new Map<string, CalculateRuleConfig>();
    for (const question of flatQuestions) {
      const rule = parseCalculateRule(question.schema.attribute?.calculate);
      if (rule && rule.questionIds.length) byId.set(question.id, rule);
    }
    const dependsOn = (sourceId: string, targetId: string, seen: Set<string>): boolean => {
      if (sourceId === targetId) return true;
      if (seen.has(sourceId)) return false;
      seen.add(sourceId);
      const source = byId.get(sourceId);
      return source ? source.questionIds.some((id) => dependsOn(id, targetId, seen)) : false;
    };
    const list: { id: string; schema: SurveySchema; rule: CalculateRuleConfig }[] = [];
    for (const question of flatQuestions) {
      const rule = byId.get(question.id);
      if (!rule || !CALCULATE_TARGET_TYPES.has(question.type)) continue;
      const questionIds = rule.questionIds.filter((sourceId) => {
        const keep = !dependsOn(sourceId, question.id, new Set());
        if (!keep) console.warn('计算规则的来源题目存在自引用或循环引用，已跳过：' + sourceId);
        return keep;
      });
      if (!questionIds.length) continue;
      list.push({ id: question.id, schema: question.schema, rule: { ...rule, questionIds } });
    }
    return list;
  }, [flatQuestions]);

  const loadQuestion = useCallback(
    async (questionId: string): Promise<SurveySchema | undefined> => {
      if (!project) return undefined;
      const cached = questionCacheRef.current[questionId];
      if (cached) return cached;
      const pending = questionPendingRef.current.get(questionId);
      if (pending) return pending;
      setQuestionLoading((prev) => ({ ...prev, [questionId]: true }));
      const request = post<SurveySchema>('/api/public/question', {
        id,
        answerId,
        questionId,
        classToken,
        preview: previewMode,
      });
      questionPendingRef.current.set(questionId, request);
      try {
        const schema = await request;
        questionCacheRef.current = { ...questionCacheRef.current, [questionId]: schema };
        setQuestionCache(questionCacheRef.current);
        setQuestionErrors((prev) => ({ ...prev, [questionId]: false }));
        return schema;
      } catch (error) {
        setQuestionErrors((prev) => ({ ...prev, [questionId]: true }));
        message.error((error as Error).message || t('answer.questionsLoadFailed', '题目加载失败，请重试'));
        return undefined;
      } finally {
        questionPendingRef.current.delete(questionId);
        setQuestionLoading((prev) => ({ ...prev, [questionId]: false }));
      }
    },
    [id, answerId, project, message, previewMode],
  );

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

  const evalRuleExpr = useCallback((raw: string | undefined, ctx: EvalContext): { configured: boolean; passed: boolean } => {
    if (!raw || !raw.trim()) return { configured: false, passed: false };
    const parsed = parseRule(raw);
    if (parsed) {
      const res = evaluateRule(parsed, ctx);
      return { configured: true, passed: res.success && res.result };
    }
    const res = evaluate(raw, ctx);
    return { configured: true, passed: res.success && res.result };
  }, []);

  const jumpFlowState = useMemo(() => {
    const skipped = new Set<string>();
    let autoEndId: string | undefined;
    const ctx: EvalContext = { values, titles: ruleTitles, displays: displaysForEngine };
    const indexById = new Map(flatQuestions.map((q, idx) => [q.id, idx]));

    for (let i = 0; i < flatQuestions.length; i += 1) {
      const q = flatQuestions[i];
      if (displays[q.id] === false || skipped.has(q.id)) continue;

      const finishEval = evalRuleExpr(q.schema.attribute?.finishRule, ctx);
      if (finishEval.configured && finishEval.passed) {
        autoEndId = q.id;
        break;
      }

      const rule = jumpRules.get(q.id);
      if (!rule || isEmptyAnswer(values[q.id], true)) continue;
      const jump = evaluateJump(rule, ctx);
      if (!jump) continue;
      if (jump.end) {
        autoEndId = q.id;
        break;
      }
      const targetIdx = indexById.get(jump.targetQuestionId ?? '') ?? -1;
      if (targetIdx > i) {
        for (let k = i + 1; k < targetIdx; k += 1) {
          skipped.add(flatQuestions[k].id);
        }
      }
    }

    return { skipped, autoEndId };
  }, [flatQuestions, displays, jumpRules, values, ruleTitles, displaysForEngine, evalRuleExpr]);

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

  useEffect(() => {
    if (!project || result || !visibleQuestions.length) return;
    const targets = (onePage
      ? [visibleQuestions[currentIndex]?.id, visibleQuestions[currentIndex + 1]?.id].filter(
          (questionId): questionId is string => Boolean(questionId),
        )
      : visibleQuestions.map((question) => question.id))
      .filter((questionId) => !questionCacheRef.current[questionId] && !questionErrors[questionId]);
    if (!targets.length) return;
    if (targets.length === 1) {
      void loadQuestion(targets[0]);
      return;
    }
    let alive = true;
    const chunks: string[][] = [];
    for (let i = 0; i < targets.length; i += 25) {
      chunks.push(targets.slice(i, i + 25));
    }
    void mapWithConcurrency(chunks, 2, async (batchIds) => {
      try {
        const schemas = await post<SurveySchema[]>('/api/public/questions/batch', {
          id,
          answerId,
          questionIds: batchIds,
          classToken,
          preview: previewMode,
        });
        if (!alive || !Array.isArray(schemas)) return;
        const nextCache = { ...questionCacheRef.current };
        schemas.forEach((schema) => {
          if (schema?.id) {
            nextCache[schema.id] = schema;
          }
        });
        questionCacheRef.current = nextCache;
        setQuestionCache(nextCache);
      } catch {
        await mapWithConcurrency(batchIds, 3, async (qid) => {
          await loadQuestion(qid);
        });
      }
    });
    return () => {
      alive = false;
    };
  }, [project, result, onePage, currentIndex, visibleQuestions, questionErrors, loadQuestion, id, answerId, classToken, previewMode]);

  useEffect(() => {
    if (!project || result) return;
    const ids = (project.outline ?? [])
      .filter(
        (item) =>
          item.type === 'File' &&
          !Array.isArray((item as AnswerOutlineItem).fileIds) &&
          !questionCacheRef.current[item.id],
      )
      .map((item) => item.id);
    if (!ids.length) return;
    let alive = true;
    void post<SurveySchema[]>('/api/public/questions/batch', {
      id,
      answerId,
      questionIds: ids.slice(0, 50),
      classToken,
      preview: previewMode,
    })
      .then((schemas) => {
        if (!alive || !Array.isArray(schemas)) return;
        const nextCache = { ...questionCacheRef.current };
        schemas.forEach((schema) => {
          if (schema?.id) nextCache[schema.id] = schema;
        });
        questionCacheRef.current = nextCache;
        setQuestionCache(nextCache);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, answerId, classToken, previewMode, project, result, questionCache]);

  /** 标记数量只按当前可见题算：被规则隐藏的题不显示在答题卡上，也不该计数 */
  const markedCount = useMemo(
    () => visibleQuestions.filter((q) => marks[q.id]).length,
    [visibleQuestions, marks],
  );
  /** 注入给 QuestionFrame 的标记能力：一页一题时由底部操作条负责，不给卡片加按钮 */
  const markApi = useMemo<QuestionMarkApi>(
    () => ({
      isMarked: (qId: string) => Boolean(marks[qId]),
      toggle: toggleMark,
    }),
    [marks, toggleMark],
  );
  const favoriteApi = useMemo<QuestionFavoriteApi>(
    () => ({
      enabled: loggedIn === true && project?.setting?.examSetting?.favoriteEnabled !== false,
      showInline: !onePage,
      isFavorite: (qId: string) => favorites.has(qId),
      toggleFavorite: (schema) => void toggleFavorite(schema),
    }),
    [loggedIn, project?.setting?.examSetting?.favoriteEnabled, onePage, favorites, toggleFavorite],
  );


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

  /** 交卷用的整卷 schema */
  const resolveSubmissionSurvey = useCallback(async (): Promise<SurveySchema> => {
    const shell: SurveySchema = project?.survey ?? {
      id: project?.id ?? id,
      title: project?.name ?? '',
      type: 'Survey',
      attribute: {},
    };
    const cached = flatQuestions
      .map((question) => questionCacheRef.current[question.id])
      .filter((schema): schema is SurveySchema => Boolean(schema));
    if (cached.length === flatQuestions.length && cached.length > 0) {
      return { ...shell, children: cached };
    }
    try {
      const full = await post<PublicProjectView>('/api/public/loadProject', {
        id,
        answerId,
        classToken,
        session: sessionToken,
      });
      if (full?.survey?.children?.length) return full.survey;
    } catch {
      // 拿不到整卷就退回缓存，交卷本身不受影响
    }
    return { ...shell, children: cached };
  }, [answerId, flatQuestions, id, project, sessionToken]);

  /** 提交答卷 */
  const doSubmit = async (mode: 'manual' | 'auto') => {
    if (!project || submittingRef.current) return;
    confirmModalRef.current?.destroy();
    confirmModalRef.current = null;
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    if (mode === 'auto' && submittedRef.current) return;


    const nameRequiredNow = Boolean(project.setting?.answerSetting?.answererNameRequired);
    if (mode === 'manual' && nameRequiredNow && loggedIn !== true) {


      const fromQuestion = nameQuestion ? answerPlainText(values[nameQuestion.id]).trim() : '';
      const fromInput = nameQuestion ? '' : answererName.trim();
      if (!fromQuestion && !fromInput) {
        message.warning(nameQuestion ? `请先填写「${nameQuestion.title}」再交卷` : '请先填写答题人姓名，再交卷');
        return;
      }
    }
    if (tempSaveTimerRef.current !== null) {
      window.clearTimeout(tempSaveTimerRef.current);
      tempSaveTimerRef.current = null;
    }
    submittingRef.current = true;
    if (mode === 'auto') submittedRef.current = true;
    setSubmitting(true);
    try {

      const submissionSurvey = await resolveSubmissionSurvey();

      if (passMode && currentQuestion && passModePerSeconds && passTimesRef.current[currentQuestion.id] === undefined) {
        const left = Math.max(0, passDeadlineRef.current - Date.now());
        passTimesRef.current[currentQuestion.id] = Math.max(
          0,
          Math.min(passModePerSeconds, Math.round((passModePerSeconds * 1000 - left) / 1000)),
        );
      }
      const knownQuestionIds = new Set(flatQuestions.map((q) => q.id));
      const visibleQuestionIds = new Set(visibleQuestions.map((q) => q.id));
      const filteredAnswer: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(values)) {
        if (!knownQuestionIds.has(key) || visibleQuestionIds.has(key)) {
          filteredAnswer[key] = val;
        }
      }

      const res = await post<PublicAnswerView>('/api/public/saveAnswer', {
        projectId: id,
        classToken,
        session: sessionToken,
        id: answerId,
        idempotencyKey: idempotencyKeyRef.current,


        answererName: (nameQuestion
          ? answerPlainText(values[nameQuestion.id]).trim()
          : answererName.trim()) || undefined,
        answer: filteredAnswer,
        survey: submissionSurvey,

        freshAttempt: freshAttempt && !answerId,
        forceSubmit: examLocked ? true : undefined,

        metaInfo: {
          ...(passMode
            ? { passModeTimes: passTimesRef.current, passModeTimeouts: passTimeoutsRef.current }
            : {}),
          ...(startedAt ? { answerInfo: { startTime: startedAt } } : {}),
        },
      });
      if (res?.answerId) {
        setAnswerId(res.answerId);
        writeAnswerId(id, res.answerId);
      }
      submittedOnceRef.current = true;
      setResultSurvey(submissionSurvey);
      setResult(res);
      removeDraft(id);
      try {
        sessionStorage.removeItem(`sk-exam-timer:${id}${classToken ? ':' + classToken : ''}`);
      } catch {
        // ignore storage errors
      }

      setMarks({});
      writeMarks(id, {});
      message.success(t('answer.submittedToast', '已提交'));
    } catch (e) {
      submittedRef.current = false;
      if (e instanceof ApiError) {
        idempotencyKeyRef.current = null;
      }
      if (e instanceof ApiError && e.code === ERROR_ANSWER_CHANGE_DISABLED) {

        message.error({
          content: t('answer.modifyNotAllowed', '提交失败：这份问卷未开启「允许修改答案」，已有答卷无法再次保存。请联系问卷发布者。'),
          duration: 5,
        });
      } else {
        message.error((e as Error).message || t('answer.submitFailedRetry', '提交失败，请稍后重试'));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };





  const doSubmitRef = useRef(doSubmit);
  useEffect(() => {
    doSubmitRef.current = doSubmit;
  });


  const publicSession = project as (PublicProjectView & PublicSessionFields) | undefined;
  const sessionName = publicSession?.sessionName;
  const sessionEndAt = publicSession?.sessionEndAt;

  const minSubmitMinutes = project?.setting?.examSetting?.minSubmitMinutes;

  const switchLimit = project?.setting?.examSetting?.maxSwitchScreenTimes;
  const minWaitLeft = () => {
    if (!minSubmitMinutes || !startedAt) return 0;
    return Math.max(0, startedAt + minSubmitMinutes * 60_000 - (Date.now() + serverOffsetMs));
  };





  useEffect(() => {
    if (previewMode) return;
    const limit = project?.setting?.examSetting?.maxSwitchScreenTimes;
    if (limit === undefined || limit === null) return;

    /** 达到上限：明确提示第几次切屏 → 自动交卷 → 锁定，后续 visibilitychange 不再重复触发 */
    const hitLimit = (times: number) => {
      setSwitchCount(times);
      setExamLocked(true);
      message.error({
        content: `第 ${times} 次切屏，已达「最多允许切屏 ${limit} 次」的限制，已按规则自动交卷。`,
        duration: 6,
      });
      void doSubmitRef.current('auto');
    };

    const onVisibility = () => {
      if (!document.hidden || submittedRef.current) return;
      void (async () => {
        let times = 0;
        try {
          const counted = await post<number>('/api/public/exam/switch-screen', { projectId: id, answerId });
          times = typeof counted === 'number' && counted > 0 ? counted : 0;
        } catch {
          times = 0;
        }
        if (!times) {

          setSwitchCount((prev) => {
            const next = prev + 1;
            if (next >= limit) hitLimit(next);
            else message.warning(`已切屏 ${next}/${limit} 次，达到将自动交卷`);
            return next;
          });
          return;
        }
        if (times >= limit) {
          hitLimit(times);
          return;
        }
        setSwitchCount(times);
        message.warning(`已切屏 ${times}/${limit} 次，达到将自动交卷`);
      })();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.setting?.examSetting?.maxSwitchScreenTimes, id, answerId, previewMode]);

  /** 跳到指定题：一页一题切页，滚动模式滚到题目 */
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

  /** 按跳转规则推进：命中结束答题则截断后续题，命中题目则由 goToQuestion 切页或滚动过去；没有下一道题时不动 */
  const advanceFrom = (qId: string) => {
    const step = jumpStep(qId);
    if (step.end) {
      setJumpEndId(qId);
      return;
    }
    if (step.targetId) goToQuestion(step.targetId);
  };

  /** 提交：必填没填直接拦下并跳过去；填全了才出二次确认 */
  const confirmSubmit = () => {
    if (previewMode) {
      message.info(t('answer.previewCannotSubmit', '预览模式不能交卷；要实际作答请用正式链接打开。'));
      return;
    }

    if (examLocked) {
      message.error(t('answer.autoSubmittedLocked', '本次作答已按规则自动交卷，不能再修改或重新提交'));
      return;
    }

    const waitMs = minWaitLeft();
    if (waitMs > 0 && minSubmitMinutes) {
      const totalSec = Math.ceil(waitMs / 1000);
      const mm = Math.floor(totalSec / 60);
      const ss = totalSec % 60;
      message.warning({
        content: `需答满 ${minSubmitMinutes} 分钟才能交卷，还剩 ${mm} 分 ${String(ss).padStart(2, '0')} 秒`,
        duration: 4,
      });
      return;
    }



    if (submittedOnceRef.current && !project?.setting?.submittedSetting?.enableUpdate) {
      message.error(t('answer.alreadySubmittedLocked', '你已提交过这份问卷，且发布方未开启「允许修改答案」'));
      return;
    }
    if (unansweredRequired.length) {
      const first = unansweredRequired[0];
      const no = visibleQuestions.findIndex((q) => q.id === first.id) + 1;
      message.error({
        content: `还有 ${unansweredRequired.length} 道必填题没填，已跳到第 ${no} 题「${first.title || first.type}」`,
        duration: 3,
      });
      goToQuestion(first.id);
      return;
    }
    const validateCtx: EvalContext = { values, titles: ruleTitles, displays: displaysForEngine };
    for (let i = 0; i < visibleQuestions.length; i += 1) {
      const q = visibleQuestions[i];
      const formatErr = validateQuestionAnswer(q.schema, values[q.id]);
      if (formatErr) {
        message.error({
          content: `第 ${i + 1} 题「${q.title || q.type}」${formatErr}`,
          duration: 3,
        });
        goToQuestion(q.id);
        return;
      }
      if (q.schema.attribute?.validateRule && !isEmptyAnswer(values[q.id], true)) {
        const vRes = evalRuleExpr(q.schema.attribute.validateRule, validateCtx);
        if (vRes.configured && !vRes.passed) {
          message.error({
            content: `第 ${i + 1} 题「${q.title || q.type}」未通过校验规则`,
            duration: 3,
          });
          goToQuestion(q.id);
          return;
        }
      }
    }
    confirmModalRef.current?.destroy();
    confirmModalRef.current = modal.confirm({
      title: t('answer.confirmSubmitTitle', '确认提交这份答卷？'),
      content: t('answer.confirmSubmitContent', '提交后不可再修改（除非问卷允许修改答案）。'),
      okText: t('answer.confirmSubmitOk', '确认提交'),
      cancelText: '再检查一下',

      onOk: () => doSubmit('manual'),
    });
  };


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

  const jumpTo = (index: number) => {
    window.clearTimeout(autoNextRef.current);
    if (passMode && index !== currentIndex) return;
    setJumpEndId(undefined);
    setPage(index);
    setSheetOpen(false);
    contentRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** 闯关模式切到指定题：翻页后回到页首 */
  const goToPage = (qId: string) => {
    const index = visibleQuestions.findIndex((q) => q.id === qId);
    if (index < 0) return;
    setPage(index);
    setSheetOpen(false);
    contentRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** 闯关模式推进：跳转规则优先，没有下一题就自动交卷 */
  const passAdvance = (questionId: string) => {
    const step = jumpStep(questionId);
    if (step.end) {
      setJumpEndId(questionId);
      return;
    }
    if (step.targetId) {
      goToPage(step.targetId);
      return;
    }
    void doSubmitRef.current('auto');
  };

  /** 闯关模式：结算当前题（答完 / 超时）→ 记录用时 → 前进；已经是最后一题则自动交卷 */
  const finishPassQuestion = (timedOut: boolean) => {
    if (!passMode || !currentQuestion) return;
    const questionId = currentQuestion.id;
    if (passSettledRef.current === questionId) return;
    passSettledRef.current = questionId;
    const limit = passModePerSeconds ?? 0;
    const left = Math.max(0, passDeadlineRef.current - Date.now());

    const answeredNow = !isEmptyAnswer(valuesRef.current[questionId], true);
    const isTimeout = timedOut && !answeredNow;

    const spent =
      isTimeout || !limit
        ? limit
        : Math.max(0, Math.min(limit - 1, Math.floor((limit * 1000 - left) / 1000)));
    if (limit > 0) passTimesRef.current[questionId] = spent;
    if (isTimeout) {
      passTimeoutsRef.current = [...passTimeoutsRef.current, questionId];
      message.warning(
        currentIndex >= total - 1 ? '本题作答时间到，已自动交卷' : '本题作答时间到，已锁定并跳到下一题',
      );
      if (exerciseMode) {
        setPassLockedQuestion(questionId);
        window.clearTimeout(passTimerRef.current);
        passTimerRef.current = window.setTimeout(() => {
          setPassLockedQuestion(null);
          passAdvance(questionId);
        }, 1600);
        return;
      }
    }
    passAdvance(questionId);
  };


  useEffect(() => {
    passSettledRef.current = null;
    return () => {
      window.clearTimeout(passTimerRef.current);
    };
  }, [passMode, passModePerSeconds, currentQuestion?.id]);

  const advanceAfterAnswer = (qId: string) => {
    if (!autoNext || examLocked) return;
    advanceFrom(qId);
  };

  const scheduleAutoNext = (qId: string, delay: number) => {
    if (!autoNext) return;
    window.clearTimeout(autoNextRef.current);
    autoNextRef.current = window.setTimeout(() => {
      if (isEmptyAnswer(valuesRef.current[qId], true)) return;
      advanceAfterAnswer(qId);
    }, delay);
  };

  const handleAutoNextBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!autoNext) return;
    const related = event.relatedTarget as HTMLElement | null;
    if (related?.closest('button, a, input, textarea, select, [role="button"]')) return;
    const qid = (event.target as HTMLElement).closest('[data-qid]')?.getAttribute('data-qid');
    if (!qid || isEmptyAnswer(valuesRef.current[qid], true)) return;
    advanceAfterAnswer(qid);
  };

  /** 答题写入：改答案后解除「按跳转规则结束」的截断，重新求值 */
  const handleChangeImpl = (qId: string, v: AnswerValue) => {
    setJumpEndId(undefined);
    setValues((prev) => ({ ...prev, [qId]: v }));
    if (!passMode) {
      if (autoNext && !isEmptyAnswer(v, true)) {
        const question = visibleQuestions.find((item) => item.id === qId);
        if (question && (!onePage || qId === currentQuestion?.id)) {
          const isSingle = question.type === 'Radio' || question.type === 'Judge' || question.type === 'Select';
          if (exerciseMode) {
            // 练习模式：答错停留在当前题看解析，不自动跳下一题；答对或无标准答案时自动跳
            if (isSingle && practiceVerdict(question.schema, v) !== false) {
              scheduleAutoNext(qId, 450);
            }
          } else if (isSingle) {
            scheduleAutoNext(qId, 350);
          } else if (question.type === 'Checkbox') {
            scheduleAutoNext(qId, 900);
          }
        }
      }
      return;
    }
    const type = currentQuestion?.type;
    const singleChoice = type === 'Radio' || type === 'Judge' || type === 'Select';
    if (autoNext && qId === currentQuestion?.id && singleChoice && !isEmptyAnswer(v, true)) {
      // 闯关模式：若同时开启练习模式且本题答错，不自动跳下一题（留给用户看解析）
      if (!exerciseMode || practiceVerdict(currentQuestion.schema, v) !== false) {
        window.clearTimeout(passTimerRef.current);
        passTimerRef.current = window.setTimeout(() => finishPassQuestion(false), exerciseMode ? 600 : 350);
      }
    }
  };
  const handleChangeRef = useRef(handleChangeImpl);
  handleChangeRef.current = handleChangeImpl;
  const handleChange = useCallback((qId: string, v: AnswerValue) => {
    handleChangeRef.current(qId, v);
  }, []);

  /** 闯关模式：填空题失焦时，最后一题也自动交卷（非最后一题等用户点「下一题」） */
  const handlePassBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!passMode || !currentQuestion) return;
    const target = event.target as HTMLElement | null;
    const qid = target?.closest('[data-qid]')?.getAttribute('data-qid');
    if (qid !== currentQuestion.id || currentIndex < total - 1) return;
    if (isEmptyAnswer(values[currentQuestion.id], true)) return;
    finishPassQuestion(false);
  };

  const sheetGrouping = useMemo(
    () => groupAnswerSheetItems(visibleQuestions, (q) => q.type, (q) => Boolean(answered[q.id])),
    [visibleQuestions, answered],
  );

  const Sheet = (
    <AnswerSheetView
      items={visibleQuestions}
      grouping={sheetGrouping}
      mode={sheetViewMode}
      onModeChange={handleSheetViewModeChange}
      renderItem={(q, i) => {
        const cls = [
          answered[q.id] ? 'answered' : '',
          i === currentIndex && onePage ? 'current' : '',
          !answered[q.id] && requiredMap[q.id] ? 'missing' : '',
          marks[q.id] ? 'marked' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <button
            key={q.id}
            className={cls}
            onClick={() => jumpTo(i)}
            disabled={passMode && i !== currentIndex}
            title={passMode && i !== currentIndex ? `${q.title}（闯关模式不能跳题）` : q.title}
          >
            {q.type === 'File' ? (
              <>
                <FileTextOutlined aria-hidden="true" />
                <span className="sk-sr-only">资料作答</span>
              </>
            ) : (
              dataNumberOffset(q.id) + 1
            )}
            {marks[q.id] && <span className="sk-sheet-mark" aria-hidden="true" />}
          </button>
        );
      }}
    />
  );

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Spin />
      </div>
    );
  }

  if (fatal) {
    const retry = (keepClassToken: boolean, clearLocalDraft: boolean) => {
      if (clearLocalDraft) {
        removeAnswerId(id);
        removeDraft(id);
      }
      try {
        sessionStorage.removeItem(`sk-exam-timer:${id}${classToken ? ':' + classToken : ''}`);
      } catch {
        // ignore storage errors
      }
      const params = new URLSearchParams();
      if (keepClassToken && classToken) params.set('classToken', classToken);
      if (sessionToken) params.set('s', sessionToken);
      if (clearLocalDraft) params.set('fresh', '1');
      const qs = params.toString();
      navigate('/s/' + id + (qs ? '?' + qs : ''), { replace: true });
    };
    return (
      <div style={{ maxWidth: 480, margin: '80px auto', padding: 16 }}>
        <Alert type="warning" showIcon title="无法打开这份问卷" description={fatal} />
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <Button type="primary" onClick={() => retry(true, false)}>
            刷新重试
          </Button>
          <Button onClick={() => retry(true, true)}>清空草稿重试</Button>
          {classToken && <Button onClick={() => retry(false, false)}>去掉班级参数重试</Button>}
          {loggedIn === true && !previewMode && (
            <Button onClick={() => navigate('/home')}>返回首页</Button>
          )}
        </div>
      </div>
    );
  }

  if (needWechatAuth) {
    const startWechat = async () => {
      setWechatAuthLoading(true);
      try {
        const res = await startSurveyWechatOAuth(id, location.pathname + location.search);
        if (res?.authorizationUrl) {
          window.location.href = res.authorizationUrl;
          return;
        }
        message.error('未能获取微信授权链接');
      } catch (e) {
        message.error((e as Error).message);
      } finally {
        setWechatAuthLoading(false);
      }
    };
    return (
      <div style={{ maxWidth: 480, margin: '80px auto', padding: 16 }}>
        <Alert
          type="info"
          showIcon
          title="需要微信授权后作答"
          description="本问卷需通过微信授权确认身份后作答，请在微信内点击下方按钮继续。"
          action={
            <Button size="small" type="primary" loading={wechatAuthLoading} onClick={() => void startWechat()}>
              微信授权进入
            </Button>
          }
        />
      </div>
    );
  }

  if (needPassword) {
    return (
      <div style={{ maxWidth: 420, margin: '80px auto', padding: 16 }}>
        <div style={{ border: '1px solid var(--bp-line)', background: 'var(--bp-panel)', padding: 24 }}>
          <div className="bp-title" style={{ fontSize: 14, marginBottom: 12 }}>
            需要密码
          </div>
          <Input.Password
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="请输入答题密码"
            onPressEnter={submitPassword}
          />
          <Button type="primary" block style={{ marginTop: 12 }} onClick={submitPassword}>
            进入
          </Button>
          {loggedIn === true && !previewMode && (
            <Button block style={{ marginTop: 8 }} onClick={() => navigate('/home')}>
              返回首页
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (needLogin) {
    return (
      <div style={{ maxWidth: 480, margin: '80px auto', padding: 16 }}>
        <Alert
          type="info"
          showIcon
          title="需要登录后作答"
          description="这份问卷要求登录，请先登录再回到这个链接。"
          action={
            <Button
              size="small"
              type="primary"
              href={`/user/login?redirect=${encodeURIComponent(location.pathname + location.search)}`}
            >
              去登录
            </Button>
          }
        />
      </div>
    );
  }

  if (!project) return null;

  if (result) {
    const html = project.submittedHtml || project.setting?.submittedSetting?.contentHtml;
    const showAnalysis = Boolean(project.setting?.submittedSetting?.answerAnalysis);


    const analysisSurvey = resultSurvey ?? project.survey;
    const analysisViews =
      showAnalysis && analysisSurvey
        ? flattenSchema(analysisSurvey).map((q) => buildView(q, values[q.id]))
        : [];

    return (
      <div style={{ maxWidth: 780, margin: '48px auto', padding: 16 }}>
        <AnonymousAnswersDrawer
          open={answersOpen}
          projectId={id}
          projectName={project.name}
          loggedIn={loggedIn === true}
          onClose={() => setAnswersOpen(false)}
          onPick={openPickedAnswer}
        />
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 40, color: 'var(--bp-orange)' }}>✓</div>
          <div className="bp-title" style={{ fontSize: 18, margin: '12px 0' }}>
            已提交
          </div>
          {html ? (
            <div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html, { FORBID_TAGS: ['form', 'input', 'textarea', 'select', 'button', 'iframe', 'object', 'embed', 'style'], FORBID_ATTR: ['style'] }) }} />
          ) : (
            <div style={{ color: 'var(--bp-text-soft)', fontSize: 13 }}>感谢你的填写。</div>
          )}
          {typeof result.examScore === 'number' && (
            <div style={{ marginTop: 12, fontSize: 15 }}>
              得分：<span style={{ color: 'var(--bp-orange)' }}>{result.examScore}</span>
            </div>
          )}
          {project.setting?.submittedSetting?.enableUpdate && (
            <Button style={{ marginTop: 16, marginRight: 8 }} onClick={modifyAnswer}>
              修改答案
            </Button>
          )}
          <Button style={{ marginTop: 16, marginRight: 8 }} onClick={() => setAnswersOpen(true)}>
            我的答卷
          </Button>

          {wrongPracticeEnabled && (
            <Button
              style={{ marginTop: 16, marginRight: loggedIn === true && !previewMode ? 8 : 0 }}
              onClick={() =>
                navigate(
                  `/repo/book/practice?scope=project&projectId=${encodeURIComponent(id)}&projectName=${encodeURIComponent(project.name ?? '')}`,
                )
              }
            >
              练本场错题
            </Button>
          )}
          {loggedIn === true && !previewMode && (
            <>
              <Button style={{ marginTop: 16, marginRight: 8 }} onClick={() => navigate('/tasks')}>
                我的任务
              </Button>
              <Button type="primary" style={{ marginTop: 16 }} onClick={() => navigate('/home')}>
                返回首页
              </Button>
            </>
          )}

          {safeRedirectUrl && redirectLeft !== null && (
            <div style={{ marginTop: 16, fontSize: 12, color: 'var(--bp-text-soft)' }}>
              <div>
                {redirectLeft > 0 ? `${redirectLeft} 秒后自动前往发布方设置的页面…` : '正在跳转…'}
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 8 }}>
                <Button
                  size="small"
                  type="primary"
                  onClick={() => {
                    window.location.href = safeRedirectUrl;
                  }}
                >
                  立即前往
                </Button>
                <Button size="small" onClick={() => setRedirectLeft(null)}>
                  留在本页
                </Button>
              </div>
            </div>
          )}
        </div>

        {analysisViews.length > 0 && (
          <div style={{ marginTop: 24 }}>
            <div
              className="bp-title"
              style={{ fontSize: 12, marginBottom: 10, letterSpacing: '0.16em' }}
            >
              ANALYSIS / 答案解析
            </div>
            {analysisViews.map((view) => (
              <QuestionCard key={view.q.id} view={view} />
            ))}
          </div>
        )}
      </div>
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

  const nameQuestion = flatQuestions.find(
    (q) => (q.type === 'FillBlank' || q.type === 'Textarea') && /姓名|名字/.test(q.title ?? ''),
  );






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


      <div className="sk-answer-top">
        {canGoBack && (
          <Button
            size="small"
            className="sk-answer-back"
            icon={<ArrowLeftOutlined />}
            onClick={goBack}
            title="返回上一级"
            aria-label="返回上一级"
          >
            <span className="sk-answer-back-label">返回上一级</span>
          </Button>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>
            {project?.setting?.mode === 'exam'
              ? 'EXAM / 在线考试'
              : exerciseMode
                ? 'PRACTICE / 在线练习'
                : 'SURVEY / 问卷填写'}
          </div>
          <div
            className="bp-title"
            style={{ fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            {project.name}
          </div>
          {sessionName && (
            <div
              title="当前场次"
              style={{
                fontSize: 11,
                color: 'var(--bp-orange)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              场次：{sessionName}
            </div>
          )}
        </div>
        <Button
          size="small"
          className="sk-answer-back"
          icon={<FileTextOutlined />}
          onClick={() => setAnswersOpen(true)}
          title="我的答卷"
          aria-label="我的答卷"
        >
          <span className="sk-answer-back-label">我的答卷</span>
        </Button>
        <ExamCountdown
          projectId={id}
          classToken={classToken}
          freshAttempt={freshAttempt}
          startedAt={startedAt}
          serverOffsetMs={serverOffsetMs}
          maxSubmitMinutes={project?.setting?.examSetting?.maxSubmitMinutes}
          minSubmitMinutes={minSubmitMinutes}
          examEndTime={project?.setting?.examSetting?.endTime}
          sessionEndAt={sessionEndAt}
          passMode={passMode}
          passModePerSeconds={passModePerSeconds}
          passQuestionId={currentQuestion?.id}
          passDeadlineRef={passDeadlineRef}
          submittedRef={submittedRef}
          onExamTimeout={() => {
            message.warning('答题时间到，已自动交卷');
            void doSubmitRef.current('auto');
          }}
          onSessionTimeout={() => {
            message.warning('本场次已结束，已自动交卷');
            void doSubmitRef.current('auto');
          }}
          onPassTimeout={() => finishPassQuestion(true)}
        />
        {switchCount > 0 && (
          <span style={{ fontSize: 11, color: 'var(--bp-orange)' }} title="已切屏次数">
            切屏 {switchCount}
            {switchLimit !== undefined && switchLimit !== null ? ` / ${switchLimit}` : ''}
          </span>
        )}
        {project?.setting?.mode === 'exam' && canFullscreen && (
          <Button
            type="text"
            size="small"
            aria-label={isFullscreen ? '退出全屏' : '全屏答题'}
            title={isFullscreen ? '退出全屏' : '全屏答题'}
            icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
            onClick={toggleFullscreen}
          />
        )}
        <ZoomControl value={zoom} onChange={changeZoom} compact={isMobile} hideLabel />
        <Button
          type="text"
          size="small"
          aria-label={mode === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
          title={mode === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
          icon={mode === 'dark' ? <SunOutlined /> : <MoonOutlined />}
          onClick={toggleTheme}
        />
      </div>



      {showAnswererName && (
      <div
        className="sk-answer-name"
        style={{
          maxWidth: 1080,
          margin: '10px auto 0',
          padding: '0 16px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontSize: 12, color: 'var(--bp-text-soft)', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
          答题人
          {nameRequired ? <span style={{ color: 'var(--bp-orange)', marginLeft: 2 }}>*</span> : null}
        </span>
        <Input
          size="small"
          value={answererName}
          maxLength={64}
          style={{ maxWidth: 260 }}
          placeholder={nameRequired ? '请填写姓名（必填）' : '姓名（选填，会显示在成绩单上）'}
          aria-label="答题人姓名"
          onChange={(e) => changeAnswererName(e.target.value)}
        />
        {!nameRequired && (
          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
            留空也可以；登录账号会自动用账号姓名
          </span>
        )}
      </div>
      )}


      {showProgress && (
        <div className="sk-answer-progress">
          <div
            style={{
              width: `${
                onePage
                  ? ((currentIndex + 1) / Math.max(total, 1)) * 100
                  : (Object.values(answered).filter(Boolean).length / Math.max(total, 1)) * 100
              }%`,
            }}
          />
        </div>
      )}


      {passMode && (
        <div style={{ maxWidth: 1080, margin: '12px auto 0', padding: '0 16px' }}>
          <div
            style={{
              border: '1px dashed var(--bp-orange-line)',
              borderRadius: 'var(--xuri-radius-md)',
              padding: '6px 10px',
              fontSize: 12,
              lineHeight: 1.7,
              color: 'var(--bp-text-soft)',
            }}
          >
            闯关模式：每题限时{passModePerSeconds ? ` ${passModePerSeconds} 秒` : ''}
            ，到点自动锁题并进入下一题；超时题交卷时按 0 分计，已答过的题不能回头修改。
          </div>
        </div>
      )}


      {examLocked && (
        <div style={{ maxWidth: 1080, margin: '12px auto 0', padding: '0 16px' }}>
          <Alert
            type="error"
            showIcon
            title="切屏次数已达上限，已自动交卷"
            description="本次作答已按考试规则自动提交，不能再修改答案。如需重考，请联系发布方。"
          />
        </div>
      )}

      {jumpEnded && (
        <div style={{ maxWidth: 1080, margin: '12px auto 0', padding: '0 16px' }}>
          <Alert type="info" showIcon title="已按跳转规则结束，后面的题不再显示，可直接交卷" />
        </div>
      )}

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

          {(onePage ? !currentSchema : missingVisibleQuestions.length > 0) ? (
            <div style={{ minHeight: 220, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', justifyContent: 'center', color: 'var(--bp-text-soft)' }}>
              {(onePage
                ? Boolean(currentQuestion && questionLoading[currentQuestion.id])
                : loadingVisibleQuestions.length > 0) ? (
                <>
                  <Spin />
                  <span>{onePage ? '正在加载题目…' : `正在加载题目 ${loadedCount} / ${total}`}</span>
                </>
              ) : (
                <>
                  <span>题目加载失败，请检查网络后重试。</span>
                  <Button
                    onClick={() => {
                      const retryIds = (onePage && currentQuestion
                        ? [currentQuestion.id]
                        : failedVisibleQuestions.map((question) => question.id));
                      setQuestionErrors((prev) => {
                        const next = { ...prev };
                        retryIds.forEach((questionId) => delete next[questionId]);
                        return next;
                      });
                      void Promise.all(retryIds.map((questionId) => loadQuestion(questionId)));
                    }}
                  >
                    重试
                  </Button>
                </>
              )}
            </div>
          ) : exerciseMode ? (

            <QuestionFavoriteContext.Provider value={favoriteApi}>
            <QuestionMarkContext.Provider value={onePage ? null : markApi}>
              {(onePage ? (schemaForCanvas.children ?? []) : visibleFlowSchemas).map((schema, index) => {
                const isStructure =
                  schema.type === 'Remark' || schema.type === 'SplitLine' || schema.type === 'QuestionSet';
                const isMaterial = schema.type === 'File' || isStructure;
                const questionIndex = isMaterial
                  ? -1
                  : onePage
                    ? currentIndex
                    : visibleQuestions.findIndex((question) => question.id === schema.id);
                const locked = !isMaterial && passLockedQuestion === schema.id;
                return (
                  <div
                    key={schema.id}
                    onBlur={
                      isMaterial
                        ? undefined
                        : (event) => {
                            markPracticeTouched(schema.id);

                            if (passMode) handlePassBlur(event);
                          }
                    }
                    style={locked ? { pointerEvents: 'none', opacity: 0.7 } : undefined}
                  >
                    <SchemaRenderer
                      schema={{
                        ...(project.survey ?? { id: project.id, title: project.name ?? '', type: 'Survey', attribute: {} }),
                        children: [schema],
                      }}
                      values={values}
                      onChange={handleChange}
                      mode="answer"
                      displays={displays}
                      numberOffset={isMaterial ? 0 : questionIndex < 0 ? index : dataNumberOffset(schema.id)}
                    />
                    {!isMaterial && (
                      <PracticeFeedback
                        schema={schema}
                        value={values[schema.id]}
                        touched={Boolean(practiceTouched[schema.id])}
                        timedOut={locked}
                      />
                    )}
                  </div>
                );
              })}
            </QuestionMarkContext.Provider>
            </QuestionFavoriteContext.Provider>
          ) : (
            <QuestionFavoriteContext.Provider value={favoriteApi}>
            <QuestionMarkContext.Provider value={onePage ? null : markApi}>
              <div
                onBlur={(event) => {
                  if (passMode) handlePassBlur(event);
                  handleAutoNextBlur(event);
                }}
              >
                <SchemaRenderer
                  schema={schemaForCanvas}
                  values={values}
                  onChange={handleChange}
                  mode="answer"
                  displays={displays}
                  numberOffset={onePage ? dataNumberOffset(currentQuestion?.id) : 0}
                />
              </div>
            </QuestionMarkContext.Provider>
            </QuestionFavoriteContext.Provider>
          )}
          {onePage && (
            <div className="sk-onepage-bar">
              <Button
                size={isMobile ? 'middle' : 'large'}
                disabled={passMode || currentIndex <= 0}
                onClick={() => jumpTo(currentIndex - 1)}
                title={passMode ? '闯关模式不能回头修改已答过的题' : undefined}
                style={{ flexShrink: 0, paddingInline: isMobile ? 10 : undefined }}
              >
                上一题
              </Button>
              {currentQuestion && (
                <Button
                  size={isMobile ? 'middle' : 'large'}
                  className={marks[currentQuestion.id] ? 'sk-mark-btn marked' : 'sk-mark-btn'}
                  icon={marks[currentQuestion.id] ? <FlagFilled /> : <FlagOutlined />}
                  onClick={() => toggleMark(currentQuestion.id)}
                  title={marks[currentQuestion.id] ? '已标记' : '标记'}
                  style={{ flexShrink: 0, paddingInline: isMobile ? 8 : undefined }}
                >
                  {!isMobile && (marks[currentQuestion.id] ? '已标记' : '标记')}
                </Button>
              )}
              {currentQuestion && favoriteApi.enabled && (
                <Button
                  size={isMobile ? 'middle' : 'large'}
                  className={favorites.has(currentQuestion.id) ? 'sk-mark-btn marked' : 'sk-mark-btn'}
                  icon={favorites.has(currentQuestion.id) ? <StarFilled /> : <StarOutlined />}
                  onClick={() => void toggleFavorite(currentQuestion.schema)}
                  title={favorites.has(currentQuestion.id) ? '已收藏' : '收藏'}
                  style={{ flexShrink: 0, paddingInline: isMobile ? 8 : undefined }}
                >
                  {!isMobile && (favorites.has(currentQuestion.id) ? '已收藏' : '收藏')}
                </Button>
              )}
              <div style={{ flex: '1 1 40px', minWidth: 40, textAlign: 'center', fontSize: 12, color: 'var(--bp-text-soft)', whiteSpace: 'nowrap' }}>
                {currentIndex + 1}/{total}
              </div>
              {currentIndex >= total - 1 ? (
                <Button type="primary" size={isMobile ? 'middle' : 'large'} loading={submitting} onClick={confirmSubmit} style={{ flexShrink: 0, paddingInline: isMobile ? 12 : undefined }}>
                  提交
                </Button>
              ) : (
                <Button
                  type="primary"
                  size={isMobile ? 'middle' : 'large'}
                  onClick={() => {
                    if (passMode) finishPassQuestion(false);
                    else if (currentQuestion) advanceFrom(currentQuestion.id);
                  }}
                  style={{ flexShrink: 0, paddingInline: isMobile ? 12 : undefined }}
                >
                  下一题
                </Button>
              )}
            </div>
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


      {showSheet && (
        <button
          type="button"
          className="sk-sheet-fab"
          onClick={() => setSheetOpen(true)}
          aria-label={t('answer.openSheet', '打开答题卡')}
        >
          <MenuOutlined style={{ fontSize: 15 }} />
          <span className="sk-sheet-fab-label">{t('answer.sheetShort', '题卡')}</span>
          <span className="sk-sheet-fab-count">
            {Object.values(answered).filter(Boolean).length}/{total}
          </span>
          {markedCount > 0 && <span className="sk-sheet-fab-dot" aria-hidden="true" />}
        </button>
      )}

      <Drawer
        title={
          markedCount > 0
            ? t('answer.sheetTitleMarked', { count: markedCount }, `答题卡 · 已标记 ${markedCount} 题`)
            : t('answer.sheetTitle', '答题卡')
        }
        placement="right"
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        size={isMobile ? '82vw' : 320}
      >
        {Sheet}
        <div style={{ marginTop: 14, fontSize: 12, color: 'var(--bp-text-soft)' }}>
          {t(
            'answer.answeredProgress',
            { answered: Object.values(answered).filter(Boolean).length, total },
            `已答 ${Object.values(answered).filter(Boolean).length} / ${total}`,
          )}
        </div>
      </Drawer>


      {!onePage && (
        <div className="sk-answer-bar" style={examLocked ? { pointerEvents: 'none', opacity: 0.55 } : undefined}>
          <div style={{ maxWidth: 720, margin: '0 auto', display: 'flex', gap: 10, alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
              {t(
                'answer.footerProgress',
                { total, answered: Object.values(answered).filter(Boolean).length },
                `共 ${total} 题 · 已答 ${Object.values(answered).filter(Boolean).length}`,
              )}
              {unansweredRequired.length
                ? t(
                    'answer.footerUnansweredRequired',
                    { count: unansweredRequired.length },
                    ` · 必填未答 ${unansweredRequired.length}`,
                  )
                : ''}
            </span>
            <div style={{ flex: 1 }} />
            {examLocked ? (
              <Button size="large" disabled>
                {t('answer.autoSubmitted', '已自动交卷')}
              </Button>
            ) : showSubmit ? (
              <Button type="primary" size="large" loading={submitting} onClick={confirmSubmit}>
                {t('answer.submit', '提交')}
              </Button>
            ) : (
              <Button size="large" disabled>
                {t('answer.continueAnswering', '继续答题…')}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
