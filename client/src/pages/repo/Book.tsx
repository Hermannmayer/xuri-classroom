import { appMessage as message } from '../../utils/antdFeedback';
import BackButton from '../../components/BackButton';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Key } from 'react';
import { Button, Checkbox, DatePicker, Empty, Form, Input, Modal, Pagination, Popconfirm, Segmented, Select, Space, Table, Tag, Typography } from 'antd';
import {
  DeleteOutlined,
  FilterOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  StarFilled,
  StarOutlined,
} from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { useNavigate, useSearchParams } from 'react-router-dom';
import LinkAction from '../../components/LinkAction';
import TableScrollRegion from '../../components/TableScrollRegion';
import { getWithPagination, post } from '../../api';
import { can, loadAuthorities } from '../../auth/permissions';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import { pager, TABLE_COMPONENTS } from '../../components/DataTable';

const { RangePicker } = DatePicker;




export interface UserBookView {
  id: string;
  templateId?: string;
  name?: string;
  wrongTimes?: number;
  correctTimes?: number;
  note?: string;
  status?: number;
  type?: number;

  projectId?: string;
  repoId?: string;
  createAt?: string;

  updateAt?: string;
  qscore?: number;

  available?: boolean;

  unavailableReason?: string;
}


export const BOOK_STATUS_MASTERED = 1;
export const BOOK_STATUS_FOCUS = 2;


export const BOOK_TYPE_WRONG = 1;
export const BOOK_TYPE_FAVORITE = 2;





export interface BookFilter {
  type?: number;
  name?: string;

  wrongTimesMin?: number;

  status?: number;
  unmasteredOnly?: boolean;

  startDate?: string;
  endDate?: string;

  note?: string;

  projectId?: string;
  repoId?: string;
}

/** 列表接口参数（未设置的项交给 request 的 qs 丢弃） */
export function bookListParams(filter: BookFilter): Record<string, unknown> {
  return {
    type: filter.type,
    name: filter.name || undefined,
    startDate: filter.startDate,
    endDate: filter.endDate,
    wrongTimesMin: filter.wrongTimesMin,
    status: filter.status,
    projectId: filter.projectId || undefined,
    repoId: filter.repoId || undefined,
  };
}

/** 这几个条件需要前端兜底过滤：wrongTimesMin / status / unmasteredOnly / projectId / repoId / note */
export function bookNeedsClientFilter(filter: BookFilter): boolean {
  return (
    filter.wrongTimesMin != null ||
    filter.status != null ||
    Boolean(filter.unmasteredOnly) ||
    Boolean(filter.note) ||
    Boolean(filter.projectId) ||
    Boolean(filter.repoId)
  );
}

/** 前端兜底过滤：与后端 SQL 的 ge(wrongTimes) / eq(status) / eq(projectId) / eq(repoId) / like(note) 语义一致 */
export function bookRowMatches(row: UserBookView, filter: BookFilter): boolean {
  if (filter.wrongTimesMin != null && (row.wrongTimes ?? 0) < filter.wrongTimesMin) return false;
  if (filter.unmasteredOnly && (row.status ?? 0) === BOOK_STATUS_MASTERED) return false;
  if (filter.status != null && (row.status ?? 0) !== filter.status) return false;
  if (filter.projectId && (row.projectId ?? '') !== filter.projectId) return false;
  if (filter.repoId && (row.repoId ?? '') !== filter.repoId) return false;
  const needle = filter.note?.trim().toLowerCase();
  if (needle && !(row.note ?? '').toLowerCase().includes(needle)) return false;
  return true;
}

/** 从 URL 还原筛选条件（练习页用） */
export function bookFilterFromParams(params: URLSearchParams): BookFilter {
  const num = (key: string) => {
    const raw = params.get(key);
    if (raw === null || raw === '') return undefined;
    const value = Number(raw);
    return Number.isFinite(value) ? value : undefined;
  };
  return {
    type: num('type'),
    wrongTimesMin: num('wrongTimesMin'),
    status: num('status'),
    unmasteredOnly: params.get('unmasteredOnly') === '1' || undefined,
    name: params.get('name') || undefined,
    note: params.get('note') || undefined,
    startDate: params.get('startDate') || undefined,
    endDate: params.get('endDate') || undefined,
    projectId: params.get('projectId') || undefined,
    repoId: params.get('repoId') || undefined,
  };
}

