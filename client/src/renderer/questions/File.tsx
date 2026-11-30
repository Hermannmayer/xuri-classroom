/** 文件资料题：按类型把老师上传的资料铺开（图片/视频/音频/PDF/文本/Office），并按 attribute.answerMode 提供上传 / 文本 / 选项作答 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { App, Button, Empty, Image, Input, Spin } from 'antd';
import { DownloadOutlined, FileOutlined } from '@ant-design/icons';
import {
  dispositionName,
  downloadFileByUrl,
  fileUrl,
  inlineFileUrl,
  previewHtmlUrl,
  publicFileUrl,
  publicPreviewHtmlUrl,
} from '../../api/file';
import type { SurveySchema } from '../../schema/types';
import type { AnswerValue, QuestionComponentProps } from '../types';
import { answersOf, blankAnswer, blankId, blankText, optionAnswer, optionsOf, selectedIds } from './answers';
import OptionList from './OptionList';
import { QuestionFrame, questionA11yIds, useAnswerState } from './shared';
import { UploadAnswer } from './Upload';

export type FileMaterialKind = 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'office' | 'other';

export interface FileMaterialMeta {
  name?: string;
  kind: FileMaterialKind;
  mimeType?: string;
  fileSize?: number;
  publicReadable?: boolean;
  loginReadable?: boolean;
}

type MaterialView = 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'sheet' | 'docx';

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg', 'ico']);
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogv']);
const AUDIO_EXT = new Set(['mp3', 'wav', 'aac', 'ogg', 'm4a', 'flac']);
const TEXT_EXT = new Set(['txt', 'md', 'json', 'xml', 'log']);
const SERVER_HTML_EXT = new Set(['xlsx', 'xls', 'csv', 'pptx', 'ppt', 'doc']);
const CLIENT_RENDER_EXT = new Set(['docx']);
const OFFICE_EXT = new Set([...SERVER_HTML_EXT, ...CLIENT_RENDER_EXT, 'odt', 'ods']);

const MIME_EXTENSION: Record<string, string> = {
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'application/json': 'json',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
};

const metaCache = new Map<string, FileMaterialMeta>();
const metaResolved = new Set<string>();
const metaPending = new Map<string, Promise<FileMaterialMeta>>();

const FRAME_STYLE = {
  display: 'block',
  width: '100%',
  border: '1px solid var(--bp-line)',
  borderRadius: 8,
  background: '#fff',
} as const;

function extensionOf(name?: string): string {
  const value = name ?? '';
  const dot = value.lastIndexOf('.');
  return dot < 0 || dot === value.length - 1 ? '' : value.slice(dot + 1).toLowerCase();
}

function kindOf(name?: string, mimeType?: string): FileMaterialKind {
  const ext = extensionOf(name);
  if (IMAGE_EXT.has(ext)) return 'image';
  if (VIDEO_EXT.has(ext)) return 'video';
  if (AUDIO_EXT.has(ext)) return 'audio';
  if (ext === 'pdf') return 'pdf';
  if (TEXT_EXT.has(ext)) return 'text';
  if (OFFICE_EXT.has(ext)) return 'office';
  const mime = (mimeType ?? '').split(';')[0].trim().toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('text/') || mime === 'application/json' || mime.endsWith('+xml')) return 'text';
  if (/officedocument|msword|ms-excel|ms-powerpoint|opendocument|spreadsheet/.test(mime)) return 'office';
  return 'other';
}

function sizeText(bytes?: number): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  return (bytes / 1024 / 1024 / 1024).toFixed(1) + ' GB';
}

type FileAnswerMode = 'none' | 'upload' | 'text' | 'choice';

/** 作答方式：未配置或写了别的值一律按「只展示资料」处理 */
function answerModeOf(schema: SurveySchema): FileAnswerMode {
  const mode = schema.attribute?.answerMode;
  return mode === 'upload' || mode === 'text' || mode === 'choice' ? mode : 'none';
}

function downloadNameOf(index: number, meta: FileMaterialMeta): string {
  if (meta.name) return meta.name;
  const mime = (meta.mimeType ?? '').split(';')[0].trim().toLowerCase();
  const extension = MIME_EXTENSION[mime];
  return `资料 ${index + 1}${extension ? '.' + extension : ''}`;
}

