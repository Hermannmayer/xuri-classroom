// 题库标签管理：查看全部标签、审核 AI 新建的待确认标签、合并相近标签与改名
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Empty, Input, Popconfirm, Segmented, Space, Spin, Tag, message } from 'antd';
import { MergeCellsOutlined, RobotOutlined } from '@ant-design/icons';
import RepoTagOrganizeModal, { type OrganizePlan } from './RepoTagOrganizeModal';
import { get, post } from '../../api';

interface RepoTag {
  id: string;
  repoId?: string;
  name: string;
  status: 'approved' | 'pending';
  source?: string;
  useCount?: number;
}

type StatusFilter = 'all' | 'pending' | 'approved';

export default function RepoTagPanel() {
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<RepoTag[]>([]);
  const [status, setStatus] = useState<StatusFilter>('pending');
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [mergeTo, setMergeTo] = useState<string>();
  const [organizing, setOrganizing] = useState(false);
  const [plan, setPlan] = useState<OrganizePlan>();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (status !== 'all') query.set('status', status);
      if (keyword.trim()) query.set('keyword', keyword.trim());
      const data = await get<RepoTag[]>('/api/repo/tag/list?' + query.toString());
      setRows(Array.isArray(data) ? data : []);
      setSelected([]);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [status, keyword]);

  useEffect(() => {
    void load();
  }, [load]);

  const pendingCount = useMemo(() => rows.filter((row) => row.status === 'pending').length, [rows]);

  /**
   * AI 整理：先提交后台任务，再轮询结果。
   * 模型整理上百个标签要一分多钟，同步等待会卡死页面、超时也拿不到可读错误。
   */
  const organize = async () => {
    setOrganizing(true);
    try {
      const created = await post<{ jobId: string }>('/api/repo/tag/organize/propose', {});
      const jobId = created?.jobId;
      if (!jobId) {
        message.error('没能创建整理任务');
        return;
      }
      for (let attempt = 0; attempt < 120; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const job = await get<{
          status?: string;
          progress?: number;
          result?: OrganizePlan;
          error?: string;
        }>('/api/ai/paper/job/' + encodeURIComponent(jobId));
        if (job?.status === 'done') {
          setPlan(job.result ?? {});
          return;
        }
        if (job?.status === 'failed' || job?.status === 'canceled') {
          message.error(job.error || 'AI 整理失败，请稍后重试');
          return;
        }
      }
      message.warning('整理耗时较长，请稍后再点一次「AI 整理」查看');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setOrganizing(false);
    }
  };

  const applyPlan = async (next: OrganizePlan) => {
    try {
      const result = await post<{ affectedQuestions: number }>('/api/repo/tag/organize/apply', next);
      message.success('已同步，更新了 ' + (result?.affectedQuestions ?? 0) + ' 道题');
      setPlan(undefined);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const approve = async (ids: string[]) => {
    if (ids.length === 0) return;
    try {
      await post<void>('/api/repo/tag/approve', { ids });
      message.success('已确认 ' + ids.length + ' 个标签');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const merge = async (fromId: string, toId: string) => {
    try {
      const result = await post<{ movedQuestions: number }>('/api/repo/tag/merge', { fromId, toId });
      message.success('已合并，更新了 ' + (result?.movedQuestions ?? 0) + ' 道题');
      setMergeTo(undefined);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const rename = async (id: string, name: string) => {
    if (!name.trim()) return;
    try {
      await post<void>('/api/repo/tag/rename', { id, name: name.trim() });
      message.success('已改名');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  return (
    <div className="bp-page">
      <div className="bp-card bp-corners" style={{ padding: '18px 20px' }}>
        <div className="bp-title" style={{ marginBottom: 4 }}>标签管理</div>
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 12 }}>
          AI 体检新建的标签先进「待确认」，确认后才会成为体检时的候选词；相近的标签可以合并，题目会一起改过来。
        </div>

        {pendingCount > 0 && status === 'pending' && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            title={'有 ' + pendingCount + ' 个待确认标签'}
            description="确认后 AI 才会复用这些词；不确认则一直不进候选池，避免同义标签越积越多。"
            action={
              <Button size="small" type="primary" onClick={() => void approve(rows.map((row) => row.id))}>
                全部确认
              </Button>
            }
          />
        )}

        <Space wrap style={{ marginBottom: 12 }}>
          <Segmented<StatusFilter>
            size="small"
            value={status}
            onChange={(value) => setStatus(value)}
            options={[
              { value: 'pending', label: '待确认' },
              { value: 'approved', label: '已确认' },
              { value: 'all', label: '全部' },
            ]}
          />
          <Input.Search
            allowClear
            placeholder="搜索标签"
            style={{ width: 200 }}
            onSearch={(value) => setKeyword(value)}
          />
          <Button size="small" icon={<RobotOutlined />} loading={organizing} onClick={() => void organize()}>
            AI 整理
          </Button>
          {selected.length > 0 && (
            <>
              <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>已选 {selected.length} 个</span>
              <Button size="small" type="primary" onClick={() => void approve(selected)}>
                确认所选
              </Button>
              <Button size="small" onClick={() => setSelected([])}>
                取消选择
              </Button>
            </>
          )}
        </Space>

        <Spin spinning={loading}>
          {rows.length === 0 ? (
            <Empty
              description={status === 'pending' ? '没有待确认的标签' : '还没有标签'}
              style={{ padding: '32px 0' }}
            />
          ) : (
            <Space direction="vertical" size={8} style={{ width: '100%' }}>
              {rows.map((row) => (
                <div
                  key={row.id}
                  className="bp-card"
                  style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10 }}
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(row.id)}
                    onChange={(event) => {
                      setSelected((prev) =>
                        event.target.checked ? [...prev, row.id] : prev.filter((id) => id !== row.id),
                      );
                    }}
                  />
                  <Tag color={row.status === 'pending' ? 'orange' : 'blue'} style={{ marginInlineEnd: 0 }}>
                    {row.status === 'pending' ? '待确认' : '已确认'}
                  </Tag>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{row.name}</span>
                  <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{row.useCount ?? 0} 道题在用</span>
                  <div style={{ flex: 1 }} />
                  <Button
                    size="small"
                    type="link"
                    onClick={() => {
                      const next = window.prompt('新的标签名', row.name);
                      if (next) void rename(row.id, next);
                    }}
                  >
                    改名
                  </Button>
                  {row.status === 'pending' && (
                    <Button size="small" type="link" onClick={() => void approve([row.id])}>
                      确认
                    </Button>
                  )}
                  {selected.length > 0 && selected.includes(row.id) && mergeTo === row.id && (
                    <span style={{ fontSize: 11, color: 'var(--bp-orange)' }}>选另一个标签作为目标</span>
                  )}
                  {selected.length === 1 && selected[0] !== row.id && (
                    <Popconfirm
                      title={'把「' + (rows.find((r) => r.id === selected[0])?.name ?? '') + '」合并到「' + row.name + '」？'}
                      description="被合并标签下的题目会改用目标标签名。"
                      okText="合并"
                      cancelText="取消"
                      onConfirm={() => void merge(selected[0], row.id)}
                    >
                      <Button size="small" type="link" icon={<MergeCellsOutlined />}>
                        合并到此处
                      </Button>
                    </Popconfirm>
                  )}
                </div>
              ))}
            </Space>
          )}
        </Spin>
      </div>

      <RepoTagOrganizeModal
        plan={plan}
        onApply={(next) => void applyPlan(next)}
        onClose={() => setPlan(undefined)}
      />
    </div>
  );
}
