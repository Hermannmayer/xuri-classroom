// 统一轮询 AI 异步任务：支持最长轮询上限、连续网络抖动容错退避与卸载自动清理。
import { useEffect, useRef } from 'react';
import { getAiJob, type AiJobView } from '../api/ai';

export interface UseAiJobPollerOptions<T> {
  jobId?: string;
  enabled?: boolean;
  intervalMs?: number;
  maxDurationMs?: number;
  maxConsecutiveErrors?: number;
  onProgress?: (progress: number, view: AiJobView<T>) => void;
  onDone: (result: T, view: AiJobView<T>) => void | Promise<void>;
  onFailed: (message: string, status?: string) => void;
}

/** 轮询 AI 异步任务并在完成/失败/超时时回调 */
export function useAiJobPoller<T>({
  jobId,
  enabled = true,
  intervalMs = 2000,
  maxDurationMs = 15 * 60 * 1000,
  maxConsecutiveErrors = 3,
  onProgress,
  onDone,
  onFailed,
}: UseAiJobPollerOptions<T>) {
  const onProgressRef = useRef(onProgress);
  const onDoneRef = useRef(onDone);
  const onFailedRef = useRef(onFailed);
  onProgressRef.current = onProgress;
  onDoneRef.current = onDone;
  onFailedRef.current = onFailed;

  useEffect(() => {
    if (!enabled || !jobId) return;

    let alive = true;
    let timer = 0;
    let busy = false;
    let consecutiveErrors = 0;
    const startedAt = Date.now();

    const clear = () => {
      if (timer) {
        window.clearTimeout(timer);
        timer = 0;
      }
    };

    const schedule = (delay: number) => {
      if (!alive) return;
      clear();
      timer = window.setTimeout(() => {
        void tick();
      }, delay);
    };

    const tick = async () => {
      if (!alive || busy) return;
      if (Date.now() - startedAt > maxDurationMs) {
        onFailedRef.current('任务等待超时，请稍后刷新查看或重试');
        return;
      }
      busy = true;
      try {
        const view = await getAiJob<T>(jobId);
        if (!alive) return;
        consecutiveErrors = 0;
        const pct = Math.max(0, Math.min(100, Math.round(view.progress ?? 0)));
        onProgressRef.current?.(pct, view);

        if (view.status === 'done') {
          await onDoneRef.current((view.result ?? {}) as T, view);
          return;
        }
        if (view.status === 'failed' || view.status === 'canceled') {
          onFailedRef.current(
            view.error || (view.status === 'canceled' ? '任务已取消' : '任务处理失败，请稍后重试'),
            view.status,
          );
          return;
        }
        schedule(intervalMs);
      } catch (e) {
        if (!alive) return;
        consecutiveErrors += 1;
        if (consecutiveErrors >= maxConsecutiveErrors) {
          onFailedRef.current((e as Error).message || '轮询任务状态失败，请稍后重试');
          return;
        }
        const backoff = intervalMs * Math.pow(2, consecutiveErrors);
        schedule(backoff);
      } finally {
        busy = false;
      }
    };

    void tick();
    return () => {
      alive = false;
      clear();
    };
  }, [jobId, enabled, intervalMs, maxDurationMs, maxConsecutiveErrors]);
}