/** 内联与下载的地址：公开可读就走匿名接口（学员也能看），否则退回登录态接口 */
function mediaUrlOf(fileId: string, meta: FileMaterialMeta): string {
  return meta.publicReadable ? publicFileUrl(fileId) : inlineFileUrl(fileId);
}

function htmlUrlOf(fileId: string, meta: FileMaterialMeta): string {
  return meta.publicReadable ? publicPreviewHtmlUrl(fileId) : previewHtmlUrl(fileId);
}

function downloadUrlOf(fileId: string, meta: FileMaterialMeta): string {
  return meta.publicReadable ? publicFileUrl(fileId) : fileUrl(fileId);
}

/** 决定这份资料怎么铺开：返回 undefined 表示只能给下载卡片 */
function materialViewOf(meta: FileMaterialMeta, docxFailed: boolean): MaterialView | undefined {
  if (!meta.publicReadable && !meta.loginReadable) return undefined;
  if (
    meta.kind === 'image' ||
    meta.kind === 'video' ||
    meta.kind === 'audio' ||
    meta.kind === 'pdf' ||
    meta.kind === 'text'
  ) {
    return meta.kind;
  }
  if (meta.kind !== 'office') return undefined;
  const ext = extensionOf(meta.name);
  if (SERVER_HTML_EXT.has(ext)) return 'sheet';
  if (CLIENT_RENDER_EXT.has(ext)) return docxFailed ? undefined : 'docx';
  return undefined;
}

async function probeFile(url: string): Promise<FileMaterialMeta | undefined> {
  try {
    const res = await fetch(url, { method: 'HEAD', credentials: 'include' });
    if (!res.ok) return undefined;
    const contentType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (contentType === 'text/html' || contentType === 'application/json') return undefined;
    const name = dispositionName(res.headers.get('content-disposition'));
    const sizeHeader = res.headers.get('content-length') ?? res.headers.get('x-file-size');
    const fileSize = sizeHeader ? Number(sizeHeader) : undefined;
    return {
      name,
      mimeType: contentType || undefined,
      fileSize: fileSize !== undefined && Number.isFinite(fileSize) && fileSize > 0 ? fileSize : undefined,
      kind: kindOf(name, contentType),
    };
  } catch {
    return undefined;
  }
}

/** 记住上传接口返回的文件名，等真正的探测到达后再补齐类型与可读性 */
export function rememberFileMeta(fileId: string, meta: FileMaterialMeta) {
  const previous = metaCache.get(fileId);
  const kind = meta.kind === 'other' && previous?.kind && previous.kind !== 'other' ? previous.kind : meta.kind;
  metaCache.set(fileId, { ...previous, ...meta, kind });
}

/** 取一份资料的元信息：先探公开地址，公开不可读时再探登录态地址；同一 id 只探一次 */
export async function loadFileMeta(fileId: string): Promise<FileMaterialMeta> {
  const cached = metaCache.get(fileId);
  if (cached && metaResolved.has(fileId)) return cached;
  const pending = metaPending.get(fileId);
  if (pending) return pending;
  const task = (async () => {
    const previous = metaCache.get(fileId);
    const publicProbe = await probeFile(publicFileUrl(fileId));
    const loginProbe = publicProbe ? undefined : await probeFile(fileUrl(fileId));
    const probe = publicProbe ?? loginProbe;
    const knownKind = previous?.kind && previous.kind !== 'other' ? previous.kind : kindOf(previous?.name, previous?.mimeType);
    const meta: FileMaterialMeta = {
      name: previous?.name ?? probe?.name,
      mimeType: probe?.mimeType ?? previous?.mimeType,
      fileSize: probe?.fileSize ?? previous?.fileSize,
      kind: probe && probe.kind !== 'other' ? probe.kind : knownKind,
      publicReadable: Boolean(publicProbe),
      loginReadable: Boolean(loginProbe),
    };
    metaCache.set(fileId, meta);
    metaResolved.add(fileId);
    return meta;
  })().finally(() => {
    metaPending.delete(fileId);
  });
  metaPending.set(fileId, task);
  return task;
}