/** 筛选条件 → 练习页查询串 */
export function bookQueryString(filter: BookFilter, scope: 'filter' | 'all' | 'project' = 'filter'): string {
  const params = new URLSearchParams();
  params.set('scope', scope);
  if (scope === 'all') return params.toString();
  if (filter.type != null) params.set('type', String(filter.type));
  if (filter.wrongTimesMin != null) params.set('wrongTimesMin', String(filter.wrongTimesMin));
  if (filter.status != null) params.set('status', String(filter.status));
  if (filter.unmasteredOnly) params.set('unmasteredOnly', '1');
  if (filter.name) params.set('name', filter.name);
  if (filter.note) params.set('note', filter.note);
  if (filter.startDate) params.set('startDate', filter.startDate);
  if (filter.endDate) params.set('endDate', filter.endDate);
  if (filter.projectId) params.set('projectId', filter.projectId);
  if (filter.repoId) params.set('repoId', filter.repoId);
  return params.toString();
}






export interface ProjectOption {
  id: string;
  name: string;
  mode?: string;
}

export async function loadProjectOptions(): Promise<ProjectOption[]> {
  try {
    const res = await getWithPagination<{ id: string; name?: string; mode?: string }>('/api/project/list', {
      current: 1,
      pageSize: 200,
      flat: true,
    });
    return res.data
      .filter((project) => Boolean(project.name))
      .map((project) => ({ id: project.id, name: project.name as string, mode: project.mode }));
  } catch {
    return [];
  }
}

type TypeFilter = 'all' | 'wrong' | 'favorite';
type MasteryFilter = 'unmastered' | 'all' | 'focus' | 'mastered';
type RangePreset = 'all' | '7d' | '30d' | 'custom';

/** 预设时间窗 → 后端要的日期区间 */
function presetRange(preset: RangePreset): { startDate?: string; endDate?: string } {
  if (preset === '7d') {
    return { startDate: dayjs().subtract(6, 'day').format('YYYY-MM-DD'), endDate: dayjs().add(1, 'day').format('YYYY-MM-DD') };
  }
  if (preset === '30d') {
    return { startDate: dayjs().subtract(29, 'day').format('YYYY-MM-DD'), endDate: dayjs().add(1, 'day').format('YYYY-MM-DD') };
  }
  return {};
}

