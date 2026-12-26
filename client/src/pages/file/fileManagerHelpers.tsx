/**
 * 文件管理页面辅助函数、类型识别、缩略图与常量定义。
 */
import { useState, type ReactNode } from 'react';
import {
  AudioOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FileOutlined,
  FilePdfOutlined,
  FilePptOutlined,
  FileTextOutlined,
  FileWordOutlined,
  FileZipOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import { inlineFileUrl, thumbUrl, type FileFolderItem, type FileItem } from '../../api/file';

export function formatSize(bytes?: number): string {
  if (bytes === undefined || bytes === null || !Number.isFinite(Number(bytes))) return '—';
  const size = Number(bytes);
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB';
  return (size / 1024 / 1024 / 1024).toFixed(1) + ' GB';
}

export function formatAnswerAt(value?: string): string {
  if (!value) return '';
  const matched = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(value);
  if (matched) return matched[2] + '-' + matched[3] + ' ' + matched[4] + ':' + matched[5];
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

export const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'ico', 'svg', 'tif', 'tiff']);

export type FileKind = 'image' | 'pdf' | 'word' | 'excel' | 'ppt' | 'archive' | 'audio' | 'video' | 'text' | 'other';

export const FILE_KIND_INFO: Record<FileKind, { label: string; color?: string }> = {
  image: { label: '图片', color: 'blue' },
  pdf: { label: 'PDF', color: 'orange' },
  word: { label: '文档', color: 'geekblue' },
  excel: { label: '表格', color: 'green' },
  ppt: { label: '演示', color: 'volcano' },
  archive: { label: '压缩包', color: 'purple' },
  audio: { label: '音频', color: 'cyan' },
  video: { label: '视频', color: 'magenta' },
  text: { label: '文本', color: 'gold' },
  other: { label: '文件' },
};

export const FILE_KIND_ICONS: Record<FileKind, ReactNode> = {
  image: <FileImageOutlined />,
  pdf: <FilePdfOutlined />,
  word: <FileWordOutlined />,
  excel: <FileExcelOutlined />,
  ppt: <FilePptOutlined />,
  archive: <FileZipOutlined />,
  audio: <AudioOutlined />,
  video: <VideoCameraOutlined />,
  text: <FileTextOutlined />,
  other: <FileOutlined />,
};

export type FilterKindGroup = 'image' | 'doc' | 'sheet' | 'slide' | 'archive' | 'media' | 'text';

export const FILTER_KIND_OPTIONS: { value: FilterKindGroup; label: string; kinds: FileKind[] }[] = [
  { value: 'image', label: '图片', kinds: ['image'] },
  { value: 'doc', label: '文档', kinds: ['word', 'pdf'] },
  { value: 'sheet', label: '表格', kinds: ['excel'] },
  { value: 'slide', label: '演示', kinds: ['ppt'] },
  { value: 'archive', label: '压缩包', kinds: ['archive'] },
  { value: 'media', label: '音视频', kinds: ['audio', 'video'] },
  { value: 'text', label: '文本', kinds: ['text'] },
];

export type FilterTimeRange = [Dayjs | null, Dayjs | null] | null;

export function fileExtension(file: FileItem): string {
  const name = file.originalName || '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function isImageFile(file: FileItem): boolean {
  const mime = (file.mimeType || '').toLowerCase();
  return mime.startsWith('image/') || IMAGE_EXTENSIONS.has(fileExtension(file));
}

export function kindOf(file: FileItem): FileKind {
  const mime = (file.mimeType || '').toLowerCase();
  const ext = fileExtension(file);
  const has = (...names: string[]) => names.includes(ext);
  if (isImageFile(file)) return 'image';
  if (mime === 'application/pdf' || has('pdf')) return 'pdf';
  if (mime.includes('word') || mime.includes('opendocument.text') || has('doc', 'docx', 'wps')) return 'word';
  if (mime.includes('excel') || mime.includes('spreadsheet') || has('xls', 'xlsx', 'csv')) return 'excel';
  if (mime.includes('presentation') || mime.includes('powerpoint') || has('ppt', 'pptx')) return 'ppt';
  if (mime.includes('zip') || mime.includes('compressed') || mime.includes('gzip') || has('zip', 'rar', '7z', 'tar', 'gz')) {
    return 'archive';
  }
  if (mime.startsWith('audio/') || has('mp3', 'wav', 'm4a', 'flac')) return 'audio';
  if (mime.startsWith('video/') || has('mp4', 'mov', 'avi', 'mkv', 'webm')) return 'video';
  if (mime.startsWith('text/') || has('txt', 'md', 'json', 'xml', 'log', 'html')) return 'text';
  return 'other';
}