function FileCard(props: {
  index: number;
  name: string;
  size: string;
  hint: string;
  canDownload: boolean;
  downloading: boolean;
  onDownload: () => void;
}) {
  const { index, name, size, hint, canDownload, downloading, onDownload } = props;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '12px 14px',
        border: '1px solid var(--bp-line)',
        borderRadius: 8,
        background: 'var(--bp-panel-strong)',
      }}
    >
      <FileOutlined aria-hidden="true" style={{ fontSize: 22, color: 'var(--bp-text-soft)' }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div title={name} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          <span className="sk-sr-only">第 {index + 1} 个资料：</span>
          {name}
        </div>
        <div style={{ marginTop: 2, fontSize: 12, color: 'var(--bp-text-soft)' }}>
          {[size, hint].filter(Boolean).join(' · ')}
        </div>
      </div>
      {canDownload && (
        <Button size="small" icon={<DownloadOutlined />} loading={downloading} onClick={onDownload}>
          下载
        </Button>
      )}
    </div>
  );
}

function DocxMaterial(props: { src: string; onFail: () => void }) {
  const { src, onFail } = props;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const failRef = useRef(onFail);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    failRef.current = onFail;
  }, [onFail]);

  useEffect(() => {
    let alive = true;
    const container = containerRef.current;
    if (!container) return undefined;
    container.innerHTML = '';
    void (async () => {
      try {
        const response = await fetch(src, { credentials: 'include' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
        if (contentType.includes('application/json') || contentType.includes('text/html')) {
          throw new Error('响应不是文档');
        }
        const buffer = await response.arrayBuffer();
        if (!alive || !containerRef.current) return;
        const { renderAsync } = await import('docx-preview');
        if (!alive || !containerRef.current) return;
        containerRef.current.innerHTML = '';
        await renderAsync(buffer, containerRef.current, undefined, { inWrapper: true });
        if (alive) setLoading(false);
      } catch {
        if (alive) failRef.current();
      }
    })();
    return () => {
      alive = false;
    };
  }, [src]);

  return (
    <div
      style={{
        position: 'relative',
        maxHeight: '70vh',
        overflow: 'auto',
        padding: 8,
        border: '1px solid var(--bp-line)',
        borderRadius: 8,
        background: '#fff',
      }}
    >
      <div ref={containerRef} />
      {loading && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(255, 255, 255, 0.72)',
          }}
        >
          <Spin />
        </div>
      )}
    </div>
  );
}

function MaterialShell(props: {
  fileId: string;
  index: number;
  meta: FileMaterialMeta;
  downloadOnly: boolean;
  docxFailed: boolean;
  downloading: boolean;
  onDownload: () => void;
  onDocxFail: () => void;
}) {
  const { fileId, index, meta, downloadOnly, docxFailed, downloading, onDownload, onDocxFail } = props;
  const name = meta.name || `资料 ${index + 1}`;
  const size = sizeText(meta.fileSize);
  const accessible = Boolean(meta.publicReadable || meta.loginReadable);
  const view = downloadOnly ? undefined : materialViewOf(meta, docxFailed);

  if (!view) {
    const hint = !accessible
      ? '资料暂时无法访问，请稍后刷新页面'
      : downloadOnly
        ? '老师设置了仅提供下载'
        : docxFailed
          ? '文档加载失败，请下载后查看'
          : '该格式暂不支持在线查看，请下载后查看';
    return (
      <FileCard
        index={index}
        name={name}
        size={size}
        hint={hint}
        canDownload={accessible}
        downloading={downloading}
        onDownload={onDownload}
      />
    );
  }

  let body: ReactNode = null;
  if (view === 'image') {
    body = (
      <Image
        src={mediaUrlOf(fileId, meta)}
        alt={name}
        width="100%"
        style={{ display: 'block', border: '1px solid var(--bp-line)', borderRadius: 8, background: '#fff' }}
      />
    );
  } else if (view === 'video') {
    body = (
      <video
        controls
        preload="metadata"
        src={mediaUrlOf(fileId, meta)}
        style={{ ...FRAME_STYLE, maxHeight: '70vh', background: '#000' }}
      />
    );
  } else if (view === 'audio') {
    body = (
      <div style={{ padding: 12, border: '1px solid var(--bp-line)', borderRadius: 8, background: 'var(--bp-panel-strong)' }}>
        <audio controls preload="metadata" src={mediaUrlOf(fileId, meta)} style={{ display: 'block', width: '100%' }} />
      </div>
    );
  } else if (view === 'pdf') {
    body = <iframe title={name} src={mediaUrlOf(fileId, meta)} style={{ ...FRAME_STYLE, height: '70vh' }} />;
  } else if (view === 'text') {
    body = <iframe title={name} src={mediaUrlOf(fileId, meta)} style={{ ...FRAME_STYLE, height: '40vh' }} />;
  } else if (view === 'sheet') {
    body = (
      <iframe title={name} sandbox="allow-same-origin" src={htmlUrlOf(fileId, meta)} style={{ ...FRAME_STYLE, height: '70vh' }} />
    );
  } else {
    body = <DocxMaterial src={downloadUrlOf(fileId, meta)} onFail={onDocxFail} />;
  }

  return (
    <figure style={{ margin: 0 }}>
      <figcaption
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 6,
          fontSize: 12,
          color: 'var(--bp-text-soft)',
          minWidth: 0,
        }}
      >
        <FileOutlined aria-hidden="true" />
        <span
          title={name}
          style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          <span className="sk-sr-only">第 {index + 1} 个资料：</span>
          {name}
        </span>
        {size ? <span style={{ whiteSpace: 'nowrap' }}>{size}</span> : null}
        <Button size="small" type="text" icon={<DownloadOutlined />} loading={downloading} onClick={onDownload}>
          下载
        </Button>
      </figcaption>
      {body}
    </figure>
  );
}

