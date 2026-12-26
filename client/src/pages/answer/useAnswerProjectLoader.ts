// 答题页项目大纲拉取、计时器恢复、门禁识别与密码校验 Hook。
import { useCallback, useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { appMessage as message } from '../../utils/antdFeedback';
import { post } from '../../api';
import type { PublicProjectView } from '../../schema/project';
import type { SurveySchema } from '../../schema/types';
import type { AnswerValue } from '../../renderer/types';
import { readAnswerId, removeAnswerId, removeDraft, writeAnswerId } from '../../utils/answerStorage';
import { useI18n } from '../../i18n/I18nProvider';
import { formFieldIds } from './answerHelpers';

export function useAnswerProjectLoader(opts: {
  id: string;
  routeAnswerId?: string;
  classToken?: string;
  sessionToken?: string;
  freshAttempt: boolean;
  previewMode: boolean;
  password: string;
  setPassword: (val: string) => void;
  setLoading: (loading: boolean) => void;
  setFatal: (fatal?: string) => void;
  setProject: Dispatch<SetStateAction<PublicProjectView | undefined>>;
  setNeedWechatAuth: (val: boolean) => void;
  setNeedPassword: (val: boolean) => void;
  setNeedLogin: (val: boolean) => void;
  setServerOffsetMs: (val: number) => void;
  setStartedAt: (val: number) => void;
  setExamLocked: (val: boolean) => void;
  setAnswerId: (val?: string) => void;
  setValues: Dispatch<SetStateAction<Record<string, AnswerValue>>>;
  setSwitchCount: (val: number) => void;
  setQuestionCache: Dispatch<SetStateAction<Record<string, SurveySchema>>>;
  setQuestionLoading: Dispatch<SetStateAction<Record<string, boolean>>>;
  setQuestionErrors: Dispatch<SetStateAction<Record<string, boolean>>>;
  setPracticeTouched: Dispatch<SetStateAction<Record<string, boolean>>>;
  setPassLockedQuestion: (val: string | null) => void;
  questionCacheRef: MutableRefObject<Record<string, SurveySchema>>;
  questionPendingRef: MutableRefObject<Map<string, Promise<SurveySchema>>>;
  idempotencyKeyRef: MutableRefObject<string | null>;
  submittedRef: MutableRefObject<boolean>;
  submittedOnceRef: MutableRefObject<boolean>;
  passTimerRef: MutableRefObject<number | undefined>;
  passTimesRef: MutableRefObject<Record<string, number>>;
  passTimeoutsRef: MutableRefObject<string[]>;
  passSettledRef: MutableRefObject<string | null>;
}) {
  const { t } = useI18n();
  const {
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
  } = opts;

  const applyProject = useCallback(
    (data: PublicProjectView) => {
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
    },
    [id, freshAttempt, classToken, setNeedWechatAuth, setNeedPassword, setNeedLogin, setProject, setServerOffsetMs, setStartedAt, setExamLocked, setAnswerId, setValues, setSwitchCount, idempotencyKeyRef],
  );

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
  }, [id, routeAnswerId, applyProject, freshAttempt, classToken, sessionToken, previewMode, submittedRef, submittedOnceRef, setLoading, setFatal, questionCacheRef, questionPendingRef, setQuestionCache, setQuestionLoading, setQuestionErrors, setPracticeTouched, passTimerRef, passTimesRef, passTimeoutsRef, passSettledRef, setPassLockedQuestion, t]);

  useEffect(() => {
    void load();
  }, [load]);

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

  return { submitPassword };
}
