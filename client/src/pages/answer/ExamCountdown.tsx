// 独立承载考试/场次/闯关倒计时，避免 1s/250ms 定时器触发 PublicAnswer 全页重渲染。
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import dayjs from 'dayjs';

interface ExamCountdownProps {
  projectId: string | undefined;
  classToken?: string;
  freshAttempt?: boolean;
  startedAt?: number;
  serverOffsetMs: number;
  maxSubmitMinutes?: number;
  minSubmitMinutes?: number;
  examEndTime?: number;
  sessionEndAt?: string;
  passMode?: boolean;
  passModePerSeconds?: number;
  passQuestionId?: string;
  passDeadlineRef: MutableRefObject<number>;
  submittedRef: MutableRefObject<boolean>;
  onExamTimeout: () => void;
  onSessionTimeout: () => void;
  onPassTimeout: () => void;
}

function formatMmSs(ms: number, ceil = false): string {
  const total = Math.max(0, ceil ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** 考试、场次、最早交卷与闯关单题倒计时展示及超时回调 */
export default function ExamCountdown({
  projectId,
  classToken,
  freshAttempt,
  startedAt,
  serverOffsetMs,
  maxSubmitMinutes,
  minSubmitMinutes,
  examEndTime,
  sessionEndAt,
  passMode,
  passModePerSeconds,
  passQuestionId,
  passDeadlineRef,
  submittedRef,
  onExamTimeout,
  onSessionTimeout,
  onPassTimeout,
}: ExamCountdownProps) {
  const [remainMs, setRemainMs] = useState<number>();
  const [sessionLeftMs, setSessionLeftMs] = useState<number>();
  const [minWaitMs, setMinWaitMs] = useState(0);
  const [passRemainMs, setPassRemainMs] = useState(0);
  const sessionTriggeredRef = useRef(false);
  const examTriggeredRef = useRef(false);
  const jitterTimerRef = useRef<number | null>(null);

  const onExamTimeoutRef = useRef(onExamTimeout);
  const onSessionTimeoutRef = useRef(onSessionTimeout);
  const onPassTimeoutRef = useRef(onPassTimeout);
  onExamTimeoutRef.current = onExamTimeout;
  onSessionTimeoutRef.current = onSessionTimeout;
  onPassTimeoutRef.current = onPassTimeout;

  useEffect(() => {
    sessionTriggeredRef.current = false;
    examTriggeredRef.current = false;
    if (jitterTimerRef.current !== null) {
      window.clearTimeout(jitterTimerRef.current);
      jitterTimerRef.current = null;
    }
    const end = sessionEndAt ? dayjs(sessionEndAt).valueOf() : NaN;
    const hasSessionEnd = Boolean(sessionEndAt && Number.isFinite(end));
    const hasExamEnd = typeof examEndTime === 'number' && Number.isFinite(examEndTime) && examEndTime > 0;
    if (!hasSessionEnd) {
      setSessionLeftMs(undefined);
    }
    if (!maxSubmitMinutes && !minSubmitMinutes && !hasSessionEnd && !hasExamEnd) {
      setRemainMs(undefined);
      setMinWaitMs(0);
      return;
    }

    let deadline = 0;
    if (maxSubmitMinutes) {
      const baseStart = startedAt || Date.now() + serverOffsetMs;
      deadline = baseStart + maxSubmitMinutes * 60_000;
      const timerKey = `sk-exam-timer:${projectId}${classToken ? ':' + classToken : ''}`;
      if (!freshAttempt) {
        try {
          const raw = sessionStorage.getItem(timerKey);
          const parsed = raw ? (JSON.parse(raw) as { startedAt?: number; deadline?: number }) : {};
          if (!startedAt && typeof parsed.deadline === 'number' && parsed.deadline > 0) {
            deadline = parsed.deadline;
          } else {
            sessionStorage.setItem(timerKey, JSON.stringify({ ...parsed, startedAt: baseStart, deadline }));
          }
        } catch {
          // ignore storage errors
        }
      }
    }
    if (hasExamEnd) {
      deadline = deadline > 0 ? Math.min(deadline, examEndTime) : examEndTime;
    }

    const tick = () => {
      const serverNow = Date.now() + serverOffsetMs;
      if (minSubmitMinutes && startedAt) {
        setMinWaitMs(Math.max(0, startedAt + minSubmitMinutes * 60_000 - serverNow));
      } else {
        setMinWaitMs(0);
      }
      if (hasSessionEnd) {
        const sessionLeft = end - serverNow;
        setSessionLeftMs(sessionLeft);
        if (sessionLeft <= 0 && !sessionTriggeredRef.current && !submittedRef.current) {
          sessionTriggeredRef.current = true;
          window.clearInterval(timer);
          jitterTimerRef.current = window.setTimeout(() => {
            jitterTimerRef.current = null;
            if (!submittedRef.current) {
              onSessionTimeoutRef.current();
            }
          }, Math.floor(Math.random() * 2500));
          return;
        }
      }
      if (deadline > 0) {
        const left = deadline - serverNow;
        setRemainMs(left);
        if (left <= 0) {
          window.clearInterval(timer);
          if (!examTriggeredRef.current && !submittedRef.current) {
            examTriggeredRef.current = true;
            jitterTimerRef.current = window.setTimeout(() => {
              jitterTimerRef.current = null;
              if (!submittedRef.current) {
                onExamTimeoutRef.current();
              }
            }, Math.floor(Math.random() * 2500));
          }
        }
      }
    };

    const timer = window.setInterval(tick, 1000);
    tick();
    return () => {
      window.clearInterval(timer);
      if (jitterTimerRef.current !== null) {
        window.clearTimeout(jitterTimerRef.current);
        jitterTimerRef.current = null;
      }
    };
  }, [projectId, classToken, freshAttempt, startedAt, serverOffsetMs, maxSubmitMinutes, minSubmitMinutes, examEndTime, sessionEndAt, submittedRef]);

  useEffect(() => {
    if (!passMode || !passModePerSeconds || !passQuestionId) {
      setPassRemainMs(0);
      return;
    }
    const limitMs = passModePerSeconds * 1000;
    passDeadlineRef.current = Date.now() + limitMs;
    setPassRemainMs(limitMs);
    const timer = window.setInterval(() => {
      const left = passDeadlineRef.current - Date.now();
      setPassRemainMs(Math.max(0, left));
      if (left <= 0) {
        window.clearInterval(timer);
        onPassTimeoutRef.current();
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [passMode, passModePerSeconds, passQuestionId, passDeadlineRef]);

  return (
    <>
      {remainMs !== undefined && (
        <span
          title="剩余答题时间"
          style={{
            fontSize: 13,
            fontVariantNumeric: 'tabular-nums',
            color: remainMs < 60_000 ? 'var(--bp-orange)' : 'var(--bp-text-soft)',
            letterSpacing: '0.05em',
          }}
        >
          {formatMmSs(remainMs)}
        </span>
      )}
      {sessionLeftMs !== undefined && (
        <span
          title="本场次剩余时间"
          style={{
            fontSize: 13,
            fontVariantNumeric: 'tabular-nums',
            color: sessionLeftMs < 60_000 ? 'var(--bp-orange)' : 'var(--bp-text-soft)',
            letterSpacing: '0.05em',
          }}
        >
          场次 {sessionLeftMs <= 0 ? '已结束' : formatMmSs(sessionLeftMs)}
        </span>
      )}
      {minWaitMs > 0 && (
        <span
          title={`需答满 ${minSubmitMinutes} 分钟才能交卷`}
          style={{
            fontSize: 11,
            color: 'var(--bp-text-soft)',
            fontVariantNumeric: 'tabular-nums',
            letterSpacing: '0.03em',
          }}
        >
          最早交卷 {formatMmSs(minWaitMs, true)}
        </span>
      )}
      {passMode && passModePerSeconds ? (
        <span
          title="本题剩余作答时间（到点自动锁题并进入下一题）"
          style={{
            fontSize: 13,
            fontVariantNumeric: 'tabular-nums',
            color: passRemainMs <= 10_000 ? 'var(--bp-orange)' : 'var(--bp-text-soft)',
            letterSpacing: '0.05em',
          }}
        >
          本题 {formatMmSs(passRemainMs, true)}
        </span>
      ) : null}
    </>
  );
}
