import { appMessage as message } from '../../utils/antdFeedback';
// 预览弹窗：按后端返回的 mode 分派到图片/音视频/iframe/表格 HTML/docx 渲染，其它格式回退下载
import { useEffect, useRef, useState } from 'react';
import { Button, Empty, Modal, Spin, Typography } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { fileUrl, inlineFileUrl, previewHtmlUrl, previewInfo } from '../../api/file';
import type { FileItem, PreviewInfo } from '../../api/file';

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'ico', 'svg']);
const VIDEO_EXT = new Set(['mp4', 'webm']);
const AUDIO_EXT = new Set(['mp3', 'wav', 'aac', 'ogg', 'm4a']);

function extOf(name?: string): string {
  return (name || '').split('.').pop()?.toLowerCase() || '';
}

function sizeText(bytes?: number): string {
  if (bytes === undefined || bytes === null || !Number.isFinite(Number(bytes))) return '';
  const size = Number(bytes);
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB';
  return (size / 1024 / 1024 / 1024).toFixed(1) + ' GB';
}

export default function FilePreview(props: { open: boolean; file?: FileItem; onClose: () => void }) {
  const { open, file, onClose } = props;
  const [info, setInfo] = useState<PreviewInfo>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const docxRef = useRef<HTMLDivElement>(null);
  const fileId = file?.id;

  useEffect(() => {
    let alive = true;
    if (!open || !fileId) {
      setInfo(undefined);
      setError(undefined);
      return;
    }
    setLoading(true);
    setInfo(undefined);
    setError(undefined);
    previewInfo(fileId)
      .then((result) => {
        if (alive) setInfo(result);
      })
      .catch((e: Error) => {
        if (alive) setError(e.message || '无法获取预览信息');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, fileId]);

  useEffect(() => {
    if (loading || info?.mode !== 'client' || !fileId) return;
    const container = docxRef.current;
    if (!container) return;
    let alive = true;
    const controller = new AbortController();
    container.innerHTML = '';
    void (async () => {
      try {
        const [response, { renderAsync }] = await Promise.all([
          fetch(fileUrl(fileId), { credentials: 'include', signal: controller.signal }),
          import('docx-preview'),
        ]);
        if (!response.ok) throw new Error('下载文件失败（HTTP ' + response.status + '）');
        const buffer = await response.arrayBuffer();
        if (!alive || controller.signal.aborted || !docxRef.current) return;
        docxRef.current.innerHTML = '';
        await renderAsync(buffer, docxRef.current, undefined, { inWrapper: true });
      } catch (e) {
        if (controller.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) return;
        const text = (e as Error).message || '文档渲染失败';
        if (alive) {
          setError(text);
          message.error(text);
        }
      }
    })();
    return () => {
      alive = false;
      controller.abort();
    };
  }, [info?.mode, fileId, loading]);

  const ext = extOf(file?.originalName);

  const body = () => {
    if (loading) {
      return (
        <div style={{ padding: 60, textAlign: 'center' }}>
          <Spin />
        </div>
      );
    }
    if (error) return <Empty description={error} />;
    if (!info?.enabled) return <Empty description="该文件暂不支持预览，请下载后查看" />;
    if (info.mode === 'inline' && fileId) {
      const src = inlineFileUrl(fileId);
      if (IMAGE_EXT.has(ext)) {
        return (
          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'auto' }}>
            <img src={src} alt={info.name || file?.originalName || ''} style={{ maxWidth: '100%', maxHeight: '100%' }} />
          </div>
        );
      }
      if (VIDEO_EXT.has(ext)) {
        return <video src={src} controls style={{ width: '100%', height: '100%', background: '#000' }} />;
      }
      if (AUDIO_EXT.has(ext)) {
        return (
          <div style={{ padding: 32 }}>
            <audio src={src} controls style={{ width: '100%' }} />
          </div>
        );
      }
      return (
        <iframe
          title={info.name || '预览'}
          src={src}
          sandbox={ext === 'pdf' ? undefined : ''}
          style={{ width: '100%', height: '100%', border: 0, background: '#fff' }}
        />
      );
    }
    if (info.mode === 'html' && fileId) {
      return (
        <iframe
          title={info.name || '预览'}
          src={previewHtmlUrl(fileId)}
          sandbox="allow-same-origin"
          style={{ width: '100%', height: '100%', border: 0, background: '#fff' }}
        />
      );
    }
    if (info.mode === 'client') {
      return (
        <div
          ref={docxRef}
          style={{ width: '100%', height: '100%', overflow: 'auto', background: '#fff', padding: 8 }}
        />
      );
    }
    return (
      <Empty description="该格式暂不支持在线预览，请下载后查看">
        {fileId && (
          <Button type="primary" icon={<DownloadOutlined />} href={fileUrl(fileId)}>
            下载文件
          </Button>
        )}
      </Empty>
    );
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width="90vw"
      style={{ top: 24, maxWidth: 1200 }}
      destroyOnHidden
      title={
        <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', maxWidth: '82vw' }}>
          <Typography.Text ellipsis style={{ maxWidth: '70vw' }}>
            {file?.originalName || '预览'}
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
            {sizeText(info?.fileSize ?? file?.fileSize)}
          </Typography.Text>
        </div>
      }
    >
      <div style={{ height: '76vh', background: '#f5f5f5', borderRadius: 8, overflow: 'hidden' }}>{body()}</div>
    </Modal>
  );
}
