import { ApiError, get, http, humanizeApiError, isUnauthorizedCode, post, triggerUnauthorized } from './request';

export interface FileItem {
  id: string;
  originalName: string;
  /** 上传命中相同内容时后端复用已有文件并置 true */
  duplicate?: boolean;
  fileSize?: number;
  storageType?: number;
  mimeType?: string;
  origin?: string;
  folderId?: string;
  storagePlatform?: string;
  createAt?: string;
  deletedAt?: string;
  refCount?: number;
  createBy?: string;
  answerId?: string;
  answererName?: string;
  answerCreateAt?: string;
  sessionName?: string;
}

export interface FileFolderItem {
  /** 目录子树里第一张图片的 id，网格里当封面 */
  coverFileId?: string;
  id: string;
  parentId: string;
  name: string;
  path: string;
  depth: number;
  sortCode: number;
  ownerType?: string;
  ownerId?: string;
  /** 业务归档类型：repo/project/answer/class/course；个人与系统目录为空 */
  bizType?: string;
  /** 业务对象 id */
  bizId?: string;
  /** 业务对象归档时间；非空表示目录只读 */
  archivedAt?: string;
}

export interface FilePage {
  total: number;
  list: FileItem[];
  current?: number;
  pageSize?: number;
}

export type FilePageParams = {
  current?: number;
  pageSize?: number;
  folderId?: string;
  keyword?: string;
  kind?: string;
  type?: number;
  scope?: 'mine' | 'admin';
  trash?: boolean;
  deletedFrom?: string;
  deletedTo?: string;
  directOnly?: boolean;
  excludeManaged?: boolean;
  sortField?: 'name' | 'size' | 'createAt';
  sortOrder?: 'asc' | 'desc';
};

export const listFilePage = (params: FilePageParams) => get<FilePage>('/api/file/page', params);

export const listTrashPage = (params: FilePageParams) =>
  get<FilePage>('/api/file/page', { ...params, trash: true });

export const listFolders = () => get<FileFolderItem[]>('/api/file/folder/tree');

export const createFolder = (data: { parentId?: string; name: string }) =>
  post<FileFolderItem>('/api/file/folder/create', data);

export const updateFolder = (data: { id: string; name?: string; sortCode?: number }) =>
  http<FileFolderItem>('PUT', '/api/file/folder/update', data);

const q = (params: Record<string, string | undefined>) => {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') sp.append(k, v);
  });
  const s = sp.toString();
  return s ? '?' + s : '';
};

export const moveFolder = (id: string, newParentId: string) =>
  post<null>('/api/file/folder/move' + q({ id, newParentId: newParentId || undefined }));

/** 删除目录：返回本次删掉的目录数（含子目录）与送进回收站的文件数 */
export const deleteFolder = (id: string) =>
  post<{ files: number; folders: number }>('/api/file/folder/delete' + q({ id }));

export interface FolderTrashItem {
  id: string;
  name?: string;
  parentName?: string;
  path?: string;
  deletedAt?: string;
  fileCount?: number;
}

/** 回收站的目录页：只回已删目录本身，fileCount 是子树里仍存活的文件数 */
export const listFolderTrash = () => get<FolderTrashItem[]>('/api/file/folder/trash');

export const restoreFolder = (id: string) => post<null>('/api/file/folder/restore' + q({ id }));

export const purgeFolder = (id: string) => post<null>('/api/file/folder/purge' + q({ id }));

export const moveFiles = (ids: string[], folderId?: string) => post<null>('/api/file/move', { ids, folderId });

export const deleteFiles = (ids: string[]) => post<number>('/api/file/deleteBatch', { ids });

export const deleteFile = (id: string) => post<null>('/api/file/delete', { id });

export const restoreFile = (id: string) => post<null>('/api/file/restore' + q({ id }));

export const purgeFile = (id: string) => post<null>('/api/file/purge' + q({ id }));

export const listFileShares = (id: string) =>
  get<Array<{ id?: string; token: string; url: string; expireAt?: string; maxDownloads?: number }>>(
    '/api/file/share/list',
    { id },
  );

export const shareFile = (id: string, days?: number, maxDownloads?: number) =>
  post<{ id?: string; token: string; url: string; expireAt?: string; maxDownloads?: number }>('/api/file/share', {
    id,
    days,
    maxDownloads,
  });

export const revokeShare = (shareId: string) => http<null>('DELETE', '/api/file/share/' + shareId);

