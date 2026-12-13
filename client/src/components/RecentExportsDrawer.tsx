// 后台顶栏「最近导出任务」抽屉：展示近 24 小时内的导出任务并支持下载或取消。
import { useCallback, useEffect, useState } from 'react';
import { App, Button, Drawer, Empty, Progress, Space, Spin, Tag } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import {
  cancelAnswerPdfJob,
  downloadAnswerPdfJob,
  listRecentAnswerPdfJobs,
  type AnswerPdfJobView,
} from '../api';

interface RecentExportsDrawerProps {
  open: boolean;
  onClose: () => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function statusMeta(status: string): { label: string; color: string } {
  switch (status) {
    case 'done':
      return { label: '已完成', color: 'success' };
    case 'running':
      return { label: '生成中', color: 'processing' };
    case 'queued':
      return { label: '排队中', color: 'default' };
    case 'failed':
      return { label: '失败', color: 'error' };
    case 'canceled':
      return { label: '已取消', color: 'warning' };
    default:
      return { label: status, color: 'default' };
  }
}

/** 展示近 24 小时内的异步导出任务记录。 */
export default function RecentExportsDrawer({ open, onClose }: RecentExportsDrawerProps) {
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);
  const [jobs, setJobs] = useState<AnswerPdfJobView[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listRecentAnswerPdfJobs();
      setJobs(Array.isArray(list) ? list : []);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    if (open) {
      void load();
    }
  }, [open, load]);

  const handleDownload = async (job: AnswerPdfJobView) => {
    try {
      await downloadAnswerPdfJob(job.jobId, undefined, job.fileName || `export-${job.jobId}.zip`);
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const handleCancel = async (job: AnswerPdfJobView) => {
    try {
      await cancelAnswerPdfJob(job.jobId);
      message.success('已取消任务');
      void load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  return (
    <Drawer
      title="最近导出任务"
      placement="right"
      size="min(420px, 100vw)"
      open={open}
      onClose={onClose}
      extra={
        <Button size="small" icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>
          刷新
        </Button>
      }
    >
      {loading && jobs.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 32 }}>
          <Spin />
        </div>
      ) : jobs.length === 0 ? (
        <Empty description="近 24 小时内暂无导出任务" />
      ) : (
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          {jobs.map((job) => {
            const meta = statusMeta(job.status);
            return (
              <div
                key={job.jobId}
                style={{
                  padding: 12,
                  border: '1px solid var(--bp-line)',
                  borderRadius: 'var(--xuri-radius-sm)',
                  background: 'var(--xuri-bg-surface)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 600, fontSize: 13, wordBreak: 'break-all' }}>
                    {job.fileName || `导出任务 ${job.jobId.slice(0, 8)}`}
                  </span>
                  <Tag color={meta.color}>{meta.label}</Tag>
                </div>
                <div style={{ marginTop: 6, fontSize: 12, color: 'var(--bp-text-soft)' }}>
                  进度 {job.done}/{job.total} · 大小 {formatBytes(job.bytes)}
                  {job.failed > 0 ? ` · 失败 ${job.failed}` : ''}
                </div>
                {(job.status === 'queued' || job.status === 'running') && (
                  <Progress percent={job.progress ?? 0} size="small" style={{ marginTop: 6 }} />
                )}
                {job.error && (
                  <div style={{ marginTop: 6, fontSize: 12, color: 'var(--xuri-color-danger)' }}>{job.error}</div>
                )}
                <div style={{ marginTop: 8, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  {job.status === 'done' && (
                    <Button size="small" type="primary" onClick={() => void handleDownload(job)}>
                      下载
                    </Button>
                  )}
                  {(job.status === 'queued' || job.status === 'running') && (
                    <Button size="small" danger onClick={() => void handleCancel(job)}>
                      取消
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </Space>
      )}
    </Drawer>
  );
}
