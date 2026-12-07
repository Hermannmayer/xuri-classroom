import { useEffect, useMemo, useState } from 'react';
import { Empty, Progress, Spin, Table, message } from 'antd';
import { get } from '../../api/request';

/** 存储占用看板：文件总量、按来源、按目录的前 20 名 */
interface StatRow {
  key?: string;
  name?: string;
  bytes: number;
  count: number;
}

interface StorageStat {
  totalBytes: number;
  fileCount: number;
  byOrigin: StatRow[];
  byFolder: StatRow[];
}

function formatBytes(bytes?: number) {
  const size = Number(bytes) || 0;
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB';
  return (size / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

function folderName(row: StatRow) {
  if (!row.key) return '未分类';
  return row.name || '目录 ' + String(row.key).slice(-6);
}

/** 存储占用看板页：只读统计，数据来自 GET /api/file/storage */
export default function StorageStatPage() {
  const [loading, setLoading] = useState(false);
  const [stat, setStat] = useState<StorageStat>();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    get<StorageStat>('/api/file/storage')
      .then((data) => {
        if (!cancelled) setStat(data || undefined);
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

  const total = Number(stat?.totalBytes) || 0;
  const origins = useMemo(() => stat?.byOrigin || [], [stat]);
  const folders = useMemo(() => stat?.byFolder || [], [stat]);

  return (
    <div className="bp-page">
      <div className="bp-card bp-corners" style={{ padding: '18px 20px', marginBottom: 12 }}>
        <div className="bp-title">存储占用</div>
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 12 }}>
          只统计未删除文件；回收站里的文件不占这里
        </div>
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 26, fontWeight: 700 }}>{formatBytes(total)}</div>
            <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>总占用</div>
          </div>
          <div>
            <div style={{ fontSize: 26, fontWeight: 700 }}>{stat?.fileCount ?? 0}</div>
            <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>文件数</div>
          </div>
        </div>
      </div>

      <div className="bp-card bp-corners" style={{ padding: '18px 20px', marginBottom: 12 }}>
        <div className="bp-title" style={{ marginBottom: 12 }}>按来源</div>
        <Spin spinning={loading}>
          {origins.length === 0 ? (
            <Empty description="暂无数据" />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {origins.map((row) => {
                const percent = total > 0 ? Math.round((Number(row.bytes) / total) * 100) : 0;
                return (
                  <div key={row.key || row.name}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                      <span>{row.name || row.key || '其他'}</span>
                      <span style={{ color: 'var(--bp-text-soft)' }}>
                        {formatBytes(row.bytes)} · {row.count} 个
                      </span>
                    </div>
                    <Progress percent={percent} size="small" showInfo={false} strokeColor="var(--bp-accent, #1f6feb)" />
                  </div>
                );
              })}
            </div>
          )}
        </Spin>
      </div>

      <div className="bp-card bp-corners" style={{ padding: '18px 20px' }}>
        <div className="bp-title" style={{ marginBottom: 12 }}>按目录（前 20）</div>
        <Table<StatRow>
          size="small"
          rowKey={(row) => String(row.key || row.name)}
          loading={loading}
          dataSource={folders}
          pagination={false}
          columns={[
            { title: '目录', dataIndex: 'key', render: (_value, row) => folderName(row) },
            {
              title: '占用',
              dataIndex: 'bytes',
              width: 140,
              render: (value: number) => formatBytes(value),
            },
            { title: '文件数', dataIndex: 'count', width: 100 },
            {
              title: '占比',
              width: 160,
              render: (_value, row) => (
                <Progress
                  percent={total > 0 ? Math.round((Number(row.bytes) / total) * 100) : 0}
                  size="small"
                />
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}
