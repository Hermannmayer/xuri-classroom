// 全局跨路由持久化上传队列上下文：统一托管文件上传、失败重试、离开防误关与跨仓外部任务进度桥。
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { appMessage as message } from '../utils/antdFeedback';
import {
  getEffectiveFilePolicy,
  uploadFileSmart,
  type EffectiveFilePolicy,
  type FileItem,
  type SmartUploadOptions,
} from '../api/file';

export type UploadTaskSource = 'file-manager' | 'file-picker' | 'vod' | 'other';

export type UploadTaskStatus =
  | 'queued'
  | 'uploading'
  | 'merging'
  | 'processing'
  | 'done'
  | 'failed'
  | 'canceled';

export interface UploadQueueTask {
  id: string;
  fileName: string;
  fileSize: number;
  relPath?: string;
  folderId?: string;
  source: UploadTaskSource;
  sourceLabel?: string;
  returnUrl?: string;
  status: UploadTaskStatus;
  percent: number;
  speedBytesPerSec?: number;
  etaSec?: number;
  error?: string;
  file?: File;
  fileItem?: FileItem;
  uploadOptions?: Omit<SmartUploadOptions, 'onProgress' | 'onProgressDetail' | 'signal'>;
  external?: boolean;
  meta?: Record<string, string | number | boolean | undefined>;
  createdAt: number;
}

export interface EnqueueUploadInput {
  file: File;
  folderId?: string;
  relPath?: string;
  source?: UploadTaskSource;
  sourceLabel?: string;
  returnUrl?: string;
  scene?: string;
  uploadOptions?: Omit<SmartUploadOptions, 'onProgress' | 'onProgressDetail' | 'signal'>;
  onSuccess?: (item: FileItem) => void;
}

export interface ExternalTaskPatch {
  id: string;
  replaceId?: string;
  fileName: string;
  fileSize?: number;
  source?: UploadTaskSource;
  sourceLabel?: string;
  returnUrl?: string;
  status: UploadTaskStatus;
  percent?: number;
  speedBytesPerSec?: number;
  etaSec?: number;
  error?: string;
  meta?: Record<string, string | number | boolean | undefined>;
}

interface UploadQueueContextValue {
  tasks: UploadQueueTask[];
  drawerOpen: boolean;
  dockMinimized: boolean;
  paused: boolean;
  activeCount: number;
  processingCount: number;
  failedCount: number;
  setDrawerOpen: (open: boolean) => void;
  setDockMinimized: (min: boolean) => void;
  enqueueFiles: (inputs: EnqueueUploadInput[]) => Promise<void>;
  upsertExternalTask: (patch: ExternalTaskPatch) => void;
  pauseQueue: () => void;
  resumeQueue: () => void;
  cancelTask: (id: string) => void;
  retryTask: (id: string) => void;
  retryAllFailed: () => void;
  clearCompleted: () => void;
  removeTask: (id: string) => void;
}

declare global {
  interface Window {
    __XURI_UPLOAD_QUEUE__?: {
      enqueueFiles: (inputs: EnqueueUploadInput[]) => Promise<void>;
      upsertExternalTask: (patch: ExternalTaskPatch) => void;
      getTasks: () => UploadQueueTask[];
      openDrawer: () => void;
    };
  }
}

const UploadQueueContext = createContext<UploadQueueContextValue | null>(null);

const MAX_CONCURRENCY = 2;
const POLICY_TTL_MS = 60_000;

function isTransferActive(status: UploadTaskStatus): boolean {
  return status === 'queued' || status === 'uploading' || status === 'merging';
}

