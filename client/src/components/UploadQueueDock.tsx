// 全局传输中心 UI：右下角可折叠悬浮胶囊（Dock）与右侧「传输中心」抽屉。
import { useMemo, useState } from 'react';
import { Button, Drawer, Empty, Progress, Space, Tabs, Tag, Tooltip } from 'antd';
import {
  CloseOutlined,
  CloudUploadOutlined,
  DeleteOutlined,
  MinusOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useUploadQueue, type UploadQueueTask, type UploadTaskStatus } from '../contexts/UploadQueueContext';
import { useIsMobile } from '../hooks/useIsMobile';

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function statusMeta(status: UploadTaskStatus): { label: string; color: string } {
  switch (status) {
    case 'queued':
      return { label: '排队中', color: 'default' };
    case 'uploading':
      return { label: '上传中', color: 'processing' };
    case 'merging':
      return { label: '合并中', color: 'processing' };
    case 'processing':
      return { label: '后台处理中', color: 'blue' };
    case 'done':
      return { label: '已完成', color: 'success' };
    case 'failed':
      return { label: '失败', color: 'error' };
    case 'canceled':
      return { label: '已取消', color: 'warning' };
  }
}

export default function UploadQueueDock() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const {
    tasks,
    drawerOpen,
    dockMinimized,
    paused,
    activeCount,
    processingCount,
    failedCount,
    setDrawerOpen,
    setDockMinimized,
    pauseQueue,
    resumeQueue,
    cancelTask,
    retryTask,
    retryAllFailed,
    clearCompleted,
    removeTask,
  } = useUploadQueue();
  const [tab, setTab] = useState<'all' | 'active' | 'processing' | 'failed' | 'done'>('all');

  const filteredTasks = useMemo(() => {
    switch (tab) {
      case 'active':
        return tasks.filter((t) => t.status === 'queued' || t.status === 'uploading' || t.status === 'merging');
      case 'processing':
        return tasks.filter((t) => t.status === 'processing');
      case 'failed':
        return tasks.filter((t) => t.status === 'failed' || t.status === 'canceled');
      case 'done':
        return tasks.filter((t) => t.status === 'done');
      default:
        return tasks;
    }
  }, [tasks, tab]);

  const summary = useMemo(() => {
    const uploadingTasks = tasks.filter((t) => t.status === 'uploading' || t.status === 'merging');
    const totalSpeed = uploadingTasks.reduce((acc, t) => acc + (t.speedBytesPerSec || 0), 0);
    const maxEta = uploadingTasks.reduce((acc, t) => Math.max(acc, t.etaSec || 0), 0);
    const activeGroup = tasks.filter(
      (t) => t.status === 'queued' || t.status === 'uploading' || t.status === 'merging' || t.status === 'processing',
    );
    const avgPercent = activeGroup.length
      ? Math.round(activeGroup.reduce((acc, t) => acc + (t.percent || 0), 0) / activeGroup.length)
      : 100;
    return { totalSpeed, maxEta, avgPercent };
  }, [tasks]);

  const showDock = !drawerOpen && (activeCount > 0 || processingCount > 0 || failedCount > 0);
  const doneCount = tasks.filter((t) => t.status === 'done' || t.status === 'canceled').length;

  const renderTaskRow = (task: UploadQueueTask) => {
    const meta = statusMeta(task.status);
    const canCancel = !task.external && (task.status === 'queued' || task.status === 'uploading');
    const canRetry = !task.external && Boolean(task.file) && (task.status === 'failed' || task.status === 'canceled');
    const canRemove = task.status === 'done' || task.status === 'failed' || task.status === 'canceled';
    return (
      <div
        key={task.id}
        style={{
          padding: 12,
          border: '1px solid var(--bp-line)',
          borderRadius: 'var(--xuri-radius-sm, 6px)',
          background: 'var(--bp-panel)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontWeight: 600,
                fontSize: 13,
                wordBreak: 'break-all',
                lineHeight: 1.4,
              }}
            >
              {task.relPath || task.fileName}
            </div>
            <div style={{ marginTop: 4, fontSize: 11, color: 'var(--bp-text-soft)', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span>{task.sourceLabel || '文件管理'}</span>
              {task.fileSize > 0 && <span>{formatBytes(task.fileSize)}</span>}
              {task.speedBytesPerSec && task.speedBytesPerSec > 0 && (
                <span>{formatBytes(task.speedBytesPerSec)}/s</span>
              )}
              {task.etaSec && task.etaSec > 0 && <span>约剩 {Math.ceil(task.etaSec)}s</span>}
            </div>
          </div>
          <Tag color={meta.color} style={{ marginInlineEnd: 0, flexShrink: 0 }}>
            {meta.label}
          </Tag>
        </div>

        {(task.status === 'uploading' || task.status === 'merging' || task.status === 'processing') && (
          <Progress
            percent={task.status === 'processing' && task.percent <= 0 ? 100 : Math.min(100, Math.round(task.percent))}
            size="small"
            status="active"
            showInfo={task.status !== 'processing' || task.percent > 0}
            style={{ marginTop: 6, marginBottom: 0 }}
          />
        )}

        {task.error && (
          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--xuri-color-danger, #dc2626)', lineHeight: 1.5 }}>
            {task.error}
          </div>
        )}

        <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
          {task.returnUrl && (
            <Button
              size="small"
              type="link"
              style={{ paddingInline: 4 }}
              onClick={() => {
                setDrawerOpen(false);
                navigate(task.returnUrl!);
              }}
            >
              前往所在页
            </Button>
          )}
          {canRetry && (
            <Button size="small" icon={<ReloadOutlined />} onClick={() => retryTask(task.id)}>
              重试
            </Button>
          )}
          {canCancel && (
            <Button size="small" danger onClick={() => cancelTask(task.id)}>
              取消
            </Button>
          )}
          {canRemove && (
            <Button size="small" type="text" icon={<DeleteOutlined />} onClick={() => removeTask(task.id)} />
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {showDock && (
        <div
          style={{
            position: 'fixed',
            right: isMobile ? 12 : 84,
            bottom: isMobile ? 'calc(68px + env(safe-area-inset-bottom, 0px))' : 20,
            zIndex: 990,
            width: dockMinimized ? 'auto' : isMobile ? 'calc(100vw - 24px)' : 310,
            border: '1px solid var(--bp-line)',
            borderRadius: 'var(--xuri-radius-md, 10px)',
            background: 'var(--bp-panel)',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.14)',
            padding: dockMinimized ? '8px 12px' : '10px 12px',
          }}
        >
          {dockMinimized ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CloudUploadOutlined style={{ color: 'var(--xuri-color-accent)' }} />
              <span
                style={{ fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                onClick={() => setDrawerOpen(true)}
              >
                {activeCount > 0
                  ? `上传中 ${activeCount} 项 (${summary.avgPercent}%)`
                  : processingCount > 0
                    ? `后台处理 ${processingCount} 项`
                    : `${failedCount} 项失败`}
              </span>
              <Button size="small" type="text" onClick={() => setDockMinimized(false)}>
                展开
              </Button>
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div
                  style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', minWidth: 0, flex: 1 }}
                  onClick={() => setDrawerOpen(true)}
                >
                  <CloudUploadOutlined style={{ color: 'var(--xuri-color-accent)' }} />
                  <span style={{ fontSize: 12, fontWeight: 600 }}>
                    {activeCount > 0
                      ? `传输中心 · ${activeCount} 项上传中`
                      : processingCount > 0
                        ? `传输中心 · ${processingCount} 项后台处理中`
                        : `传输中心 · ${failedCount} 项上传失败`}
                  </span>
                </div>
                <Space size={2}>
                  <Tooltip title="最小化">
                    <Button size="small" type="text" icon={<MinusOutlined />} onClick={() => setDockMinimized(true)} />
                  </Tooltip>
                  <Tooltip title="打开详情">
                    <Button size="small" type="text" icon={<CloseOutlined />} onClick={() => setDockMinimized(true)} />
                  </Tooltip>
                </Space>
              </div>
              {activeCount > 0 && (
                <>
                  <Progress percent={summary.avgPercent} size="small" status={paused ? 'normal' : 'active'} style={{ margin: '6px 0 2px' }} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--bp-text-soft)' }}>
                    <span>
                      {paused
                        ? '已暂停'
                        : summary.totalSpeed > 0
                          ? `${formatBytes(summary.totalSpeed)}/s`
                          : '准备中…'}
                    </span>
                    <span>{summary.maxEta > 0 && !paused ? `约剩 ${Math.ceil(summary.maxEta)}s` : '切页不影响上传'}</span>
                  </div>
                </>
              )}
              {activeCount === 0 && processingCount > 0 && (
                <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 4 }}>
                  文件已上传至服务器正在后台转码处理，可放心切换页面。
                </div>
              )}
              <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                {failedCount > 0 && (
                  <Button size="small" type="link" style={{ paddingInline: 4 }} onClick={() => retryAllFailed()}>
                    重试失败项
                  </Button>
                )}
                <Button size="small" type="primary" ghost onClick={() => setDrawerOpen(true)}>
                  查看队列
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <Drawer
        title="传输中心"
        placement="right"
        size={isMobile ? '100vw' : 480}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        extra={
          <Space size={6}>
            {activeCount > 0 &&
              (paused ? (
                <Button size="small" icon={<PlayCircleOutlined />} onClick={resumeQueue}>
                  继续
                </Button>
              ) : (
                <Button size="small" icon={<PauseCircleOutlined />} onClick={pauseQueue}>
                  暂停
                </Button>
              ))}
            {failedCount > 0 && (
              <Button size="small" icon={<ReloadOutlined />} onClick={retryAllFailed}>
                全部重试
              </Button>
            )}
            {doneCount > 0 && (
              <Button size="small" onClick={clearCompleted}>
                清空已完成
              </Button>
            )}
          </Space>
        }
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 10 }}>
          切换页面不影响上传队列与后台转码；请勿直接关闭浏览器标签页直至上传任务完成。
        </div>
        <Tabs
          size="small"
          activeKey={tab}
          onChange={(k) => setTab(k as typeof tab)}
          items={[
            { key: 'all', label: `全部 (${tasks.length})` },
            { key: 'active', label: `上传 (${activeCount})` },
            { key: 'processing', label: `处理 (${processingCount})` },
            { key: 'failed', label: `异常 (${failedCount})` },
            { key: 'done', label: `完成 (${tasks.filter((t) => t.status === 'done').length})` },
          ]}
        />
        {filteredTasks.length === 0 ? (
          <Empty description="当前分类暂无传输任务" image={Empty.PRESENTED_IMAGE_SIMPLE} />
        ) : (
          <Space orientation="vertical" size={10} style={{ width: '100%' }}>
            {filteredTasks.map(renderTaskRow)}
          </Space>
        )}
      </Drawer>
    </>
  );
}
