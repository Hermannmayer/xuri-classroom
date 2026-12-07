import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { Button, Empty, Segmented, Space, Spin, Tag, message } from 'antd';
import { DatabaseOutlined, FileTextOutlined, FolderOpenOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { get } from '../../api/request';
import { fileUrl } from '../../api/file';

/** 我上传过的文件（含答卷附件），后端 /api/file/mine 只返回本人的 */
interface MyUpload {
  id: string;
  originalName?: string;
  fileSize?: number;
  createAt?: string;
  answererName?: string;
  origin?: string;
}

/** 学员端「我的资料」：按班级展示老师分配的考试、题库与文件 */
type ResourceType = 'project' | 'repo' | 'file';

interface MyResource {
  id: string;
  classId: string;
  className?: string;
  resourceType: ResourceType;
  resourceId: string;
  resourceName?: string;
  fileSize?: number;
  fileMimeType?: string;
  effectiveStatus?: string;
  status?: number;
  startAt?: string;
  endAt?: string;
}

const STATUS_TEXT: Record<string, { label: string; color: string }> = {
  OPEN: { label: '进行中', color: 'green' },
  NOT_STARTED: { label: '未开始', color: 'blue' },
  ENDED: { label: '已结束', color: 'default' },
  CLOSED: { label: '已关闭', color: 'red' },
};

const TYPE_META: Record<ResourceType, { label: string; icon: ReactElement }> = {
  project: { label: '考试', icon: <FileTextOutlined /> },
  repo: { label: '题库', icon: <DatabaseOutlined /> },
  file: { label: '资料', icon: <FolderOpenOutlined /> },
};

function formatBytes(size?: number) {
  if (!size) return '';
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  return (size / 1024 / 1024).toFixed(1) + ' MB';
}

function formatRange(start?: string, end?: string) {
  if (!start && !end) return '不限时间';
  const fmt = (value?: string) => (value ? value.replace('T', ' ').slice(0, 16) : '');
  if (start && end) return fmt(start) + ' ~ ' + fmt(end);
  return start ? fmt(start) + ' 起' : '至 ' + fmt(end);
}

function statusOf(item: MyResource) {
  return STATUS_TEXT[item.effectiveStatus || ''] || { label: '可查看', color: 'default' };
}

/** 学员端「我的资料」页：只看当前开放中的资源可点，其余展示状态 */
export default function MyResources() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<MyResource[]>([]);
  const [type, setType] = useState<'all' | ResourceType>('all');
  const [uploads, setUploads] = useState<MyUpload[]>([]);
  const [uploadsLoading, setUploadsLoading] = useState(false);

  // 我上传过的文件：学员交作业的附件、老师找回自己传过的资料，都在这里
  useEffect(() => {
    let cancelled = false;
    setUploadsLoading(true);
    get<MyUpload[]>('/api/file/mine')
      .then((data) => {
        if (!cancelled) setUploads(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setUploads([]);
      })
      .finally(() => {
        if (!cancelled) setUploadsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    get<MyResource[]>('/api/teaching/classes/my-resources')
      .then((data) => {
        if (!cancelled) setRows(Array.isArray(data) ? data : []);
      })
      .catch((e: Error) => {
        if (!cancelled) message.error(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const counts = useMemo(() => {
    const result = { all: rows.length, project: 0, repo: 0, file: 0 };
    rows.forEach((row) => {
      if (row.resourceType in result) result[row.resourceType] += 1;
    });
    return result;
  }, [rows]);

  const visible = useMemo(
    () => (type === 'all' ? rows : rows.filter((row) => row.resourceType === type)),
    [rows, type],
  );

  const open = (item: MyResource) => {
    const enabled = (item.effectiveStatus || 'OPEN') === 'OPEN';
    if (!enabled) {
      message.info('当前不在开放时间内');
      return;
    }
    if (item.resourceType === 'project') navigate('/project/' + item.resourceId);
    else if (item.resourceType === 'repo') navigate('/repo/index?category=' + encodeURIComponent(item.resourceName || ''));
    else window.open(fileUrl(item.resourceId), '_blank', 'noopener');
  };

  return (
    <div className="bp-page">
      <div className="bp-card bp-corners" style={{ padding: '18px 20px' }}>
        <div className="bp-title" style={{ marginBottom: 4 }}>我的资料</div>
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 14 }}>
          班主任分配给本班的考试、题库与文件；只有开放中的才能进入
        </div>
        {/* 我上传过的文件：学员回看自己交过的作业附件，老师找回自己传过的资料 */}
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
            我上传过的文件 {uploads.length > 0 ? '(' + uploads.length + ')' : ''}
          </div>
          <Spin spinning={uploadsLoading}>
            {uploads.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', padding: '10px 0' }}>
                还没有上传过文件。答题时提交的附件会自动出现在这里。
              </div>
            ) : (
              <Space direction="vertical" size={8} style={{ width: '100%' }}>
                {uploads.slice(0, 20).map((file) => (
                  <div
                    key={file.id}
                    className="bp-card"
                    style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10 }}
                  >
                    <FileTextOutlined style={{ color: 'var(--bp-accent, #1f6feb)' }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {file.originalName || '(未命名)'}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 2 }}>
                        {[file.createAt, formatBytes(file.fileSize), file.answererName]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <Button size="small" onClick={() => window.open(fileUrl(file.id), '_blank', 'noopener')}>
                      下载
                    </Button>
                  </div>
                ))}
              </Space>
            )}
          </Spin>
        </div>
        <Segmented
          value={type}
          onChange={(value) => setType(value as 'all' | ResourceType)}
          options={[
            { value: 'all', label: '全部 ' + counts.all },
            { value: 'project', label: '考试 ' + counts.project },
            { value: 'repo', label: '题库 ' + counts.repo },
            { value: 'file', label: '资料 ' + counts.file },
          ]}
          style={{ marginBottom: 14 }}
        />
        <Spin spinning={loading}>
          {visible.length === 0 && !loading ? (
            <Empty
              description={type === 'all' ? '老师还没有给本班分配资料' : '这一类还没有分配内容'}
              style={{ padding: '40px 0' }}
            />
          ) : (
            <Space direction="vertical" size={10} style={{ width: '100%' }}>
              {visible.map((item) => {
                const meta = TYPE_META[item.resourceType] || TYPE_META.file;
                const status = statusOf(item);
                const enabled = (item.effectiveStatus || 'OPEN') === 'OPEN';
                return (
                  <div
                    key={item.id}
                    className="bp-card"
                    style={{
                      padding: '12px 14px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      opacity: enabled ? 1 : 0.6,
                    }}
                  >
                    <span style={{ fontSize: 18, color: 'var(--bp-accent, #1f6feb)' }}>{meta.icon}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{item.resourceName || '未命名'}</span>
                        <Tag color={status.color}>{status.label}</Tag>
                        <Tag>{meta.label}</Tag>
                        {item.className ? <Tag color="blue">{item.className}</Tag> : null}
                        {item.resourceType === 'file' && item.fileSize ? (
                          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{formatBytes(item.fileSize)}</span>
                        ) : null}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 4 }}>
                        {formatRange(item.startAt, item.endAt)}
                      </div>
                    </div>
                    <Button size="small" type={enabled ? 'primary' : 'default'} disabled={!enabled} onClick={() => open(item)}>
                      {item.resourceType === 'file' ? '打开' : '进入'}
                    </Button>
                  </div>
                );
              })}
            </Space>
          )}
        </Spin>
      </div>
    </div>
  );
}