export const uploadFile = (file: File, extra: { folderId?: string; publicRead?: boolean } = {}) => {
  const form = new FormData();
  form.append('file', file);
  if (extra.folderId) form.append('folderId', extra.folderId);
  if (extra.publicRead) form.append('publicRead', 'true');
  return post<FileItem>('/api/file/create', form);
};

export const uploadFileWithProgress = (
  file: File,
  extra: { folderId?: string; publicRead?: boolean } = {},
  onProgress?: (percent: number) => void,
): Promise<FileItem> =>
  new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', file);
    if (extra.folderId) form.append('folderId', extra.folderId);
    if (extra.publicRead) form.append('publicRead', 'true');
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/file/create');
    xhr.withCredentials = true;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText || '{}') as {
          code?: number;
          data?: FileItem;
          message?: string;
        };
        const code = typeof body.code === 'number' ? body.code : xhr.status;
        if (xhr.status === 401 || isUnauthorizedCode(code)) {
          triggerUnauthorized();
          reject(new ApiError(code, humanizeApiError(code, body.message)));
          return;
        }
        if (xhr.status >= 200 && xhr.status < 300 && (body.code === undefined || body.code === 200)) {
          onProgress?.(100);
          resolve((body.data ?? body) as FileItem);
        } else {
          reject(new Error(body.message || `上传失败（${xhr.status}）`));
        }
      } catch {
        if (xhr.status === 401) {
          triggerUnauthorized();
          reject(new ApiError(401, humanizeApiError(401)));
          return;
        }
        reject(new Error(`上传失败（${xhr.status}）`));
      }
    };
    xhr.onerror = () => reject(new Error('网络异常，上传失败'));
    xhr.send(form);
  });

export const fileUrl = (id: string) => '/api/file?id=' + encodeURIComponent(id);

/** 缩略图地址：id 末尾带 @ 时后端读缩略图，必须配 inline 才会按图片返回（缺缩略图会 404） */
export const thumbUrl = (id: string) =>
  '/api/file?id=' + encodeURIComponent(id) + '@&dispositionType=inline';

/** 内联查看地址：后端会把 pdf/图片/文本/音视频按原 MIME 内联返回 */
export const inlineFileUrl = (id: string) =>
  '/api/file?id=' + encodeURIComponent(id) + '&dispositionType=inline';

export interface PreviewInfo {
  enabled: boolean;
  mode?: 'inline' | 'html' | 'client' | 'download';
  url?: string;
  name?: string;
  mimeType?: string;
  fileSize?: number;
}

export const previewInfo = (id: string) => get<PreviewInfo>('/api/file/preview/' + encodeURIComponent(id));

/** 表格类文件的服务端渲染地址，直接放进 iframe */
export const previewHtmlUrl = (id: string) =>
  '/api/file/preview/' + encodeURIComponent(id) + '/html';

export interface FileRefItem {
  ownerType: string;
  ownerId: string;
  name?: string;
  questionId?: string;
  questionTitle?: string;
  exists: boolean;
  createAt?: string;
}

/** 这个文件被哪些考试/题库/答卷引用 */
export const listFileRefs = (id: string) =>
  get<FileRefItem[]>('/api/file/' + encodeURIComponent(id) + '/refs');

