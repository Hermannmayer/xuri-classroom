// 答题页提交编排 Hook：整卷拼装、幂等提交、交卷前置校验与二次确认。
import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { appMessage as message } from '../../utils/antdFeedback';
import { ApiError, post } from '../../api';
import type { PublicAnswerView, PublicProjectView } from '../../schema/project';
import type { SurveySchema } from '../../schema/types';
import type { FlatQuestion } from '../../schema/flatten';
import { isEmptyAnswer } from '../../schema/empty';
import type { EvalContext } from '../../schema/rules/engine';
import { validateQuestionAnswer } from '../../renderer/questions/answers';
import type { AnswerValue } from '../../renderer/types';
import { removeDraft, writeAnswerId, writeMarks } from '../../utils/answerStorage';
import { useI18n } from '../../i18n/I18nProvider';
import { answerPlainText, ERROR_ANSWER_CHANGE_DISABLED } from './answerHelpers';
import { evalRuleExprText } from './answerFlowHelpers';

export function useAnswerSubmit(opts: {
  id: string;
  answerId?: string;
  setAnswerId: (val?: string) => void;
  classToken?: string;
  sessionToken?: string;
  freshAttempt: boolean;
  previewMode: boolean;
  loggedIn: boolean | null;
  project?: PublicProjectView;
  flatQuestions: FlatQuestion[];
  visibleQuestions: FlatQuestion[];
  values: Record<string, AnswerValue>;
  nameQuestion?: FlatQuestion;
  answererName: string;
  examLocked: boolean;
  passMode: boolean;
  passModePerSeconds?: number;
  currentQuestion?: FlatQuestion;
  startedAt?: number;
  serverOffsetMs: number;
  minSubmitMinutes?: number;
  unansweredRequired: FlatQuestion[];
  ruleTitles: Record<string, string>;
  displaysForEngine: Record<string, string>;
  setSubmitting: (val: boolean) => void;
  setResultSurvey: Dispatch<SetStateAction<SurveySchema | undefined>>;
  setResult: Dispatch<SetStateAction<PublicAnswerView | undefined>>;
  setMarks: Dispatch<SetStateAction<Record<string, boolean>>>;
  goToQuestion: (qId: string) => void;
  modal: { confirm: (config: Record<string, unknown>) => { destroy: () => void } };
  questionCacheRef: MutableRefObject<Record<string, SurveySchema>>;
  confirmModalRef: MutableRefObject<{ destroy: () => void } | null>;
  idempotencyKeyRef: MutableRefObject<string | null>;
  tempSaveTimerRef: MutableRefObject<number | null>;
  passTimesRef: MutableRefObject<Record<string, number>>;
  passTimeoutsRef: MutableRefObject<string[]>;
  passDeadlineRef: MutableRefObject<number>;
  submittedRef: MutableRefObject<boolean>;
  submittingRef: MutableRefObject<boolean>;
  submittedOnceRef: MutableRefObject<boolean>;
}) {
  const { t } = useI18n();
  const {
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
  } = opts;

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
  }, [answerId, flatQuestions, id, project, sessionToken, classToken, questionCacheRef]);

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
        answererName:
          (nameQuestion ? answerPlainText(values[nameQuestion.id]).trim() : answererName.trim()) || undefined,
        answer: filteredAnswer,
        survey: submissionSurvey,
        freshAttempt: freshAttempt && !answerId,
        forceSubmit: examLocked ? true : undefined,
        metaInfo: {
          ...(passMode ? { passModeTimes: passTimesRef.current, passModeTimeouts: passTimeoutsRef.current } : {}),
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
          content: t(
            'answer.modifyNotAllowed',
            '提交失败：这份问卷未开启「允许修改答案」，已有答卷无法再次保存。请联系问卷发布者。',
          ),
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

  const minWaitLeft = () => {
    if (!minSubmitMinutes || !startedAt) return 0;
    return Math.max(0, startedAt + minSubmitMinutes * 60_000 - (Date.now() + serverOffsetMs));
  };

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
        const vRes = evalRuleExprText(q.schema.attribute.validateRule, validateCtx);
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

  return { doSubmitRef, confirmSubmit };
}
