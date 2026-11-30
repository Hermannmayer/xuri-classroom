/** 文件资料题：展示老师上传的资料列表，只读且不产生作答内容 */
import { useEffect, useState } from 'react';
import { Button, Empty, Modal, Space } from 'antd';
import { DownloadOutlined, EyeOutlined, FileTextOutlined } from '@ant-design/icons';
import { fileUrl, previewHtmlUrl, previewInfoQuiet, publicFileUrl } from '../../api/file';
import type { PreviewInfo } from '../../api/file';
import type { QuestionComponentProps } from '../types';
import { QuestionFrame, questionA11yIds } from './shared';

export type FileMaterialKind = 'image' | 'video' | 'audio' | 'document' | 'sheet' | 'other';

export interface FileMaterialMeta {
  name?: string;
  kind: FileMaterialKind;
  mode?: PreviewInfo['mode'];
  url?: string;
  mimeType?: string;
}

const IMAGE_NAME = /\.(jpe?g|png|gif|bmp|webp|svg|ico)$/i;
const VIDEO_NAME = /\.(mp4|webm|mov|m4v|ogv)$/i;
const AUDIO_NAME = /\.(mp3|wav|aac|ogg|m4a|flac)$/i;
const DOCUMENT_NAME = /\.(pdf|txt|md|csv|json|xml|log)$/i;
const SHEET_NAME = /\.(xlsx|xls|pptx|ppt)$/i;

const MIME_EXTENSION: Record<string, string> = {
  'application/pdf': 'pdf',
  'text/plain': 'txt',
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

const EMPTY_META: FileMaterialMeta = { kind: 'other' };

const metaCache = new Map<string, FileMaterialMeta>();
const resolvedMeta = new Set<string>();

const FRAME_STYLE = { width: '100%', height: '100%', border: 0, background: '#fff' } as const;

function fileKindOf(name?: string, mimeType?: string): FileMaterialKind {
  const fileName = name ?? '';
  if (IMAGE_NAME.test(fileName)) return 'image';
  if (VIDEO_NAME.test(fileName)) return 'video';
  if (AUDIO_NAME.test(fileName)) return 'audio';
  if (DOCUMENT_NAME.test(fileName)) return 'document';
  if (SHEET_NAME.test(fileName)) return 'sheet';
  const mime = (mimeType ?? '').split(';')[0].trim();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime === 'application/pdf' || mime.startsWith('text/')) return 'document';
  if (/officedocument|msword|ms-excel|ms-powerpoint|opendocument/.test(mime)) return 'sheet';
  return 'other';
}

export function rememberFileMeta(fileId: string, meta: FileMaterialMeta) {
  metaCache.set(fileId, meta);
}

