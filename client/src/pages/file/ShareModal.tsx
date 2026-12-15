import { appMessage as message } from '../../utils/antdFeedback';
/** 文件分享弹窗：查看有效分享链接、支持自定义有效期与下载次数上限，支持复制与撤销 */
import { useCallback, useEffect, useState } from 'react';
import { Button, Empty, Input, InputNumber, Modal, Segmented, Space, Spin, Tag, Typography } from 'antd';
import { listFileShares, revokeShare, shareFile } from '../../api/file';

interface ShareInfo {
  id?: string;
  token?: string;
  url?: string;
  expireAt?: string;
  maxDownloads?: number;
}

const DAY_OPTIONS = [
  { label: '1 天', value: 1 },
  { label: '7 天', value: 7 },
  { label: '30 天', value: 30 },
];

export default function ShareModal({
  open,
  fileId,
  onClose,
}: {
  open: boolean;
  fileId?: string;
  onClose: () => void;
}) {
  const [shares, setShares] = useState<ShareInfo[]>([]);
  const [days, setDays] = useState<number>(7);
  const [maxDownloads, setMaxDownloads] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string>();

  const reset = useCallback(() => {
    setShares([]);
    setDays(7);
    setMaxDownloads(null);
    setLoading(false);
    setCreating(false);
    setRevokingId(undefined);
  }, []);

  const loadShares = useCallback(async (targetFileId: string) => {
    setLoading(true);
    try {
      const list = await listFileShares(targetFileId);
      setShares(Array.isArray(list) ? list : []);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  const generate = useCallback(async (targetFileId: string, targetDays: number, targetMax: number | null) => {
    setCreating(true);
    try {
      const res = await shareFile(targetFileId, targetDays, targetMax ?? undefined);
      setShares((prev) => [res, ...prev]);
      message.success('已生成新分享链接');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setCreating(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !fileId) {
      reset();
      return;
    }
    void loadShares(fileId);
  }, [open, fileId, reset, loadShares]);

  const close = () => {
    reset();
    onClose();
  };

  const copy = async (url?: string) => {
    if (!url) return;
    const full = window.location.origin + url;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('浏览器不支持剪贴板');
      await navigator.clipboard.writeText(full);
      message.success('链接已复制');
    } catch {
      message.info(full, 8);
    }
  };

  const revoke = async (shareId?: string) => {
    if (!shareId) return;
    setRevokingId(shareId);
    try {
      await revokeShare(shareId);
      setShares((prev) => prev.filter((item) => item.id !== shareId));
      message.success('链接已撤销，立即失效');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setRevokingId(undefined);
    }
  };

  const latest = shares[0];

  return (
    <Modal
      title="分享链接"
      open={open}
      onCancel={close}
      destroyOnHidden
      width="min(580px, 94vw)"
      footer={
        <Space>
          <Button onClick={close}>关闭</Button>
          {latest?.url && (
            <Button type="primary" onClick={() => void copy(latest.url)}>
              复制最新链接
            </Button>
          )}
        </Space>
      }
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <Space size={10} wrap align="center">
          <Segmented size="small" value={days} options={DAY_OPTIONS} onChange={(v) => setDays(Number(v))} />
          <InputNumber
            size="small"
            min={1}
            max={1000}
            precision={0}
            placeholder="下载次数不限"
            value={maxDownloads}
            onChange={(v) => setMaxDownloads(v)}
            style={{ width: 136 }}
          />
          {fileId && (
            <Button
              size="small"
              type="primary"
              ghost
              loading={creating}
              onClick={() => void generate(fileId, days, maxDownloads)}
            >
              生成新链接
            </Button>
          )}
        </Space>
        {loading ? (
          <div style={{ padding: '24px 0', textAlign: 'center' }}>
            <Spin />
          </div>
        ) : shares.length > 0 ? (
          <Space direction="vertical" size={10} style={{ width: '100%', maxHeight: 320, overflowY: 'auto' }}>
            {shares.map((item) => {
              const fullUrl = item.url ? window.location.origin + item.url : '';
              return (
                <div
                  key={item.id || item.token}
                  style={{
                    padding: 10,
                    border: '1px solid var(--bp-line)',
                    borderRadius: 6,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <Input value={fullUrl} readOnly size="small" />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Space size={6} wrap>
                      <Tag color="blue">有效</Tag>
                      {item.maxDownloads ? <Tag>限下载 {item.maxDownloads} 次</Tag> : <Tag>不限次数</Tag>}
                      {item.expireAt ? <Tag>有效至 {item.expireAt}</Tag> : null}
                    </Space>
                    <Space size={6}>
                      <Button size="small" onClick={() => void copy(item.url)}>
                        复制
                      </Button>
                      <Button
                        size="small"
                        danger
                        loading={revokingId === item.id}
                        onClick={() => void revoke(item.id)}
                      >
                        撤销
                      </Button>
                    </Space>
                  </div>
                </div>
              );
            })}
            <Typography.Text style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
              任何拿到链接的人都能下载，撤销后立即失效。
            </Typography.Text>
          </Space>
        ) : (
          <Empty description="暂无有效分享链接，点击上方「生成新链接」创建" image={Empty.PRESENTED_IMAGE_SIMPLE} />
        )}
      </Space>
    </Modal>
  );
}