const ANSWER_READONLY_STYLE = {
  maxWidth: 720,
  padding: '10px 12px',
  border: '1px solid var(--bp-line)',
  borderRadius: 8,
  background: 'var(--bp-panel-strong)',
  fontSize: 13,
  lineHeight: 1.7,
  whiteSpace: 'pre-wrap',
} as const;

function FileTextAnswer(props: {
  schema: SurveySchema;
  blank: string;
  answer: AnswerValue;
  onChange: (value: AnswerValue) => void;
  locked: boolean;
  labelId: string;
  descId?: string;
}) {
  const { schema, blank, answer, onChange, locked, labelId, descId } = props;
  const text = blankText(answer, blank);
  if (locked) {
    return (
      <div style={{ ...ANSWER_READONLY_STYLE, color: text ? undefined : 'var(--bp-text-soft)' }}>
        {text || '未作答'}
      </div>
    );
  }
  return (
    <Input.TextArea
      style={{ maxWidth: 720 }}
      aria-labelledby={labelId}
      aria-describedby={descId}
      rows={schema.attribute?.rows ?? 4}
      value={text}
      placeholder={schema.attribute?.placeholder || '请输入作答内容'}
      onChange={(event) => {
        const next = event.target.value;
        onChange(next ? blankAnswer(blank, next) : {});
      }}
    />
  );
}

function FileChoiceAnswer(props: {
  schema: SurveySchema;
  answer: AnswerValue;
  onChange: (value: AnswerValue) => void;
  locked: boolean;
}) {
  const { schema, answer, onChange, locked } = props;
  const options = optionsOf(schema);
  const multiple = Boolean(schema.attribute?.multiple);
  const picked = selectedIds(answer, options);
  return (
    <OptionList
      options={options}
      picked={multiple ? picked : picked.slice(0, 1)}
      locked={locked}
      optionRole={multiple ? 'checkbox' : 'radio'}
      onPick={(value) => {
        if (locked) return;
        if (!multiple) {
          const hit = options.find((option) => option.value === value);
          if (hit) onChange(optionAnswer(hit));
          return;
        }
        const next = picked.includes(value) ? picked.filter((id) => id !== value) : [...picked, value];
        onChange(answersOf(options, next));
      }}
    />
  );
}

