// 答题页闯关模式、自动跳题与作答写入编排 Hook。
import { useCallback, useEffect, useRef, type Dispatch, type FocusEvent, type MutableRefObject, type SetStateAction } from 'react';
import { appMessage as message } from '../../utils/antdFeedback';
import type { FlatQuestion } from '../../schema/flatten';
import type { AnswerValue } from '../../renderer/types';
import { isEmptyAnswer } from '../../schema/empty';
import { practiceVerdict } from '../../components/PracticeFeedback';

export function useAnswerPassMode(opts: {
  passMode: boolean;
  passModePerSeconds?: number;
  autoNext: boolean;
  examLocked: boolean;
  onePage: boolean;
  exerciseMode: boolean;
  currentIndex: number;
  total: number;
  currentQuestion?: FlatQuestion;
  visibleQuestions: FlatQuestion[];
  values: Record<string, AnswerValue>;
  valuesRef: MutableRefObject<Record<string, AnswerValue>>;
  setValues: Dispatch<SetStateAction<Record<string, AnswerValue>>>;
  setJumpEndId: (id?: string) => void;
  setPage: (page: number) => void;
  setSheetOpen: (open: boolean) => void;
  setPassLockedQuestion: (id: string | null) => void;
  jumpStep: (qId: string) => { end: boolean; targetId?: string };
  advanceFrom: (qId: string) => void;
  doSubmitRef: MutableRefObject<(mode: 'manual' | 'auto') => Promise<void>>;
  autoNextRef: MutableRefObject<number | undefined>;
  contentRef: MutableRefObject<HTMLDivElement | null>;
  passDeadlineRef: MutableRefObject<number>;
  passTimesRef: MutableRefObject<Record<string, number>>;
  passTimeoutsRef: MutableRefObject<string[]>;
  passSettledRef: MutableRefObject<string | null>;
  passTimerRef: MutableRefObject<number | undefined>;
}) {
  const {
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
  } = opts;

  const jumpTo = (index: number) => {
    window.clearTimeout(autoNextRef.current);
    if (passMode && index !== currentIndex) return;
    setJumpEndId(undefined);
    setPage(index);
    setSheetOpen(false);
    contentRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goToPage = (qId: string) => {
    const index = visibleQuestions.findIndex((q) => q.id === qId);
    if (index < 0) return;
    setPage(index);
    setSheetOpen(false);
    contentRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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
  }, [passMode, passModePerSeconds, currentQuestion?.id, passSettledRef, passTimerRef]);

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

  const handleChangeImpl = (qId: string, v: AnswerValue) => {
    setJumpEndId(undefined);
    setValues((prev) => ({ ...prev, [qId]: v }));
    if (!passMode) {
      if (autoNext && !isEmptyAnswer(v, true)) {
        const question = visibleQuestions.find((item) => item.id === qId);
        if (question && (!onePage || qId === currentQuestion?.id)) {
          const isSingle = question.type === 'Radio' || question.type === 'Judge' || question.type === 'Select';
          if (exerciseMode) {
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

  const handlePassBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!passMode || !currentQuestion) return;
    const target = event.target as HTMLElement | null;
    const qid = target?.closest('[data-qid]')?.getAttribute('data-qid');
    if (qid !== currentQuestion.id || currentIndex < total - 1) return;
    if (isEmptyAnswer(values[currentQuestion.id], true)) return;
    finishPassQuestion(false);
  };

  return { jumpTo, finishPassQuestion, handleAutoNextBlur, handleChange, handlePassBlur };
}
