import { appMessage as message } from '../../utils/antdFeedback';
// 题库标签管理：支持「全局通用 + 按题库独立」双层视图、二级分组、低频碎片治理与 AI 长尾整理
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Progress,
  Segmented,
  Select,
  Space,
  Spin,
  Switch,
  Tag,
} from 'antd';
import { DeleteOutlined, GlobalOutlined, MergeCellsOutlined, RobotOutlined, TagsOutlined } from '@ant-design/icons';
import RepoTagOrganizeModal, { type OrganizePlan } from './RepoTagOrganizeModal';
import { get, getWithPagination, post } from '../../api';

interface RepoTag {
  id: string;
  repoId?: string;
  repoName?: string;
  name: string;
  groupName?: string;
  status: 'approved' | 'pending';
  source?: string;
  useCount?: number;
}

interface RepoOption {
  id: string;
  name?: string;
}

type StatusFilter = 'all' | 'pending' | 'approved';
type ScopeFilter = 'all' | 'global' | 'repo';

const TAG_JOB_KEY = 'sk-repo-tag-organize-job';

export default function RepoTagPanel() {
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<RepoTag[]>([]);
  const [repos, setRepos] = useState<RepoOption[]>([]);
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [selectedRepoId, setSelectedRepoId] = useState<string>();
  const [groupFilter, setGroupFilter] = useState<string>();
  const [lowFreqOnly, setLowFreqOnly] = useState(false);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [organizing, setOrganizing] = useState(false);
  const [plan, setPlan] = useState<OrganizePlan>();
  const [jobId, setJobId] = useState<string>();
  const [jobProgress, setJobProgress] = useState(0);
  const [renaming, setRenaming] = useState<{ id: string; value: string }>();
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupInput, setGroupInput] = useState('');

  useEffect(() => {
    void getWithPagination<RepoOption>('/api/repo/list', { current: 1, pageSize: 200 })
      .then((res) => setRepos(res.data ?? []))
      .catch(() => setRepos([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (status !== 'all') query.set('status', status);
      if (keyword.trim()) query.set('keyword', keyword.trim());
      query.set('scope', scope);
      if (scope === 'repo' && selectedRepoId) query.set('repoId', selectedRepoId);
      if (groupFilter) query.set('groupName', groupFilter);
      if (lowFreqOnly) query.set('maxUseCount', '3');
      const data = await get<RepoTag[]>('/api/repo/tag/list?' + query.toString());
      setRows(Array.isArray(data) ? data : []);
      setSelected([]);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [status, keyword, scope, selectedRepoId, groupFilter, lowFreqOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  const pendingCount = useMemo(() => rows.filter((row) => row.status === 'pending').length, [rows]);
  const groupOptions = useMemo(() => {
    const names = Array.from(new Set(rows.map((r) => r.groupName).filter(Boolean) as string[])).sort();
    return [
      { value: '__ungrouped__', label: '未分组' },
      ...names.map((name) => ({ value: name, label: name })),
    ];
  }, [rows]);

  const selectedRows = useMemo(() => rows.filter((r) => selected.includes(r.id)), [rows, selected]);
  const canDeleteSelectedLowFreq =
    selectedRows.length > 0 && selectedRows.every((r) => (r.useCount ?? 0) <= 3);
  const canPromoteGlobal = selectedRows.some((r) => Boolean(r.repoId));

  const busy = organizing || Boolean(jobId);

  const organize = async () => {
    if (busy) {
      message.info('已经有一个整理任务在跑，请等它结束或先取消');
      return;
    }
    if (scope === 'repo' && !selectedRepoId) {
      message.warning('请先选择一个具体题库再发起该题库的 AI 整理');
      return;
    }
    setOrganizing(true);
    try {
      const targetRepoId = scope === 'repo' ? selectedRepoId : undefined;
      const created = await post<{ jobId: string }>('/api/repo/tag/organize/propose', {
        ...(targetRepoId ? { repoId: targetRepoId } : {}),
      });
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
        if (job?.status === 'done' || job?.status === 'succeeded') {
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
      } catch {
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

  useEffect(() => {
    const saved = window.localStorage.getItem(TAG_JOB_KEY);
    if (saved) {
      setJobId(saved);
      setJobProgress(0);
    }
  }, []);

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

  const saveGroup = async () => {
    if (selected.length === 0) return;
    try {
      await post<void>('/api/repo/tag/group', { ids: selected, groupName: groupInput.trim() || null });
      message.success(groupInput.trim() ? '已设置分组' : '已清除分组');
      setGroupModalOpen(false);
      setGroupInput('');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const promoteGlobal = async (ids: string[]) => {
    if (ids.length === 0) return;
    try {
      const res = await post<{ promoted: number }>('/api/repo/tag/promote-global', { ids });
      message.success('已将 ' + (res?.promoted ?? 0) + ' 个标签提升为全局通用');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const deleteLowFreq = async (ids: string[]) => {
    if (ids.length === 0) return;
    try {
      const res = await post<{ deleted: number }>('/api/repo/tag/delete-low-freq', { ids, maxUseCount: 3 });
      message.success('已清理 ' + (res?.deleted ?? 0) + ' 个低频碎片标签');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const cleanupUnused = async () => {
    try {
      const res = await post<{ deleted: number }>('/api/repo/tag/cleanup-unused', {
        scope,
        ...(scope === 'repo' && selectedRepoId ? { repoId: selectedRepoId } : {}),
      });
      message.success('已重算计数并清理 ' + (res?.deleted ?? 0) + ' 个 0 题空标签');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const singleSelected = selected.length === 1 ? rows.find((r) => r.id === selected[0]) : undefined;

  return (
    <div className="bp-page">
      <div className="bp-card bp-corners" style={{ padding: '18px 20px' }}>
        <div className="bp-title" style={{ marginBottom: 4 }}>标签管理</div>
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 12 }}>
          支持「全局通用标签」与「按题库独立标签」双层隔离：改名、合并、删除仅影响所属作用域；常用题库标签可一键提升为全局通用。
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
            title={'当前筛选下有 ' + pendingCount + ' 个待确认标签'}
            description="确认后 AI 体检才会优先复用这些词；建议先按题库筛选，再跑 AI 长尾整理收敛碎片标签。"
            action={
              <Button size="small" type="primary" onClick={() => void approve(rows.map((row) => row.id))}>
                全部确认
              </Button>
            }
          />
        )}

        <Space wrap style={{ marginBottom: 10 }}>
          <Segmented<ScopeFilter>
            size="small"
            value={scope}
            onChange={(value) => {
              setScope(value);
              if (value !== 'repo') setSelectedRepoId(undefined);
            }}
            options={[
              { value: 'all', label: '全部作用域' },
              { value: 'global', label: '全局通用' },
              { value: 'repo', label: '按题库独立' },
            ]}
          />
          {scope === 'repo' && (
            <Select
              size="small"
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="选择具体题库"
              style={{ width: 220 }}
              value={selectedRepoId}
              onChange={(val) => setSelectedRepoId(val)}
              options={repos.map((r) => ({ value: r.id, label: r.name || r.id }))}
            />
          )}
          <Segmented<StatusFilter>
            size="small"
            value={status}
            onChange={(value) => setStatus(value)}
            options={[
              { value: 'all', label: '全部状态' },
              { value: 'pending', label: '待确认' },
              { value: 'approved', label: '已确认' },
            ]}
          />
          <Select
            size="small"
            allowClear
            placeholder="按分组筛选"
            style={{ width: 150 }}
            value={groupFilter}
            onChange={(val) => setGroupFilter(val)}
            options={groupOptions}
          />
          <span style={{ fontSize: 12, color: 'var(--bp-text-soft)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Switch size="small" checked={lowFreqOnly} onChange={setLowFreqOnly} />
            仅看低频碎片（≤3题）
          </span>
        </Space>

        <Space wrap style={{ marginBottom: 12, width: '100%' }}>
          <Input.Search
            size="small"
            allowClear
            placeholder="搜索标签名"
            style={{ width: 190 }}
            onSearch={(value) => setKeyword(value)}
          />
          <Button size="small" type="primary" icon={<RobotOutlined />} loading={busy} disabled={busy} onClick={() => void organize()}>
            {busy ? '整理中' : scope === 'repo' && selectedRepoId ? 'AI 整理本题库' : 'AI 整理'}
          </Button>
          <Popconfirm
            title="重算使用计数并清理 0 题空标签？"
            description="仅删除没有任何题目引用的空标签，不会修改题目。"
            okText="清理"
            cancelText="取消"
            onConfirm={() => void cleanupUnused()}
          >
            <Button size="small" icon={<DeleteOutlined />}>
              清理 0 题空标签
            </Button>
          </Popconfirm>
          <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>共 {rows.length} 个标签</span>
          {selected.length > 0 && (
            <>
              <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>已选 {selected.length} 个</span>
              <Button size="small" type="primary" onClick={() => void approve(selected)}>
                确认所选
              </Button>
              <Button size="small" icon={<TagsOutlined />} onClick={() => setGroupModalOpen(true)}>
                设为分组
              </Button>
              {canPromoteGlobal && (
                <Popconfirm
                  title={'将所选题库标签提升为「全局通用」？'}
                  description="提升后所有题库均可复用；若全局已有同名标签会自动合并。"
                  okText="提升"
                  cancelText="取消"
                  onConfirm={() => void promoteGlobal(selected)}
                >
                  <Button size="small" icon={<GlobalOutlined />}>
                    提升为全局
                  </Button>
                </Popconfirm>
              )}
              {canDeleteSelectedLowFreq && (
                <Popconfirm
                  title={'清理所选 ' + selected.length + ' 个低频碎片标签？'}
                  description="仅允许清理使用 ≤ 3 题的标签，并同步从对应题目移除。"
                  okText="清理"
                  cancelText="取消"
                  onConfirm={() => void deleteLowFreq(selected)}
                >
                  <Button size="small" danger icon={<DeleteOutlined />}>
                    清理低频所选
                  </Button>
                </Popconfirm>
              )}
              <Button size="small" onClick={() => setSelected([])}>
                取消选择
              </Button>
            </>
          )}
        </Space>

        <Spin spinning={loading}>
          {rows.length === 0 ? (
            <Empty
              description={lowFreqOnly ? '当前没有 ≤ 3 题的低频碎片标签' : '没有符合条件的标签'}
              style={{ padding: '32px 0' }}
            />
          ) : (
            <Space direction="vertical" size={8} style={{ width: '100%' }}>
              {rows.map((row) => {
                const canMergeHere =
                  singleSelected &&
                  singleSelected.id !== row.id &&
                  (!row.repoId || singleSelected.repoId === row.repoId) &&
                  !( !singleSelected.repoId && Boolean(row.repoId) );
                return (
                  <div
                    key={row.id}
                    className="bp-card"
                    style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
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
                    <Tag color={row.repoId ? 'cyan' : 'geekblue'} style={{ marginInlineEnd: 0 }}>
                      {row.repoId ? row.repoName || '题库专属' : '全局通用'}
                    </Tag>
                    {row.groupName && (
                      <Tag color="purple" style={{ marginInlineEnd: 0 }}>
                        {row.groupName}
                      </Tag>
                    )}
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
                    {canMergeHere && (
                      <Popconfirm
                        title={'把「' + singleSelected.name + '」合并到「' + row.name + '」？'}
                        description="被合并标签下的题目会改用目标标签名（仅影响所属作用域）。"
                        okText="合并"
                        cancelText="取消"
                        onConfirm={() => void merge(singleSelected.id, row.id)}
                      >
                        <Button size="small" type="link" icon={<MergeCellsOutlined />}>
                          合并到此处
                        </Button>
                      </Popconfirm>
                    )}
                  </div>
                );
              })}
            </Space>
          )}
        </Spin>
      </div>

      <Modal
        open={groupModalOpen}
        title="批量设置标签分组"
        okText="保存"
        cancelText="取消"
        onOk={() => void saveGroup()}
        onCancel={() => setGroupModalOpen(false)}
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 8 }}>
          为已选的 {selected.length} 个标签设置二级大类名称（留空保存可清除分组）：
        </div>
        <Input
          placeholder="例如：安全与急救、基础护理、职业道德"
          maxLength={32}
          value={groupInput}
          onChange={(e) => setGroupInput(e.target.value)}
          onPressEnter={() => void saveGroup()}
        />
      </Modal>

      <RepoTagOrganizeModal
        plan={plan}
        onApply={(next) => void applyPlan(next)}
        onClose={() => setPlan(undefined)}
      />
    </div>
  );
}