export async function previewInfoQuiet(id: string): Promise<PreviewInfo | undefined> {
  try {
    const res = await fetch('/api/file/preview/' + encodeURIComponent(id), {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return undefined;
    const json = (await res.json()) as { code?: number; data?: PreviewInfo };
    return json?.code === 200 ? json.data : undefined;
  } catch {
    return undefined;
  }
}

export const publicFileUrl = (id: string) => '/api/public/preview/' + encodeURIComponent(id);

export interface QuestionFileUploadExtra {
  ownerType: 'project' | 'repo';
  ownerId: string;
  questionId: string;
}

export const uploadQuestionFile = (file: File, extra: QuestionFileUploadExtra) => {
  const form = new FormData();
  form.append('file', file);
  form.append('publicRead', 'true');
  form.append('ownerType', extra.ownerType);
  form.append('ownerId', extra.ownerId);
  form.append('questionId', extra.questionId);
  return post<FileItem>('/api/file/create', form);
};

/** 从 content-disposition 取真实文件名：filename*=UTF-8'' 优先，其次 filename */
export function dispositionName(header: string | null): string | undefined {
  if (!header) return undefined;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  const plain = /filename="?([^";]+)"?/i.exec(header);
  const raw = encoded?.[1] ?? plain?.[1];
  if (!raw) return undefined;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** 公开可读文件的服务端渲染 HTML 地址：匿名也能直接放进 iframe（xlsx/xls/csv、pptx/ppt、旧版 doc） */
export const publicPreviewHtmlUrl = (id: string) =>
  '/api/public/preview/' + encodeURIComponent(id) + '/html';

/** 拉取文件字节后交给浏览器另存：非 2xx 与 JSON/HTML 错误页都不落盘 */
export async function downloadFileByUrl(url: string, fallbackName: string): Promise<void> {
  const res = await fetch(url, { credentials: 'include' });
  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('application/json')) {
    const json = (await res.json().catch(() => undefined)) as { code?: number; message?: string } | undefined;
    const code = json?.code ?? res.status;
    if (res.status === 401 || isUnauthorizedCode(code)) {
      triggerUnauthorized();
      throw new ApiError(code, humanizeApiError(code, json?.message));
    }
    throw new ApiError(code, humanizeApiError(code, json?.message));
  }
  if (res.status === 401) {
    triggerUnauthorized();
    throw new ApiError(401, humanizeApiError(401));
  }
  if (!res.ok) throw new Error('下载失败（HTTP ' + res.status + '）');
  if (contentType.includes('text/html')) {
    throw new Error('响应不是文件：' + contentType);
  }
  const blob = await res.blob();
  if (!blob.size) throw new Error('下载内容为空');
  const name = dispositionName(res.headers.get('content-disposition')) || fallbackName;
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = name;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

/** 批量打包下载：POST 选中文件，文件名优先取响应头，兜底「文件.zip」 */
export async function downloadFilesZip(ids: string[]): Promise<void> {
  const res = await fetch('/api/file/download/zip', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'application/zip' },
    body: JSON.stringify({ ids }),
  });
  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('application/json')) {
    const json = (await res.json().catch(() => undefined)) as { code?: number; message?: string } | undefined;
    const code = json?.code ?? res.status;
    if (res.status === 401 || isUnauthorizedCode(code)) {
      triggerUnauthorized();
    }
    throw new ApiError(code, humanizeApiError(code, json?.message));
  }
  if (res.status === 401) {
    triggerUnauthorized();
    throw new ApiError(401, humanizeApiError(401));
  }
  if (!res.ok) throw new ApiError(res.status, '下载失败（HTTP ' + res.status + '）');
  const blob = await res.blob();
  if (!blob.size) throw new Error('打包内容为空');
  const name = dispositionName(res.headers.get('content-disposition')) || '文件.zip';
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = name;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export type FilePickerParams = {
  keyword?: string;
  folderId?: string;
  kind?: string;
  publicOnly?: boolean;
  current?: number;
  pageSize?: number;
  directOnly?: boolean;
  excludeManaged?: boolean;
  sortField?: 'name' | 'size' | 'createAt';
  sortOrder?: 'asc' | 'desc';
};

/** 文件库选择器数据源：只返回全局可读（visibility=1）的文件 */
export const listPickerFiles = (params: FilePickerParams) => get<FilePage>('/api/file/picker', params);

export const restoreFiles = (ids: string[]) =>
  post<{ restored: number; failed: number }>('/api/file/restore/batch', { ids });

export const purgeFiles = (ids: string[]) =>
  post<{ deleted: number; failed: number }>('/api/file/purge/batch', { ids });

export interface ChunkInitResponse {
  uploadId: string;
  uploadedChunks: number[];
}

export const initFileChunkUpload = (data: {
  fileName: string;
  fileSize: number;
  totalChunks: number;
  fingerprint?: string;
}) => post<ChunkInitResponse>('/api/file/chunk/init', data);

export const uploadFileChunk = (uploadId: string, chunkIndex: number, chunk: Blob) => {
  const form = new FormData();
  form.append('uploadId', uploadId);
  form.append('chunkIndex', String(chunkIndex));
  form.append('file', chunk, `${chunkIndex}.part`);
  return post<void>('/api/file/chunk/part', form);
};

export const completeFileChunkUpload = (data: {
  uploadId: string;
  fileName: string;
  contentType?: string;
  totalChunks: number;
  folderId?: string;
  ownerType?: string;
  ownerId?: string;
  questionId?: string;
  projectId?: string;
  publicRead?: boolean;
  options?: Record<string, unknown>;
}) => post<FileItem>('/api/file/chunk/complete', data);