export default function RepoBook() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [canRepoList, setCanRepoList] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);

  useEffect(() => {
    void loadAuthorities().then((list) => {
      setCanRepoList(can(list ?? [], PERMISSION_CODES.repoList));
    });
  }, []);
  const [searchParams] = useSearchParams();
  const typeParam = searchParams.get('type');
  const initialType: TypeFilter = typeParam === '1' ? 'wrong' : typeParam === '2' ? 'favorite' : 'all';

  const [rows, setRows] = useState<UserBookView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);


  const [typeFilter, setTypeFilter] = useState<TypeFilter>(initialType);
  const [timesMin, setTimesMin] = useState(0);
  const [rangePreset, setRangePreset] = useState<RangePreset>('all');
  const [customRange, setCustomRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [masteryFilter, setMasteryFilter] = useState<MasteryFilter>('unmastered');
  const [nameKeyword, setNameKeyword] = useState('');
  const [noteKeyword, setNoteKeyword] = useState('');


  const projectParam = searchParams.get('projectId') || '';
  const nameParam = searchParams.get('projectName') || '';
  const repoParam = searchParams.get('repoId') || '';
  const [projectId, setProjectId] = useState<string | undefined>(projectParam || undefined);
  const [projectName, setProjectName] = useState<string | undefined>(nameParam || undefined);
  const [repoId, setRepoId] = useState<string | undefined>(repoParam || undefined);

  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const projectNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const project of projects) map[project.id] = project.name;
    return map;
  }, [projects]);


  useEffect(() => {
    setProjectId(projectParam || undefined);
    setProjectName(nameParam || undefined);
    setRepoId(repoParam || undefined);
  }, [projectParam, nameParam, repoParam]);


  useEffect(() => {
    setTypeFilter(typeParam === '1' ? 'wrong' : typeParam === '2' ? 'favorite' : 'all');
    setPage(1);
  }, [typeParam]);


  useEffect(() => {
    let alive = true;
    void loadProjectOptions().then((list) => {
      if (alive && list.length) setProjects(list);
    });
    return () => {
      alive = false;
    };
  }, []);


  const [selectedKeys, setSelectedKeys] = useState<Key[]>([]);

  const [editing, setEditing] = useState<UserBookView | null>(null);

  const [noteSaving, setNoteSaving] = useState(false);
  const [editForm] = Form.useForm<{ note?: string }>();

  const filter = useMemo<BookFilter>(() => {
    const type =
      typeFilter === 'wrong' ? BOOK_TYPE_WRONG : typeFilter === 'favorite' ? BOOK_TYPE_FAVORITE : undefined;
    const custom =
      rangePreset === 'custom' && customRange?.[0] && customRange?.[1]
        ? {
            startDate: customRange[0].format('YYYY-MM-DD'),
            endDate: customRange[1].add(1, 'day').format('YYYY-MM-DD'),
          }
        : undefined;
    return {
      type,
      wrongTimesMin: timesMin || undefined,
      status:
        masteryFilter === 'focus'
          ? BOOK_STATUS_FOCUS
          : masteryFilter === 'mastered'
            ? BOOK_STATUS_MASTERED
            : undefined,
      unmasteredOnly: masteryFilter === 'unmastered' || undefined,
      name: nameKeyword.trim() || undefined,
      note: noteKeyword.trim() || undefined,
      projectId,
      repoId,
      ...(custom ?? presetRange(rangePreset)),
    };
  }, [typeFilter, timesMin, masteryFilter, nameKeyword, noteKeyword, rangePreset, customRange, projectId, repoId]);


  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++requestSeq.current;
    setLoading(true);
    try {
      const clientFilter = bookNeedsClientFilter(filter);
      const res = await getWithPagination<UserBookView>('/api/repo/book/list', {
        current: clientFilter ? 1 : page,
        pageSize: clientFilter ? -1 : pageSize,
        ...bookListParams(filter),
      });
      if (ticket !== requestSeq.current) return;
      if (!clientFilter) {
        setRows(res.data);
        setTotal(res.total);
        return;
      }
      const matched = res.data.filter((row) => bookRowMatches(row, filter));
      const start = (page - 1) * pageSize;
      setTotal(matched.length);
      setRows(matched.slice(start, start + pageSize));
    } catch (e) {
      if (ticket === requestSeq.current) message.error((e as Error).message);
    } finally {
      if (ticket === requestSeq.current) setLoading(false);
    }
  }, [filter, page, pageSize]);

  const prevFilterRef = useRef(filter);

  useEffect(() => {
    if (prevFilterRef.current !== filter) {
      prevFilterRef.current = filter;
      setSelectedKeys([]);
      if (page !== 1) {
        setPage(1);
        return;
      }
    }
    void load();
  }, [filter, page, load]);


  useEffect(() => {
    if (editing) {
      editForm.setFieldsValue({ note: editing.note || '' });
    }
  }, [editing, editForm]);

  const submitEdit = async () => {
    if (!editing || noteSaving) return;
    let note: string | undefined;
    try {
      const values = await editForm.validateFields();
      note = values.note;
    } catch {
      return;
    }
    setNoteSaving(true);
    try {
      await post('/api/repo/book/update', { id: editing.id, note: note ?? '' });
      message.success('笔记已保存');
      setEditing(null);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setNoteSaving(false);
    }
  };

  /** 行内星标：重点 ↔ 普通 */
  const toggleFocus = async (row: UserBookView) => {
    const next = (row.status ?? 0) === BOOK_STATUS_FOCUS ? 0 : BOOK_STATUS_FOCUS;
    try {
      await post('/api/repo/book/update', { id: row.id, status: next });
      message.success(next === BOOK_STATUS_FOCUS ? '已标为重点' : '已取消重点');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  /** 批量改状态 */
  const batchStatus = async (status: number) => {
    const ids = selectedKeys.map(String);
    if (!ids.length) return;
    setBusy(true);
    let done = 0;
    try {
      for (const id of ids) {
        try {
          await post('/api/repo/book/update', { id, status });
          done += 1;
        } catch {
          // 单条失败继续，最后统一提示
        }
      }
      if (done === ids.length) {
        message.success(status === BOOK_STATUS_FOCUS ? `已标为重点 ${done} 条` : `已取消重点 ${done} 条`);
      } else {
        message.warning(`完成 ${done} / ${ids.length} 条，其余失败请重试`);
      }
      setSelectedKeys([]);
      await load();
    } finally {
      setBusy(false);
    }
  };

  /** 批量删除：POST /api/repo/book/delete，body { ids } （后端 in(ids) + 限本人） */
  const batchDelete = async () => {
    const ids = selectedKeys.map(String);
    if (!ids.length) return;
    setBusy(true);
    try {
      await post('/api/repo/book/delete', { ids });
      message.success(`已删除 ${ids.length} 条错题记录`);
      setSelectedKeys([]);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  /** 单条移除，复用批量接口（ids 只放一个） */
  const removeOne = async (row: UserBookView) => {
    try {
      await post('/api/repo/book/delete', { ids: [row.id] });
      message.success('已从错题本移除');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  /** 一键清理当前页中已失效（原题已彻底删除）的记录 */
  const unavailableIds = useMemo(() => rows.filter((r) => r.available === false).map((r) => r.id), [rows]);
  const cleanUnavailable = async () => {
    if (!unavailableIds.length) return;
    setBusy(true);
    try {
      await post('/api/repo/book/delete', { ids: unavailableIds });
      message.success(`已清理 ${unavailableIds.length} 条失效记录`);
      setSelectedKeys((prev) => prev.filter((k) => !unavailableIds.includes(String(k))));
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const startPractice = (scope: 'filter' | 'all') => {

    const practiceScope = scope === 'all' ? 'all' : projectId ? 'project' : 'filter';
    const query = bookQueryString(filter, practiceScope);

    const extra =
      practiceScope !== 'all' && projectId && projectName ? `&projectName=${encodeURIComponent(projectName)}` : '';
    navigate(`/repo/book/practice?${query}${extra}`);
  };
  const practiceOne = (row: UserBookView) => {
    if (row.available === false) {

      message.warning(row.unavailableReason || '这道题现在打不开');
      return;
    }
    navigate(`/repo/book/practice?scope=filter&ids=${encodeURIComponent(row.id)}`);
  };


  const projectLabel = (id?: string) => {
    if (!id) return '题库/历史';
    if (projectNames[id]) return projectNames[id];
    if (projectName && id === projectId) return projectName;
    return `考试 ${id.slice(0, 6)}`;
  };

  const clearProject = () => {
    setProjectId(undefined);
    setProjectName(undefined);
  };

  const hasFilter = Boolean(
    filter.type != null ||
      filter.wrongTimesMin != null ||
      filter.status != null ||
      filter.unmasteredOnly ||
      filter.name ||
      filter.note ||
      filter.startDate ||
      filter.endDate ||
      filter.projectId ||
      filter.repoId,
  );

  const isFocus = (row: UserBookView) => (row.status ?? 0) === BOOK_STATUS_FOCUS;
  const statusTag = (row: UserBookView) => {
    const status = row.status ?? 0;
    if (status === BOOK_STATUS_FOCUS) return <Tag color="orange">重点</Tag>;
    if (status === BOOK_STATUS_MASTERED) return <Tag color="blue">已掌握</Tag>;
    return <Tag>未标记</Tag>;
  };

  return (
    <>
      {isMobile && canRepoList && (
        <div style={{ marginBottom: 12 }}>
          <Segmented
            block
            value="book"
            onChange={(val) => {
              if (val === 'list') navigate('/repo/index');
            }}
            options={[
              { label: '题库中心', value: 'list' },
              { label: '练习册', value: 'book' },
            ]}
          />
        </div>
      )}
      <div
        style={{
          marginBottom: 18,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <BackButton to="/repo/index" label="返回题库" style={{ marginBottom: 4 }} />
        <div>
          <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>PRACTICE BOOK / 练习册</div>
          <h2 className="bp-title" style={{ fontSize: 18, margin: '6px 0 0', letterSpacing: '0.06em' }}>
            练习册（错题与收藏）
          </h2>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 4 }}>
            练习时做错或收藏的题会收进这里；可以直接开练，也可以标重点、写笔记。
            {projectId ? '当前只看某一场考试的错题。' : ''}
          </div>
        </div>
        <Space size={8} wrap>
          <Button
            type="primary"
            icon={<PlayCircleOutlined />}
            disabled={loading || total === 0}
            title="按当前筛选条件开始练习"
            onClick={() => startPractice('filter')}
          >
            {projectId
              ? `练本场错题（${total}）`
              : repoId || typeFilter !== 'all' || nameKeyword.trim() || noteKeyword.trim()
                ? `练当前筛选（${total}）`
                : `开始练习（${total}）`}
          </Button>
          {(projectId || repoId || typeFilter !== 'all' || nameKeyword.trim() || noteKeyword.trim()) && (
            <Button
              icon={<PlayCircleOutlined />}
              disabled={loading}
              title="忽略当前筛选，练习错题本/收藏夹里的全部题目"
              onClick={() => startPractice('all')}
            >
              练全部
            </Button>
          )}
        </Space>
      </div>

      <hr className="bp-dim" style={{ margin: '0 0 16px' }} />

      {isMobile && (() => {
        const activeFilterCount =
          (typeFilter !== 'all' ? 1 : 0) +
          (projectId ? 1 : 0) +
          (timesMin > 0 ? 1 : 0) +
          (rangePreset !== 'all' ? 1 : 0) +
          (masteryFilter !== 'unmastered' ? 1 : 0);
        return (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, gap: 8 }}>
            <Button
              size="small"
              icon={<FilterOutlined />}
              type={filterOpen || activeFilterCount > 0 ? 'primary' : 'default'}
              ghost={filterOpen || activeFilterCount > 0}
              onClick={() => setFilterOpen((v) => !v)}
            >
              {activeFilterCount > 0 ? `筛选 (${activeFilterCount})` : '筛选'}
              {filterOpen ? ' · 收起' : ''}
            </Button>
            <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>共 {total} 条</span>
          </div>
        );
      })()}

      {(!isMobile || filterOpen) && (
      <div
        className="bp-card"
        style={{
          padding: '10px 12px',
          marginBottom: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>类型</span>
        <Segmented<TypeFilter>
          value={typeFilter}
          onChange={(value) => setTypeFilter(value)}
          options={[
            { label: '全部', value: 'all' },
            { label: '错题', value: 'wrong' },
            { label: '收藏', value: 'favorite' },
          ]}
        />
        <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>来源考试</span>
        <Select<string>
          value={projectId || ''}
          style={{ width: isMobile ? '100%' : 176 }}
          showSearch
          optionFilterProp="label"
          onChange={(value) => {
            setProjectId(value || undefined);
            setProjectName(undefined);
          }}
          options={[
            { label: '全部', value: '' },
            ...projects
              .filter((project) => project.mode !== 'survey')
              .map((project) => ({ label: project.name, value: project.id })),
          ]}
        />
        <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>错误次数</span>
        <Select<number>
          value={timesMin}
          style={{ width: isMobile ? '100%' : 132 }}
          onChange={setTimesMin}
          options={[
            { label: '全部', value: 0 },
            { label: '累计 ≥ 2 次', value: 2 },
            { label: '累计 ≥ 3 次', value: 3 },
          ]}
        />
        <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>时间</span>
        <Select<RangePreset>
          value={rangePreset}
          style={{ width: isMobile ? '100%' : 122 }}
          onChange={setRangePreset}
          options={[
            { label: '全部', value: 'all' },
            { label: '近 7 天', value: '7d' },
            { label: '近 30 天', value: '30d' },
            { label: '自定义', value: 'custom' },
          ]}
        />
        {rangePreset === 'custom' && (
          <RangePicker
            value={customRange}
            placeholder={['开始日期', '结束日期']}
            style={{ width: isMobile ? '100%' : 236 }}
            onChange={(dates) => setCustomRange((dates ?? null) as [Dayjs | null, Dayjs | null] | null)}
          />
        )}
        <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>掌握状态</span>
        <Select<MasteryFilter>
          value={masteryFilter}
          style={{ width: isMobile ? '100%' : 136 }}
          onChange={setMasteryFilter}
          options={[
            { label: '待攻克（未掌握）', value: 'unmastered' },
            { label: '仅重点', value: 'focus' },
            { label: '已掌握', value: 'mastered' },
            { label: '全部状态', value: 'all' },
          ]}
        />
      </div>
      )}

      {selectedKeys.length > 0 && (
        <div
          className="bp-card"
          style={{
            padding: '8px 12px',
            marginBottom: 12,
            borderColor: 'var(--bp-orange-line)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: 11, color: 'var(--bp-orange)', letterSpacing: '0.08em' }}>
            已选 {selectedKeys.length} 条
          </span>
          <Button size="small" icon={<StarOutlined />} loading={busy} onClick={() => void batchStatus(BOOK_STATUS_FOCUS)}>
            批量标为重点
          </Button>
          <Button size="small" icon={<StarOutlined />} loading={busy} onClick={() => void batchStatus(0)}>
            批量取消重点
          </Button>
          <Popconfirm
            title={`删除选中的 ${selectedKeys.length} 条错题记录？`}
            description="只从你的错题本里移除，题库里的题目不受影响。"
            okText="删除"
            cancelText="取消"
            okButtonProps={{ danger: true }}
            onConfirm={() => void batchDelete()}
          >
            <Button size="small" danger icon={<DeleteOutlined />} disabled={busy}>
              批量删除
            </Button>
          </Popconfirm>
          <LinkAction style={{ fontSize: 11 }} onClick={() => setSelectedKeys([])}>
            取消选择
          </LinkAction>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 10,
        }}
      >
        <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>共 {total} 条记录</span>
        {projectId && (
          <span
            style={{
              fontSize: 11,
              color: 'var(--bp-orange)',
              border: '1px solid var(--bp-orange-line)',
              padding: '0 6px',
              lineHeight: '18px',
            }}
            title={projectId}
          >
            来源考试：{projectLabel(projectId)}
            <LinkAction style={{ marginLeft: 8 }} onClick={clearProject}>
              清除
            </LinkAction>
          </span>
        )}
        {repoId && (
          <span
            style={{
              fontSize: 11,
              color: 'var(--bp-blue)',
              border: '1px solid var(--bp-line)',
              padding: '0 6px',
              lineHeight: '18px',
            }}
          >
            当前题库筛选
            <LinkAction style={{ marginLeft: 8 }} onClick={() => setRepoId(undefined)}>
              查看全部
            </LinkAction>
          </span>
        )}
        {unavailableIds.length > 0 && (
          <Popconfirm
            title={`清理当前页 ${unavailableIds.length} 条已失效记录？`}
            description="这些题目在题库和原试卷中均已删除，清理后不再占用列表。"
            okText="清理"
            cancelText="取消"
            okButtonProps={{ danger: true }}
            onConfirm={() => void cleanUnavailable()}
          >
            <Button size="small" danger loading={busy}>
              清理失效记录 ({unavailableIds.length})
            </Button>
          </Popconfirm>
        )}
        <div style={{ flex: 1, minWidth: 12 }} />
        <Input.Search
          allowClear
          placeholder="搜索题目名称"
          style={{ width: isMobile ? '100%' : 190 }}
          onSearch={(value) => setNameKeyword(value.trim())}
          onChange={(e) => {
            if (!e.target.value) setNameKeyword('');
          }}
        />
        <Input.Search
          allowClear
          placeholder="搜索笔记内容"
          style={{ width: isMobile ? '100%' : 190 }}
          onSearch={(value) => setNoteKeyword(value.trim())}
          onChange={(e) => {
            if (!e.target.value) setNoteKeyword('');
          }}
        />
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>
          刷新
        </Button>
      </div>

      {isMobile ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {rows.length ? rows.map((row) => (
            <div key={row.id} className="bp-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <Checkbox
                  checked={selectedKeys.includes(row.id)}
                  onChange={(e) => setSelectedKeys((prev) => (e.target.checked ? [...prev, row.id] : prev.filter((id) => id !== row.id)))}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, lineHeight: 1.55, overflowWrap: 'anywhere' }}>{row.name || '(无标题)'}</div>
                  <div style={{ fontSize: 10, color: 'var(--bp-text-soft)', marginTop: 3 }}>
                    {row.type === BOOK_TYPE_FAVORITE ? '收藏' : '错题'} · 来源：{projectLabel(row.projectId)}
                  </div>
                  {row.available === false && (
                    <div style={{ fontSize: 10, color: 'var(--bp-orange)', marginTop: 3 }}>
                      {row.unavailableReason || '这道题现在打不开'}
                    </div>
                  )}
                </div>
                <LinkAction onClick={() => void toggleFocus(row)} title={isFocus(row) ? '取消重点' : '标为重点'}>
                  {isFocus(row) ? <StarFilled style={{ color: 'var(--bp-orange)' }} /> : <StarOutlined style={{ color: 'var(--bp-text-soft)' }} />}
                </LinkAction>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {statusTag(row)}
                <Tag color={(row.wrongTimes ?? 0) >= 3 ? 'orange' : 'default'}>{row.wrongTimes ?? 0} 次</Tag>
                <span style={{ fontSize: 11, color: 'var(--bp-hint)' }}>{row.updateAt || row.createAt || '—'}</span>
              </div>
              {row.note ? (
                <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{row.note}</div>
              ) : null}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Button
                  size="small"
                  type="primary"
                  icon={<PlayCircleOutlined />}
                  disabled={row.available === false}
                  title={row.unavailableReason}
                  onClick={() => practiceOne(row)}
                >
                  练这题
                </Button>
                <Button size="small" onClick={() => setEditing(row)}>笔记</Button>
                <Popconfirm title="从错题本移除这条记录？" description="题库里的题目不受影响。" okText="移除" cancelText="取消" okButtonProps={{ danger: true }} onConfirm={() => void removeOne(row)}>
                  <Button size="small" danger>移除</Button>
                </Popconfirm>
              </div>
            </div>
          )) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={hasFilter ? '没有符合条件的错题' : '练习后错题会出现在这里'} />}
          {total > pageSize && <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}><Pagination current={page} pageSize={pageSize} total={total} onChange={(p, s) => { setPage(p); setPageSize(s); }} /></div>}
        </div>
      ) : (
      <TableScrollRegion label="错题/收藏列表（可横向滚动）">
      <Table<UserBookView>
        rowKey="id"
        size="middle"
        components={TABLE_COMPONENTS}
        loading={loading}
        dataSource={rows}
        scroll={{ x: 980 }}
        rowSelection={{
          selectedRowKeys: selectedKeys,
          onChange: (keys) => setSelectedKeys(keys),
        }}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={hasFilter ? '没有符合条件的错题' : '练习后错题会出现在这里'}
            >
              {!hasFilter && (
                <Button type="primary" onClick={() => navigate('/repo/index')}>
                  去题库练习
                </Button>
              )}
            </Empty>
          ),
        }}
        pagination={pager(page, pageSize, total, setPage, setPageSize, (n) => `共 ${n} 条记录`)}
        columns={[
          {
            title: '题目',
            dataIndex: 'name',
            render: (_: unknown, row) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <LinkAction
                  style={{
                    fontWeight: 500,
                    fontSize: 13,
                    lineHeight: 1.6,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                  title={row.name}
                  onClick={() => practiceOne(row)}
                >
                  {row.name || '(无标题)'}
                </LinkAction>
                <span style={{ fontSize: 10, color: 'var(--bp-text-soft)', letterSpacing: '0.08em' }}>
                  {row.type === BOOK_TYPE_FAVORITE ? '收藏' : '错题'}
                  {' · 来源：'}
                  <span title={row.projectId || ''}>{projectLabel(row.projectId)}</span>
                </span>
                {row.available === false && (
                  <Tag color="orange" style={{ marginInlineEnd: 0, fontSize: 10 }}>
                    {row.unavailableReason || '打不开'}
                  </Tag>
                )}
              </div>
            ),
          },
          {
            title: '重点',
            width: 56,
            align: 'center',
            render: (_: unknown, row) => (
              <LinkAction
                title={isFocus(row) ? '取消重点' : '标为重点'}
                onClick={() => void toggleFocus(row)}
                style={{ fontSize: 15, lineHeight: 1 }}
              >
                {isFocus(row) ? (
                  <StarFilled style={{ color: 'var(--bp-orange)' }} />
                ) : (
                  <StarOutlined style={{ color: 'var(--bp-text-soft)' }} />
                )}
              </LinkAction>
            ),
          },
          {
            title: '错误次数',
            dataIndex: 'wrongTimes',
            width: 88,
            render: (value: number | undefined) => {
              const times = value ?? 0;
              return <Tag color={times >= 3 ? 'orange' : 'default'}>{times} 次</Tag>;
            },
          },
          { title: '状态', dataIndex: 'status', width: 84, render: (_: unknown, row) => statusTag(row) },
          {
            title: '笔记',
            dataIndex: 'note',
            width: 200,
            render: (value: string | undefined, row) => (
              <div onClick={() => setEditing(row)} title="点击编辑笔记" style={{ cursor: 'pointer' }}>
                {value ? (
                  <Typography.Paragraph
                    ellipsis={{ rows: 2, expandable: true }}
                    style={{ marginBottom: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
                  >
                    {value}
                  </Typography.Paragraph>
                ) : (
                  <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>＋ 添加笔记</span>
                )}
              </div>
            ),
          },
          {
            title: '最近错误时间',
            dataIndex: 'updateAt',
            width: 130,
            render: (_: unknown, row) => (
              <span style={{ fontSize: 12 }}>{row.updateAt || row.createAt || '—'}</span>
            ),
          },
          {
            title: '操作',
            width: 120,
            render: (_: unknown, row) => (
              <Space size={10} style={{ fontSize: 12 }}>
                <LinkAction onClick={() => practiceOne(row)}>练这题</LinkAction>
                <Popconfirm
                  title="从错题本移除这条记录？"
                  description="题库里的题目不受影响。"
                  okText="移除"
                  cancelText="取消"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => void removeOne(row)}
                >
                  <LinkAction style={{ color: 'var(--bp-orange)' }}>移除</LinkAction>
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
      </TableScrollRegion>
      )}

      <Modal
        title="编辑笔记"
        open={!!editing}
        onCancel={() => setEditing(null)}
        onOk={submitEdit}
        confirmLoading={noteSaving}
        okText="保存"
        cancelText="取消"
        destroyOnHidden
      >
        {editing?.name && (
          <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 12 }}>{editing.name}</div>
        )}
        <Form form={editForm} layout="vertical" preserve={false}>
          <Form.Item name="note" label="笔记内容">
            <Input.TextArea
              autoSize={{ minRows: 4, maxRows: 10 }}
              maxLength={2000}
              showCount
              placeholder="写下你的理解、易错点…"
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