export function UploadQueueProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<UploadQueueTask[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dockMinimized, setDockMinimized] = useState(false);
  const [paused, setPaused] = useState(false);

  const tasksRef = useRef<UploadQueueTask[]>([]);
  const pausedRef = useRef(false);
  const runningRef = useRef(new Set<string>());
  const abortMapRef = useRef(new Map<string, AbortController>());
  const callbacksRef = useRef(new Map<string, (item: FileItem) => void>());
  const policyCacheRef = useRef(new Map<string, { at: number; data: EffectiveFilePolicy }>());

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const updateTask = useCallback((id: string, patch: Partial<UploadQueueTask>) => {
    setTasks((prev) => {
      const next = prev.map((item) => (item.id === id ? { ...item, ...patch } : item));
      tasksRef.current = next;
      return next;
    });
  }, []);

  const loadPolicy = useCallback(async (scene?: string): Promise<EffectiveFilePolicy | null> => {
    const key = scene || '__default__';
    const cached = policyCacheRef.current.get(key);
    if (cached && Date.now() - cached.at < POLICY_TTL_MS) {
      return cached.data;
    }
    try {
      const data = await getEffectiveFilePolicy(scene);
      if (data && typeof data.maxFileSizeMb === 'number') {
        policyCacheRef.current.set(key, { at: Date.now(), data });
        return data;
      }
    } catch {
      return null;
    }
    return null;
  }, []);

  const pumpQueueRef = useRef<() => void>(() => {});

  const startSingleTask = useCallback(
    async (task: UploadQueueTask) => {
      if (!task.file) return;
      const controller = new AbortController();
      abortMapRef.current.set(task.id, controller);
      runningRef.current.add(task.id);
      updateTask(task.id, { status: 'uploading', error: undefined, percent: 0 });
      try {
        const uploaded = await uploadFileSmart(task.file, {
          ...task.uploadOptions,
          folderId: task.folderId ?? task.uploadOptions?.folderId,
          signal: controller.signal,
          onProgress: (pct) => {
            updateTask(task.id, { percent: pct });
          },
          onProgressDetail: (info) => {
            updateTask(task.id, {
              percent: info.percent,
              speedBytesPerSec: info.speedBytesPerSec,
              etaSec: info.etaSec,
              status: info.phase === 'merging' ? 'merging' : 'uploading',
            });
          },
        });
        updateTask(task.id, {
          status: 'done',
          percent: 100,
          speedBytesPerSec: undefined,
          etaSec: undefined,
          fileItem: uploaded,
          file: undefined,
        });
        if ((uploaded as { duplicate?: boolean } | undefined)?.duplicate) {
          message.success(`已复用相同内容：${task.fileName}`);
        }
        callbacksRef.current.get(task.id)?.(uploaded);
        callbacksRef.current.delete(task.id);
        window.dispatchEvent(
          new CustomEvent('xuri:upload-completed', {
            detail: { folderId: task.folderId, file: uploaded, source: task.source },
          }),
        );
      } catch (err) {
        if (controller.signal.aborted) {
          updateTask(task.id, { status: 'canceled', speedBytesPerSec: undefined, etaSec: undefined });
        } else {
          const msg = (err as Error)?.message || '上传失败';
          updateTask(task.id, { status: 'failed', error: msg, speedBytesPerSec: undefined, etaSec: undefined });
        }
      } finally {
        abortMapRef.current.delete(task.id);
        runningRef.current.delete(task.id);
        pumpQueueRef.current();
      }
    },
    [updateTask],
  );

  const pumpQueue = useCallback(() => {
    if (pausedRef.current) return;
    while (runningRef.current.size < MAX_CONCURRENCY) {
      const next = tasksRef.current.find(
        (item) => !item.external && item.status === 'queued' && !runningRef.current.has(item.id),
      );
      if (!next) break;
      void startSingleTask(next);
    }
  }, [startSingleTask]);

  useEffect(() => {
    pumpQueueRef.current = pumpQueue;
  }, [pumpQueue]);

  const enqueueFiles = useCallback(
    async (inputs: EnqueueUploadInput[]) => {
      if (!inputs.length) return;
      setDockMinimized(false);
      const scene = inputs[0]?.scene;
      const policy = await loadPolicy(scene);
      const maxMb = policy?.maxFileSizeMb ?? 0;
      const maxBytes = maxMb > 0 ? maxMb * 1024 * 1024 : 0;

      const created: UploadQueueTask[] = [];
      let rejectedCount = 0;
      for (const input of inputs) {
        const id = `upl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const overLimit = maxBytes > 0 && input.file.size > maxBytes;
        if (overLimit) {
          rejectedCount += 1;
        }
        const task: UploadQueueTask = {
          id,
          fileName: input.file.name,
          fileSize: input.file.size,
          relPath: input.relPath,
          folderId: input.folderId,
          source: input.source ?? 'file-manager',
          sourceLabel: input.sourceLabel ?? (input.source === 'file-picker' ? '文件选择器' : '文件管理'),
          returnUrl: input.returnUrl ?? window.location.pathname + window.location.search,
          status: overLimit ? 'failed' : 'queued',
          percent: 0,
          error: overLimit
            ? `文件超过单文件大小上限（当前上限 ${maxMb} MB），可在「系统设置 → 存储与上传限制」中调整`
            : undefined,
          file: overLimit ? undefined : input.file,
          uploadOptions: input.uploadOptions,
          createdAt: Date.now(),
        };
        if (input.onSuccess && !overLimit) {
          callbacksRef.current.set(id, input.onSuccess);
        }
        created.push(task);
      }

      if (rejectedCount > 0) {
        message.error(
          `${rejectedCount} 个文件超过当前上限（${maxMb} MB），请前往「系统设置 → 存储与上传限制」调整后重试`,
        );
      }

      setTasks((prev) => {
        const next = [...created, ...prev];
        tasksRef.current = next;
        return next;
      });
      pumpQueue();
    },
    [loadPolicy, pumpQueue],
  );

  const upsertExternalTask = useCallback((patch: ExternalTaskPatch) => {
    setTasks((prev) => {
      let idx = prev.findIndex((item) => item.id === patch.id);
      if (idx < 0 && patch.replaceId) {
        idx = prev.findIndex((item) => item.id === patch.replaceId);
      }
      const next = [...prev];
      const { replaceId: _ignoredReplace, meta, ...rest } = patch;
      if (idx >= 0) {
        const cur = next[idx];
        next[idx] = {
          ...cur,
          ...rest,
          id: patch.id,
          meta: meta ? { ...(cur.meta || {}), ...meta } : cur.meta,
          external: true,
        };
      } else {
        next.unshift({
          ...rest,
          fileSize: patch.fileSize ?? 0,
          source: patch.source ?? 'vod',
          sourceLabel: patch.sourceLabel ?? '视频课程',
          percent: patch.percent ?? 0,
          meta,
          external: true,
          createdAt: Date.now(),
        });
      }
      tasksRef.current = next;
      return next;
    });
  }, []);

  const pauseQueue = useCallback(() => {
    pausedRef.current = true;
    setPaused(true);
  }, []);

  const resumeQueue = useCallback(() => {
    pausedRef.current = false;
    setPaused(false);
    pumpQueue();
  }, [pumpQueue]);

  const cancelTask = useCallback(
    (id: string) => {
      const controller = abortMapRef.current.get(id);
      if (controller) {
        controller.abort();
      } else {
        updateTask(id, { status: 'canceled', speedBytesPerSec: undefined, etaSec: undefined });
      }
      callbacksRef.current.delete(id);
    },
    [updateTask],
  );

  const retryTask = useCallback(
    (id: string) => {
      const target = tasksRef.current.find((item) => item.id === id);
      if (!target || target.external || !target.file) return;
      updateTask(id, { status: 'queued', error: undefined, percent: 0 });
      pumpQueue();
    },
    [updateTask, pumpQueue],
  );

  const retryAllFailed = useCallback(() => {
    let changed = false;
    setTasks((prev) => {
      const next = prev.map((item) => {
        if (!item.external && item.file && (item.status === 'failed' || item.status === 'canceled')) {
          changed = true;
          return { ...item, status: 'queued' as const, error: undefined, percent: 0 };
        }
        return item;
      });
      tasksRef.current = next;
      return next;
    });
    if (changed) {
      pausedRef.current = false;
      setPaused(false);
      window.setTimeout(() => pumpQueue(), 0);
    }
  }, [pumpQueue]);

  const clearCompleted = useCallback(() => {
    setTasks((prev) => {
      const next = prev.filter((item) => item.status !== 'done' && item.status !== 'canceled');
      tasksRef.current = next;
      return next;
    });
  }, []);

  const removeTask = useCallback(
    (id: string) => {
      const controller = abortMapRef.current.get(id);
      if (controller) controller.abort();
      callbacksRef.current.delete(id);
      setTasks((prev) => {
        const next = prev.filter((item) => item.id !== id);
        tasksRef.current = next;
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    window.__XURI_UPLOAD_QUEUE__ = {
      enqueueFiles,
      upsertExternalTask,
      getTasks: () => tasksRef.current,
      openDrawer: () => setDrawerOpen(true),
    };
    return () => {
      delete window.__XURI_UPLOAD_QUEUE__;
    };
  }, [enqueueFiles, upsertExternalTask]);

  useEffect(() => {
    const hasUploading = tasks.some((item) => isTransferActive(item.status));
    if (!hasUploading) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [tasks]);

  const activeCount = useMemo(() => tasks.filter((item) => isTransferActive(item.status)).length, [tasks]);
  const processingCount = useMemo(() => tasks.filter((item) => item.status === 'processing').length, [tasks]);
  const failedCount = useMemo(() => tasks.filter((item) => item.status === 'failed').length, [tasks]);

  const value = useMemo<UploadQueueContextValue>(
    () => ({
      tasks,
      drawerOpen,
      dockMinimized,
      paused,
      activeCount,
      processingCount,
      failedCount,
      setDrawerOpen,
      setDockMinimized,
      enqueueFiles,
      upsertExternalTask,
      pauseQueue,
      resumeQueue,
      cancelTask,
      retryTask,
      retryAllFailed,
      clearCompleted,
      removeTask,
    }),
    [
      tasks,
      drawerOpen,
      dockMinimized,
      paused,
      activeCount,
      processingCount,
      failedCount,
      enqueueFiles,
      upsertExternalTask,
      pauseQueue,
      resumeQueue,
      cancelTask,
      retryTask,
      retryAllFailed,
      clearCompleted,
      removeTask,
    ],
  );

  return <UploadQueueContext.Provider value={value}>{children}</UploadQueueContext.Provider>;
}

export function useUploadQueue(): UploadQueueContextValue {
  const ctx = useContext(UploadQueueContext);
  if (!ctx) {
    throw new Error('useUploadQueue 必须在 UploadQueueProvider 内调用');
  }
  return ctx;
}