export const abortFileChunkUpload = (uploadId: string) =>
  post<void>(`/api/file/chunk/abort?uploadId=${encodeURIComponent(uploadId)}`);

const CHUNK_SIZE_BYTES = 5 * 1024 * 1024;
const CHUNK_CONCURRENCY = 3;
const CHUNK_MAX_RETRIES = 3;
const SMART_CHUNK_THRESHOLD_BYTES = 15 * 1024 * 1024;

export interface UploadProgressInfo {
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  elapsedSec: number;
  etaSec: number;
  phase: 'uploading' | 'merging' | 'done';
}

export interface SmartUploadOptions {
  folderId?: string;
  ownerType?: string;
  ownerId?: string;
  questionId?: string;
  projectId?: string;
  publicRead?: boolean;
  options?: Record<string, unknown>;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
  onProgressDetail?: (info: UploadProgressInfo) => void;
}

function buildProgressInfo(
  loadedBytes: number,
  initialLoadedBytes: number,
  totalBytes: number,
  startedAtMs: number,
  phase: 'uploading' | 'merging' | 'done',
): UploadProgressInfo {
  const safeTotal = Math.max(1, totalBytes);
  const clamped = Math.min(safeTotal, Math.max(0, loadedBytes));
  const elapsedSec = Math.max(0.05, (Date.now() - startedAtMs) / 1000);
  const sessionBytes = Math.max(0, clamped - Math.max(0, initialLoadedBytes));
  const speedBytesPerSec = sessionBytes / elapsedSec;
  const remaining = Math.max(0, safeTotal - clamped);
  const etaSec = phase === 'done' ? 0 : speedBytesPerSec > 0 ? remaining / speedBytesPerSec : 0;
  const percent =
    phase === 'done' ? 100 : phase === 'merging' ? 98 : Math.min(95, Math.round((clamped / safeTotal) * 95));
  return { percent, loadedBytes: clamped, totalBytes, speedBytesPerSec, elapsedSec, etaSec, phase };
}

async function uploadChunkWithRetry(
  uploadId: string,
  chunkIndex: number,
  blob: Blob,
  signal?: AbortSignal,
): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < CHUNK_MAX_RETRIES; attempt += 1) {
    if (signal?.aborted) throw new Error('上传已取消');
    try {
      await uploadFileChunk(uploadId, chunkIndex, blob);
      return;
    } catch (err) {
      lastError = err;
      if (signal?.aborted) throw new Error('上传已取消');
      if (err instanceof ApiError && err.code >= 400 && err.code < 500) {
        throw err;
      }
      if (attempt < CHUNK_MAX_RETRIES - 1) {
        await new Promise((r) => window.setTimeout(r, 400 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`分片 ${chunkIndex} 上传失败`);
}

function uploadDirectWithProgress(
  file: File,
  opts: SmartUploadOptions,
  onBytes: (loaded: number) => void,
): Promise<FileItem> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', file);
    if (opts.folderId) form.append('folderId', opts.folderId);
    if (opts.ownerType) form.append('ownerType', opts.ownerType);
    if (opts.ownerId) form.append('ownerId', opts.ownerId);
    if (opts.questionId) form.append('questionId', opts.questionId);
    if (opts.projectId) form.append('projectId', opts.projectId);
    if (opts.publicRead !== undefined) form.append('publicRead', String(opts.publicRead));
    if (opts.options) {
      Object.entries(opts.options).forEach(([k, v]) => {
        if (v !== undefined && v !== null) {
          form.append(`options[${k}]`, String(v));
        }
      });
    }
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    if (opts.signal) {
      if (opts.signal.aborted) {
        reject(new Error('上传已取消'));
        return;
      }
      opts.signal.addEventListener('abort', onAbort, { once: true });
    }
    const cleanup = () => opts.signal?.removeEventListener('abort', onAbort);
    xhr.open('POST', '/api/file/create');
    xhr.withCredentials = true;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onBytes(event.loaded);
      }
    };
    xhr.onload = () => {
      cleanup();
      try {
        const body = JSON.parse(xhr.responseText || '{}') as {
          code?: number;
          data?: FileItem;
          message?: string;
        };
        const code = typeof body.code === 'number' ? body.code : xhr.status;
        if (xhr.status === 401 || isUnauthorizedCode(code)) {
          triggerUnauthorized();
          reject(new ApiError(code, humanizeApiError(code, body.message)));
          return;
        }
        if (xhr.status >= 200 && xhr.status < 300 && (body.code === undefined || body.code === 200)) {
          resolve((body.data ?? body) as FileItem);
        } else {
          reject(new Error(body.message || `上传失败（${xhr.status}）`));
        }
      } catch {
        reject(new Error(`上传失败（${xhr.status}）`));
      }
    };
    xhr.onerror = () => {
      cleanup();
      reject(new Error('网络错误，上传失败'));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new Error('上传已取消'));
    };
    xhr.send(form);
  });
}

