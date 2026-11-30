/** 文件分享弹窗：生成 7 天有效链接，支持复制与撤销 */
import { useCallback, useEffect, useState } from 'react';
import { Button, Empty, Input, message, Modal, Space, Spin, Tag, Typography } from 'antd';
import { revokeShare, shareFile } from '../../api/file';

interface ShareInfo {
  id?: string;
  token?: string;
  url?: string;
  expireAt?: string;
}

export default function ShareModal({
  open,
  fileId,
  onClose,
}: {
  open: boolean;
  fileId?: string;
  onClose: () => void;
}) {
  const [info, setInfo] = useState<ShareInfo>();
  const [loading, setLoading] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revoked, setRevoked] = useState(false);

  const reset = useCallback(() => {
    setInfo(undefined);
    setLoading(false);
    setRevoking(false);
    setRevoked(false);
  }, []);

  useEffect(() => {
    if (!open || !fileId) {
      reset();
      return;
    }
    let alive = true;
    setInfo(undefined);
    setRevoked(false);
    setLoading(true);
    shareFile(fileId, 7)
      .then((res) => {
        if (alive) setInfo(res);
      })
      .catch((e) => {
        if (alive) message.error((e as Error).message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, fileId, reset]);

  const fullUrl = info?.url ? window.location.origin + info.url : '';

  const close = () => {
    reset();
    onClose();
  };

  const copy = async () => {
    if (!fullUrl) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('浏览器不支持剪贴板');
      await navigator.clipboard.writeText(fullUrl);
      message.success('链接已复制');
    } catch {
      message.info(fullUrl, 8);
    }
  };

  const revoke = async () => {
    if (!info?.id) return;
    setRevoking(true);
    try {
      await revokeShare(info.id);
      setRevoked(true);
      message.success('链接已撤销，立即失效');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setRevoking(false);
    }
  };

  return (
    <Modal
      title="分享链接"
      open={open}
      onCancel={close}
      destroyOnHidden
      width="min(560px, 94vw)"
      footer={
        <Space>
          <Button onClick={close}>关闭</Button>
          {info?.id && !revoked ? (
            <Button danger loading={revoking} onClick={() => void revoke()}>
              撤销链接
            </Button>
          ) : null}
          <Button type="primary" disabled={!fullUrl || revoked} onClick={() => void copy()}>
            复制链接
          </Button>
        </Space>
      }
    >
      {loading ? (
        <div style={{ padding: '24px 0', textAlign: 'center' }}>
          <Spin />
        </div>
      ) : fullUrl ? (
        <Space direction="vertical" size={10} style={{ width: '100%' }}>
          <Input.TextArea value={fullUrl} readOnly autoSize={{ minRows: 2, maxRows: 3 }} />
          <Space size={8} wrap>
            <Tag color={revoked ? 'red' : 'blue'}>{revoked ? '已撤销' : '7 天有效'}</Tag>
            {!revoked && info?.expireAt ? <Tag>有效至 {info.expireAt}</Tag> : null}
          </Space>
          <Typography.Text style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
            链接 7 天有效，任何拿到链接的人都能下载，撤销后立即失效。
          </Typography.Text>
        </Space>
      ) : (
        <Empty description="暂无可用的分享链接" image={Empty.PRESENTED_IMAGE_SIMPLE} />
      )}
    </Modal>
  );
}