export function fileKind(file: FileItem): { label: string; color?: string } {
  return FILE_KIND_INFO[kindOf(file)];
}

export function FileKindIcon({ kind, size }: { kind: FileKind; size: number }) {
  return (
    <span style={{ display: 'inline-flex', fontSize: size, lineHeight: 1, color: 'var(--bp-text-soft)' }}>
      {FILE_KIND_ICONS[kind]}
    </span>
  );
}

export const TITLE_MIN_HEIGHT = 22;
export const CARD_MEDIA_HEIGHT = 72;

export function FileCardMedia({ file }: { file: FileItem }) {
  const [fallback, setFallback] = useState(0);
  const kind = kindOf(file);
  return (
    <div
      style={{
        height: CARD_MEDIA_HEIGHT,
        margin: '-10px -10px 0',
        borderBottom: '1px solid var(--bp-line-soft)',
        background: 'var(--bp-panel-soft)',
        overflow: 'hidden',
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {isImageFile(file) && fallback < 2 ? (
        <>
          <div aria-hidden style={{ position: 'absolute', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <FileKindIcon kind={kind} size={24} />
          </div>
          <img
            src={fallback === 0 ? thumbUrl(file.id) : inlineFileUrl(file.id)}
            alt={file.originalName || ''}
            decoding="async"
            onError={() => setFallback((prev) => prev + 1)}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', position: 'relative' }}
          />
        </>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
          <FileKindIcon kind={kind} size={24} />
          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{FILE_KIND_INFO[kind].label}</span>
        </div>
      )}
    </div>
  );
}

export function FileRowIcon({ file }: { file: FileItem }) {
  const [fallback, setFallback] = useState(0);
  if (isImageFile(file) && fallback < 2) {
    return (
      <img
        src={fallback === 0 ? thumbUrl(file.id) : inlineFileUrl(file.id)}
        alt={file.originalName || ''}
        decoding="async"
        onError={() => setFallback((prev) => prev + 1)}
        style={{ width: 32, height: 32, objectFit: 'cover', display: 'block', border: '1px solid var(--bp-line-soft)' }}
      />
    );
  }
  return <FileKindIcon kind={kindOf(file)} size={16} />;
}

export type FolderNode = FileFolderItem & { ownerType?: string };
export type ListRow = { kind: 'folder'; key: string; folder: FileFolderItem } | { kind: 'file'; key: string; file: FileItem };

export const ROOT_PARENT_ID = '0';
export const UNNAMED_FOLDER = '(未命名目录)';
export const DASH = <span style={{ color: 'var(--bp-text-soft)' }}>—</span>;

export const ORIGIN_TAGS: Record<string, { text: string; color: string }> = {
  answer: { text: '答卷附件', color: 'blue' },
  question: { text: '题目图片', color: 'cyan' },
  project: { text: '试卷与题库', color: 'geekblue' },
  course: { text: '课程资料', color: 'purple' },
  logo: { text: '站点图片', color: 'gold' },
  theme: { text: '主题图片', color: 'magenta' },
  managed: { text: '文件柜', color: 'green' },
  imported: { text: '导入或纳管', color: 'orange' },
  legacy: { text: '历史遗留', color: 'default' },
};

export const FILE_SCOPES = ['mine', 'admin'] as const;
export type FileScope = (typeof FILE_SCOPES)[number];
export const DEFAULT_FILE_SCOPE: FileScope = 'mine';

export function isOrphanFolder(folder: FileFolderItem): boolean {
  if (folder.ownerType === 'biz') {
    return Boolean(folder.bizId);
  }
  if (folder.ownerType !== 'system') {
    return false;
  }
  return /（[A-Za-z0-9_-]{2,32}）\s*$/.test(folder.name || '');
}
