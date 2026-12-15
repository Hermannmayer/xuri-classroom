import { appMessage as message } from '../../utils/antdFeedback';
// 题库标签管理：查看全部标签、审核 AI 新建的待确认标签、合并相近标签与改名
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Empty, Input, Popconfirm, Progress, Segmented, Space, Spin, Tag } from 'antd';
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

/** 正在跑的整理任务 id 存在本地，关掉抽屉再打开可以接上 */
const TAG_JOB_KEY = 'sk-repo-tag-organize-job';

export default function RepoTagPanel() {
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<RepoTag[]>([]);
  const [status, setStatus] = useState<StatusFilter>('pending');
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [mergeTo, setMergeTo] = useState<string>();
  const [organizing, setOrganizing] = useState(false);
  const [plan, setPlan] = useState<OrganizePlan>();
  /** 正在跑的整理任务：关掉抽屉再打开也要能接上，所以进度存在这里并持久化到 localStorage */
  const [jobId, setJobId] = useState<string>();
  const [jobProgress, setJobProgress] = useState(0);
  /** 改名的行内编辑：key 是标签 id，value 是输入框里的值 */
  const [renaming, setRenaming] = useState<{ id: string; value: string }>();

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
   * AI 整理：提交后台任务后只记下 jobId，进度靠一个常驻的轮询 effect 推进，
   * 这样关掉抽屉、切走页面都不会丢任务；重新打开时按 jobId 自动接上。
   */
  /** 只要还有任务在跑就不许再点：之前只在「提交的那 0.1 秒」禁用，跑起来后又能点，会不断重置任务 */
  const busy = organizing || Boolean(jobId);

  const organize = async () => {
    if (busy) {
      message.info('已经有一个整理任务在跑，请等它结束或先取消');
      return;
    }
    setOrganizing(true);
    try {
      const created = await post<{ jobId: string }>('/api/repo/tag/organize/propose', {});
      const id = created?.jobId;
      if (!id) {
        message.error('没能创建整理任务');
        return;
      }
      window.localStorage.setItem(TAG_JOB_KEY, id);
      setJobId(id);
      setJobProgress(0);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setOrganizing(false);
    }
  };

  /** 常驻轮询：只要还有 jobId 就每 2 秒问一次，组件卸载不影响任务本身 */
  useEffect(() => {
    if (!jobId) return;
    let alive = true;
    let timer = 0;
    const tick = async () => {
      try {
        const job = await get<{ status?: string; progress?: number; result?: OrganizePlan; error?: string }>(
          '/api/ai/paper/job/' + encodeURIComponent(jobId),
        );
        if (!alive) return;
        setJobProgress(job?.progress ?? 0);
        if (job?.status === 'done') {
          window.localStorage.removeItem(TAG_JOB_KEY);
          setPlan(job.result ?? {});
          setJobId(undefined);
          return;
        }
        if (job?.status === 'failed' || job?.status === 'canceled') {
          window.localStorage.removeItem(TAG_JOB_KEY);
          message.error(job.error || 'AI 整理失败，请稍后重试');
          setJobId(undefined);
          return;
        }
      } catch (e) {
        // 任务过期（服务重启）就放弃这次等待，不弹错打断用户，但必须把状态清掉，
        // 否则按钮会一直以为还有任务在跑而无法再点。
        if (alive) {
          window.localStorage.removeItem(TAG_JOB_KEY);
          setJobId(undefined);
          message.warning('上次的整理任务已失效，可以重新发起');
        }
        return;
      }
      timer = window.setTimeout(() => void tick(), 2000);
    };
    void tick();
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [jobId]);

  /** 打开面板时接回上次没跑完的任务 */
  useEffect(() => {
    const saved = window.localStorage.getItem(TAG_JOB_KEY);
    if (saved) {
      setJobId(saved);
      setJobProgress(0);
    }
  }, []);

  /** 取消：只是不再等这个任务，服务端任务本身会自然结束 */
  const cancelJob = async () => {
    window.localStorage.removeItem(TAG_JOB_KEY);
    setJobId(undefined);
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

        {jobId && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 12 }}
            title={'AI 正在整理标签（' + jobProgress + '%）'}
            description={
              <div>
                <Progress percent={jobProgress} size="small" status="active" style={{ marginBottom: 4 }} />
                <span>可以关掉这个面板去做别的，任务在后台继续；重新打开会接着显示进度。</span>
              </div>
            }
            action={
              <Button size="small" onClick={() => void cancelJob()}>
                取消
              </Button>
            }
          />
        )}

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
          <Button size="small" icon={<RobotOutlined />} loading={busy} disabled={busy} onClick={() => void organize()}>
            {busy ? '整理中' : 'AI 整理'}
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
                  {renaming?.id === row.id ? (
                    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                      <Input
                        size="small"
                        autoFocus
                        style={{ width: 160 }}
                        value={renaming.value}
                        onChange={(event) => setRenaming({ id: row.id, value: event.target.value })}
                        onPressEnter={() => {
                          if (renaming.value.trim()) {
                            void rename(row.id, renaming.value);
                            setRenaming(undefined);
                          }
                        }}
                      />
                      <Button
                        size="small"
                        type="link"
                        onClick={() => {
                          if (renaming.value.trim()) {
                            void rename(row.id, renaming.value);
                            setRenaming(undefined);
                          }
                        }}
                      >
                        保存
                      </Button>
                      <Button size="small" type="link" onClick={() => setRenaming(undefined)}>
                        取消
                      </Button>
                    </span>
                  ) : (
                    <Button size="small" type="link" onClick={() => setRenaming({ id: row.id, value: row.name })}>
                      改名
                    </Button>
                  )}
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