/** 智能上传：视频或大于 15MB 的文件自动走 5MB×3 并发分片断点续传并带重试，小文件带真实进度直传 /api/file/create */
export interface EffectiveFilePolicy {
  scene: string;
  isAdmin: boolean;
  maxFileSizeMb: number;
  globalMaxFileSizeMb: number;
  publicMaxFileSizeMb: number;
  allowedTypes?: string[] | null;
}

export const getEffectiveFilePolicy = (scene?: string) =>
  get<EffectiveFilePolicy>('/api/file/policy/effective', scene ? { scene } : undefined);

export const uploadFileSmart = async (file: File, opts: SmartUploadOptions = {}): Promise<FileItem> => {
  const startedAtMs = Date.now();
  let initialLoadedBytes = 0;
  const report = (loaded: number, phase: 'uploading' | 'merging' | 'done') => {
    const info = buildProgressInfo(loaded, initialLoadedBytes, file.size, startedAtMs, phase);
    opts.onProgress?.(info.percent);
    opts.onProgressDetail?.(info);
  };
  const isVideo =
    (file.type || '').toLowerCase().startsWith('video/') ||
    /\.(mp4|mov|mkv|avi|webm|flv|m4v|wmv)$/i.test(file.name);
  const useChunk = file.size > 0 && (isVideo || file.size > SMART_CHUNK_THRESHOLD_BYTES);
  if (!useChunk) {
    report(0, 'uploading');
    const res = await uploadDirectWithProgress(file, opts, (loaded) => report(loaded, 'uploading'));
    report(file.size, 'done');
    return res;
  }

  if (opts.signal?.aborted) throw new Error('上传已取消');
  const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE_BYTES));
  const fingerprint = `${file.name}_${file.size}_${file.lastModified}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48);
  const init = await initFileChunkUpload({
    fileName: file.name,
    fileSize: file.size,
    totalChunks,
    fingerprint,
  });
  const doneSet = new Set(init.uploadedChunks || []);
  let loadedBytes = 0;
  const pending: number[] = [];
  for (let i = 0; i < totalChunks; i += 1) {
    const chunkSize = Math.min(CHUNK_SIZE_BYTES, Math.max(0, file.size - i * CHUNK_SIZE_BYTES));
    if (doneSet.has(i)) loadedBytes += chunkSize;
    else pending.push(i);
  }
  initialLoadedBytes = loadedBytes;
  report(loadedBytes, 'uploading');

  let cursor = 0;
  let failed = false;
  const workerCount = Math.min(CHUNK_CONCURRENCY, pending.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < pending.length && !failed && !opts.signal?.aborted) {
      const idx = pending[cursor];
      cursor += 1;
      const start = idx * CHUNK_SIZE_BYTES;
      const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
      try {
        await uploadChunkWithRetry(init.uploadId, idx, file.slice(start, end), opts.signal);
      } catch (err) {
        failed = true;
        throw err;
      }
      doneSet.add(idx);
      loadedBytes += end - start;
      report(loadedBytes, 'uploading');
    }
  });
  await Promise.all(workers);
  if (opts.signal?.aborted) {
    void abortFileChunkUpload(init.uploadId).catch(() => undefined);
    throw new Error('上传已取消');
  }

  report(file.size, 'merging');
  const completed = await completeFileChunkUpload({
    uploadId: init.uploadId,
    fileName: file.name,
    contentType: file.type || undefined,
    totalChunks,
    folderId: opts.folderId,
    ownerType: opts.ownerType,
    ownerId: opts.ownerId,
    questionId: opts.questionId,
    projectId: opts.projectId,
    publicRead: opts.publicRead,
    options: opts.options,
  });
  report(file.size, 'done');
  return completed;
};