function dispositionName(header: string | null): string | undefined {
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

async function probePublicMeta(fileId: string): Promise<FileMaterialMeta> {
  try {
    const res = await fetch(publicFileUrl(fileId), { method: 'HEAD', credentials: 'include' });
    if (!res.ok) return EMPTY_META;
    const mimeType = res.headers.get('content-type') ?? undefined;
    const name = dispositionName(res.headers.get('content-disposition'));
    return { name, mimeType, kind: fileKindOf(name, mimeType) };
  } catch {
    return EMPTY_META;
  }
}

function metaFromPreview(previous: FileMaterialMeta, info: PreviewInfo): FileMaterialMeta {
  const name = info.name ?? previous.name;
  const mimeType = info.mimeType ?? previous.mimeType;
  return {
    name,
    mimeType,
    kind: info.mode === 'html' ? 'sheet' : previous.kind === 'other' ? fileKindOf(name, mimeType) : previous.kind,
    mode: info.mode,
    url: info.url,
  };
}

export async function loadFileMeta(fileId: string): Promise<FileMaterialMeta> {
  const cached = metaCache.get(fileId);
  if (cached && resolvedMeta.has(fileId)) return cached;
  let meta: FileMaterialMeta = cached ? { ...cached } : EMPTY_META;
  const info = await previewInfoQuiet(fileId);
  if (info?.enabled) meta = metaFromPreview(meta, info);
  if (!meta.name || meta.kind === 'other') {
    const probed = await probePublicMeta(fileId);
    meta = {
      ...meta,
      name: meta.name ?? probed.name,
      mimeType: meta.mimeType ?? probed.mimeType,
      kind: meta.kind === 'other' ? probed.kind : meta.kind,
    };
  }
  metaCache.set(fileId, meta);
  resolvedMeta.add(fileId);
  return meta;
}

function downloadNameOf(fileId: string, meta: FileMaterialMeta): string {
  if (meta.name) return meta.name;
  const mime = (meta.mimeType ?? '').split(';')[0].trim();
  const extension = MIME_EXTENSION[mime];
  return `文件-${fileId.slice(0, 8)}${extension ? '.' + extension : ''}`;
}

function downloadHrefOf(fileId: string, meta: FileMaterialMeta): string {
  return meta.mode ? fileUrl(fileId) : publicFileUrl(fileId);
}

export default function FileQuestion(props: QuestionComponentProps) {
  const { schema, number } = props;
  const attribute = schema.attribute ?? {};
  const fileIds = Array.from(
    new Set((Array.isArray(attribute.fileIds) ? attribute.fileIds : []).filter((id) => typeof id === 'string' && id)),
  );
  const idKey = fileIds.join('|');
  const [metas, setMetas] = useState<Record<string, FileMaterialMeta>>(() => {
    const seed: Record<string, FileMaterialMeta> = {};
    for (const fileId of fileIds) {
      const meta = metaCache.get(fileId);
      if (meta) seed[fileId] = meta;
    }
    return seed;
  });
  const [preview, setPreview] = useState<{ id: string; meta: FileMaterialMeta } | null>(null);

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

  const openPreview = (fileId: string) => {
    setPreview({ id: fileId, meta: metas[fileId] ?? metaCache.get(fileId) ?? EMPTY_META });
    void loadFileMeta(fileId).then((meta) => {
      setPreview((previous) => (previous?.id === fileId ? { id: fileId, meta } : previous));
    });
  };

  const { labelId, descId } = questionA11yIds(schema);

  if (!fileIds.length) {
    return (
      <QuestionFrame schema={schema} number={number}>
        <div aria-labelledby={labelId} aria-describedby={descId}>
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="老师还没有上传资料" />
        </div>
      </QuestionFrame>
    );
  }

  const previewEnabled = attribute.fileDisplay !== 'download';
  const previewId = preview?.id;
  const previewMeta = preview?.meta ?? EMPTY_META;
  const previewName = previewId ? previewMeta.name || `文件 ${previewId.slice(0, 8)}` : '资料预览';

  const downloadTip = previewId ? (
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="该格式暂不支持在线预览，请下载后查看">
      <Button
        type="primary"
        icon={<DownloadOutlined />}
        href={downloadHrefOf(previewId, previewMeta)}
        download={downloadNameOf(previewId, previewMeta)}
      >
        下载文件
      </Button>
    </Empty>
  ) : null;

  const modalBody = (() => {
    if (!previewId) return null;
    if (previewMeta.mode === 'html') {
      return <iframe title={previewName} src={previewHtmlUrl(previewId)} style={FRAME_STYLE} />;
    }
    if (previewMeta.mode === 'download' || previewMeta.mode === 'client' || previewMeta.kind === 'sheet') {
      return downloadTip;
    }
    const src = previewMeta.mode === 'inline' && previewMeta.url ? previewMeta.url : publicFileUrl(previewId);
    if (previewMeta.kind === 'image') {
      return (
        <img
          src={src}
          alt={previewName}
          style={{ display: 'block', maxWidth: '100%', maxHeight: '100%', margin: '0 auto' }}
        />
      );
    }
    if (previewMeta.kind === 'video') {
      return <video src={src} controls style={{ width: '100%', height: '100%', background: '#000' }} />;
    }
    if (previewMeta.kind === 'audio') {
      return (
        <div style={{ padding: 32, width: '100%' }}>
          <audio src={src} controls style={{ width: '100%' }} />
        </div>
      );
    }
    if (previewMeta.kind === 'document' || previewMeta.mode === 'inline') {
      return <iframe title={previewName} src={src} style={FRAME_STYLE} />;
    }
    return downloadTip;
  })();

  return (
    <QuestionFrame schema={schema} number={number}>
      <div aria-labelledby={labelId} aria-describedby={descId}>
        {attribute.fileTitle ? (
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>{attribute.fileTitle}</div>
        ) : null}
        <ul
          aria-label="资料列表"
          style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          {fileIds.map((fileId, index) => {
            const meta = metas[fileId] ?? metaCache.get(fileId) ?? EMPTY_META;
            const name = meta.name || `文件 ${fileId.slice(0, 8)}`;
            return (
              <li
                key={fileId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  minWidth: 0,
                  padding: '6px 10px',
                  border: '1px solid var(--bp-line)',
                  background: 'var(--bp-panel-strong)',
                }}
              >
                <FileTextOutlined aria-hidden="true" style={{ color: 'var(--bp-text-soft)' }} />
                <span
                  title={name}
                  style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  <span className="sk-sr-only">第 {index + 1} 个：</span>
                  {name}
                </span>
                <Space size={4}>
                  {previewEnabled && (
                    <Button size="small" icon={<EyeOutlined />} onClick={() => openPreview(fileId)}>
                      预览
                    </Button>
                  )}
                  <Button
                    size="small"
                    icon={<DownloadOutlined />}
                    href={downloadHrefOf(fileId, meta)}
                    download={downloadNameOf(fileId, meta)}
                  >
                    下载
                  </Button>
                </Space>
              </li>
            );
          })}
        </ul>
      </div>
      <Modal
        open={Boolean(preview)}
        title={previewName}
        footer={null}
        width="90vw"
        style={{ top: 24, maxWidth: 1200 }}
        destroyOnHidden
        onCancel={() => setPreview(null)}
      >
        <div
          style={{
            height: '76vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'auto',
            background: '#f5f5f5',
            borderRadius: 8,
          }}
        >
          {modalBody}
        </div>
      </Modal>
    </QuestionFrame>
  );
}