export default function FileQuestion(props: QuestionComponentProps) {
  const { schema, number } = props;
  const attribute = schema.attribute ?? {};
  const fileIds = Array.from(
    new Set((Array.isArray(attribute.fileIds) ? attribute.fileIds : []).filter((id) => typeof id === 'string' && id)),
  );
  const idKey = fileIds.join('|');
  const { message } = App.useApp();
  const [metas, setMetas] = useState<Record<string, FileMaterialMeta>>(() => {
    const seed: Record<string, FileMaterialMeta> = {};
    for (const fileId of fileIds) {
      const cached = metaCache.get(fileId);
      if (cached && cached.publicReadable !== undefined) seed[fileId] = cached;
    }
    return seed;
  });
  const [downloading, setDownloading] = useState<Record<string, boolean>>({});
  const [docxFailed, setDocxFailed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let alive = true;
    const ids = idKey ? idKey.split('|') : [];
    if (!ids.length) return undefined;
    void Promise.all(ids.map(async (id) => [id, await loadFileMeta(id)] as const)).then((entries) => {
      if (!alive) return;
      setMetas((previous) => {
        const next = { ...previous };
        for (const [id, meta] of entries) next[id] = meta;
        return next;
      });
    });
    return () => {
      alive = false;
    };
  }, [idKey]);

  const { labelId, descId } = questionA11yIds(schema);
  const answerMode = answerModeOf(schema);
  const answerBlank = blankId(schema) ?? schema.id;
  const [answer, setAnswer] = useAnswerState(props);
  const locked = props.mode !== 'answer' || Boolean(props.disabled);
  const downloadOnly = attribute.fileDisplay === 'download';
  const hasMaterials = Boolean(fileIds.length);

  const handleDownload = async (fileId: string, index: number, meta: FileMaterialMeta) => {
    if (downloading[fileId]) return;
    setDownloading((previous) => ({ ...previous, [fileId]: true }));
    try {
      await downloadFileByUrl(downloadUrlOf(fileId, meta), downloadNameOf(index, meta));
    } catch {
      message.error('下载失败，请稍后重试');
    } finally {
      setDownloading((previous) => {
        if (!previous[fileId]) return previous;
        const next = { ...previous };
        delete next[fileId];
        return next;
      });
    }
  };

  const markDocxFailed = (fileId: string) =>
    setDocxFailed((previous) => (previous[fileId] ? previous : { ...previous, [fileId]: true }));

  return (
    <QuestionFrame schema={schema} number={number}>
      <div aria-labelledby={labelId} aria-describedby={descId}>
        {hasMaterials ? (
          <>
            {attribute.fileTitle ? (
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>{attribute.fileTitle}</div>
            ) : null}
            <ul
              aria-label="资料列表"
              style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 16 }}
            >
              {fileIds.map((fileId, index) => {
                const meta = metas[fileId];
                if (!meta) {
                  return (
                    <li key={fileId} style={{ margin: 0 }}>
                      <div
                        role="status"
                        aria-live="polite"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '14px 16px',
                          border: '1px solid var(--bp-line)',
                          borderRadius: 8,
                          color: 'var(--bp-text-soft)',
                          fontSize: 12,
                        }}
                      >
                        <Spin size="small" />
                        正在加载资料 {index + 1}…
                      </div>
                    </li>
                  );
                }
                return (
                  <li key={fileId} style={{ margin: 0 }}>
                    <MaterialShell
                      fileId={fileId}
                      index={index}
                      meta={meta}
                      downloadOnly={downloadOnly}
                      docxFailed={Boolean(docxFailed[fileId])}
                      downloading={Boolean(downloading[fileId])}
                      onDownload={() => void handleDownload(fileId, index, meta)}
                      onDocxFail={() => markDocxFailed(fileId)}
                    />
                  </li>
                );
              })}
            </ul>
          </>
        ) : answerMode === 'none' ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="老师还没有上传资料" />
        ) : null}
        {answerMode === 'none' ? null : (
          <div style={{ marginTop: hasMaterials ? 16 : 0 }}>
            {answerMode === 'upload' ? (
              <UploadAnswer
                schema={schema}
                value={answer}
                onChange={setAnswer}
                mode={props.mode}
                disabled={props.disabled}
              />
            ) : answerMode === 'text' ? (
              <FileTextAnswer
                schema={schema}
                blank={answerBlank}
                answer={answer}
                onChange={setAnswer}
                locked={locked}
                labelId={labelId}
                descId={descId}
              />
            ) : (
              <FileChoiceAnswer schema={schema} answer={answer} onChange={setAnswer} locked={locked} />
            )}
          </div>
        )}
      </div>
    </QuestionFrame>
  );
}
