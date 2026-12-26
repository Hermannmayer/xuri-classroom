// 答题页防作弊与副作用 Hook：切屏监控、防复制广播、结果页自动跳转倒计时与全屏控制。
import { useEffect, useState, type MutableRefObject } from 'react';
import { appMessage as message } from '../../utils/antdFeedback';
import { post } from '../../api';
import { COPY_PROTECT_EVENT } from '../../components/CopyGuard';
import type { PublicProjectView } from '../../schema/project';

export function useAnswerFullscreen() {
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

  return { canFullscreen, isFullscreen, toggleFullscreen };
}

export function useAnswerAntiCheat(opts: {
  id: string;
  answerId?: string;
  project?: PublicProjectView;
  previewMode: boolean;
  copyEnabled: boolean;
  result?: unknown;
  safeRedirectUrl?: string;
  submittedRef: MutableRefObject<boolean>;
  doSubmitRef: MutableRefObject<(mode: 'manual' | 'auto') => Promise<void>>;
  setSwitchCount: (val: number | ((prev: number) => number)) => void;
  setExamLocked: (locked: boolean) => void;
  setRedirectLeft: (val: number | null | ((prev: number | null) => number | null)) => void;
}) {
  const {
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
  } = opts;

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
  }, [result, safeRedirectUrl, setRedirectLeft]);

  useEffect(() => {
    if (previewMode) return;
    const limit = project?.setting?.examSetting?.maxSwitchScreenTimes;
    if (limit === undefined || limit === null) return;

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
}
