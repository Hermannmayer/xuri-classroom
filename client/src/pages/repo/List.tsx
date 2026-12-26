import { appMessage as message } from '../../utils/antdFeedback';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsMobile } from '../../hooks/useIsMobile';
import type { CSSProperties } from 'react';
import { Breadcrumb, Button, Empty, Form, Input, Popconfirm, Segmented, Select, Space } from 'antd';
import { DeleteOutlined, ExportOutlined, FolderOutlined, PlusOutlined, TagsOutlined, TeamOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import LeftRail from '../../components/LeftRail';
import LinkAction from '../../components/LinkAction';
import {
  ViewToggle,
  useMarqueeSelection,
  useViewMode,
} from '../../components/ListGrid';
import MobileBatchBar from '../../components/MobileBatchBar';
import { download, get, getWithPagination, post } from '../../api';
import { can, loadAuthorities } from '../../auth/permissions';
import { RepoListModals } from './RepoListModals';
import { RepoListViews } from './RepoListViews';
import RepoCategoryTree, {
  categoryCrumbs,
  childCategoriesOf,
  type RepoCategory,
} from './RepoCategoryTree';
import { type RepoExportTarget } from './RepoExportModal';
import { PERMISSION_CODES } from '../../auth/permission-codes';


interface RepoView {
  id: string;
  name?: string;
  description?: string;
  mode?: string;
  tag?: string[];
  priority?: number;
  setting?: string;
  total?: number;
  repoQuestionTypes?: { questionType: string; total: number }[];
  shared?: boolean;
  category?: string;
  isPractice?: boolean;

  openStartAt?: string;
  openEndAt?: string;
  createByName?: string;
  createAt?: string;
  updateAt?: string;
}

const PRACTICE_TYPE_LABEL: Record<string, string> = {
  Radio: '单选',
  Checkbox: '多选',
  Judge: '判断',
  FillBlank: '填空',
  Textarea: '简答',
};

type GridSortKey = 'total' | 'name' | 'updateAt';

const GRID_SORT_OPTIONS: { value: GridSortKey; label: string }[] = [
  { value: 'total', label: '题量' },
  { value: 'name', label: '名称' },
  { value: 'updateAt', label: '更新时间' },
];

const CRUMB_MAX_WIDTH = 160;

const CRUMB_STYLE: CSSProperties = {
  display: 'inline-block',
  maxWidth: CRUMB_MAX_WIDTH,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  verticalAlign: 'bottom',
};

/** 题库开放窗口状态：未配置开放窗口时视为不限 */
function openStateOf(row: RepoView): string {
  const now = Date.now();
  const start = row.openStartAt ? dayjs(row.openStartAt).valueOf() : undefined;
  const end = row.openEndAt ? dayjs(row.openEndAt).valueOf() : undefined;
  if (start === undefined && end === undefined) return '不限';
  if (start !== undefined && now < start) return '未开始';
  if (end !== undefined && now > end) return '已结束';
  return '开放中';
}

/** 时间字段按分钟呈现；缺失返回 undefined，由调用方降级为占位符 */
function formatAt(value?: string): string | undefined {
  return value ? dayjs(value).format('YYYY-MM-DD HH:mm') : undefined;
}



export default function RepoList() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const [rows, setRows] = useState<RepoView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [keyword, setKeyword] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useViewMode('repo-list');
  const [gridSortKey, setGridSortKey] = useState<GridSortKey>('total');
  const [gridSortDesc, setGridSortDesc] = useState(true);
  const [treeOpen, setTreeOpen] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [renaming, setRenaming] = useState<RepoView | null>(null);

  const [creating, setCreating] = useState(false);
  const [renameSaving, setRenameSaving] = useState(false);
  const [granting, setGranting] = useState<RepoView | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [exportTarget, setExportTarget] = useState<RepoExportTarget | null>(null);
  const [randomRepo, setRandomRepo] = useState<RepoView | null>(null);

  const [categories, setCategories] = useState<RepoCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [treeToken, setTreeToken] = useState(0);
  const refreshTree = useCallback(() => setTreeToken((token) => token + 1), []);
  const [randomForm] = Form.useForm<Record<string, number>>();
  const [createForm] = Form.useForm<{
    name: string;
    category: string;
    mode: 'exam' | 'survey';
    description?: string;
    window?: [Dayjs | null, Dayjs | null];
  }>();
  const [renameForm] = Form.useForm<{
    name: string;
    category?: string;
    tag?: string;
    description?: string;
    window?: [Dayjs | null, Dayjs | null];
  }>();

  const [authorities, setAuthorities] = useState<string[]>([]);
  useEffect(() => {
    void loadAuthorities().then((a) => setAuthorities(a));
  }, []);

  // 统一走 permissions.ts 的 can()：它已经处理了「学员专属权限不给管理员兜底」， 这里再手写一遍 ROLE_admin 放行会把 repo:practice 又放回来。
  const hasPermission = (permission: string) => can(authorities, permission);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [tagOpen, setTagOpen] = useState(false);
  const [deletingBatch, setDeletingBatch] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [batchGrantIds, setBatchGrantIds] = useState<string[]>([]);



  const [sortKey, setSortKey] = useState<string>();
  const [sortDesc, setSortDesc] = useState(false);
  const sortOrderOf = (key: string) => (sortKey === key ? (sortDesc ? 'descend' : 'ascend') : null);

  const canCreate = hasPermission(PERMISSION_CODES.repoCreate);
  const canBook = hasPermission(PERMISSION_CODES.repoBook);

  const canGrant = hasPermission(PERMISSION_CODES.repoGrant);
  const canDetail = hasPermission(PERMISSION_CODES.repoDetail);

  const canExport = hasPermission(PERMISSION_CODES.repoExport);




  const canOpen = canDetail || hasPermission(PERMISSION_CODES.repoQuestionsRead);
  const canUpdate = hasPermission(PERMISSION_CODES.repoUpdate);
  const canDelete = hasPermission(PERMISSION_CODES.repoDelete);



  const canPractice = hasPermission(PERMISSION_CODES.repoPractice);

  const canReport = hasPermission(PERMISSION_CODES.repoReport);

  // 操作列宽度按「实际会渲染的动作」估算（中文 18px/字 + 24px 间距）： 没有练习入口约 260，有练习入口约 380，保证「开始练习」不会被挤成两行。
  const actionWidth = (() => {
    const labels = [
      canOpen ? '题目' : '',
      canReport ? '统计' : '',
      canPractice ? '开始练习' : '',
      canPractice ? '随机练习' : '',
      canPractice ? '继续练习' : '',
      canExport ? '导出' : '',
      canGrant ? '授权' : '',
      canUpdate ? '编辑' : '',
      canDelete ? '删除' : '',
    ].filter(Boolean);
    if (labels.length === 0) return 0;
    return labels.reduce((sum, label) => sum + label.length * 18 + 24, 24);
  })();

  const scrollX = 800 + actionWidth;

  const hasPracticeProgress = (id: string) => {
    try {
      return Boolean(localStorage.getItem(`practice:${id}`));
    } catch {
      return false;
    }
  };

  const startPractice = (row: RepoView, mode: 'full' | 'resume') => {
    navigate(`/exercise/practice/${row.id}?mode=${mode}`, { state: { repoName: row.name } });
  };

  const selectable = canGrant || canUpdate;
  const pageIds = rows.map((row) => row.id);
  const pageAllSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));

  const toggleRowSelection = (id: string, next: boolean) => {
    setSelectedIds((prev) => (next ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((item) => item !== id)));
  };

  const togglePageSelection = () => {
    setSelectedIds((prev) =>
      pageAllSelected ? prev.filter((id) => !pageIds.includes(id)) : Array.from(new Set([...prev, ...pageIds])),
    );
  };

  const subCategories = useMemo(() => childCategoriesOf(categories, categoryFilter), [categories, categoryFilter]);
  const crumbs = useMemo(() => categoryCrumbs(categories, categoryFilter), [categories, categoryFilter]);

  const enterCategory = (path?: string) => {
    setCategoryFilter(path);
    setPage(1);
  };

  const gridSortActive = isMobile || viewMode === 'grid';

  const displayRows = useMemo(() => {
    if (!gridSortActive) return rows;
    const sorted = [...rows];
    sorted.sort((a, b) => {
      let cmp = 0;
      if (gridSortKey === 'name') cmp = (a.name || '').localeCompare(b.name || '', 'zh-CN');
      else if (gridSortKey === 'total') cmp = (a.total ?? 0) - (b.total ?? 0);
      else cmp = String(a.updateAt || a.createAt || '').localeCompare(String(b.updateAt || b.createAt || ''));
      return gridSortDesc ? -cmp : cmp;
    });
    return sorted;
  }, [rows, gridSortActive, gridSortKey, gridSortDesc]);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const { rect: marqueeRect } = useMarqueeSelection({
    containerRef: gridRef,
    enabled: selectable && viewMode === 'grid' && !isMobile,
    onSelect: (ids, additive) => {
      setSelectedIds((prev) => (additive ? Array.from(new Set([...prev, ...ids])) : ids));
    },
  });

  const getAvailableRandomTypes = (row?: RepoView | null) => {
    const raw = row?.repoQuestionTypes ?? [];
    const byType = new Map(raw.map((item) => [item.questionType, Number(item.total ?? 0)]));
    if (raw.length > 0) {
      return Object.entries(PRACTICE_TYPE_LABEL)
        .map(([type, label]) => ({ type, label, total: byType.get(type) ?? 0 }))
        .filter((item) => item.total > 0);
    }
    return Object.entries(PRACTICE_TYPE_LABEL).map(([type, label]) => ({
      type,
      label,
      total: Number(row?.total ?? 0),
    }));
  };

  const buildRandomDefaults = (row: RepoView, targetTotal: number) => {
    const available = getAvailableRandomTypes(row);
    const next: Record<string, number> = { Radio: 0, Checkbox: 0, Judge: 0, FillBlank: 0, Textarea: 0 };
    if (!available.length) return next;
    const sumTotal = available.reduce((acc, item) => acc + item.total, 0);
    const cap = Math.max(1, Math.min(targetTotal, sumTotal || targetTotal));
    let left = cap;
    available.forEach((item, index) => {
      const isLast = index === available.length - 1;
      const proportional = sumTotal > 0 ? Math.max(1, Math.round((cap * item.total) / sumTotal)) : Math.max(1, Math.floor(cap / available.length));
      const take = isLast ? Math.min(left, item.total || left) : Math.min(proportional, item.total || proportional, left);
      next[item.type] = Math.max(0, take);
      left -= next[item.type];
    });
    return next;
  };

  const openRandom = (row: RepoView) => {
    const repoTotal = Number(row.total ?? 0);
    const defaultTarget = Math.min(20, Math.max(1, repoTotal || 20));
    randomForm.setFieldsValue(buildRandomDefaults(row, defaultTarget));
    setRandomRepo(row);
  };

  const applyRandomPreset = (targetTotal: number) => {
    if (!randomRepo) return;
    randomForm.setFieldsValue(buildRandomDefaults(randomRepo, targetTotal));
  };

  const submitRandom = async () => {
    if (!randomRepo) return;
    const values = await randomForm.validateFields();
    const availableTypes = getAvailableRandomTypes(randomRepo).map((item) => item.type);
    const counts = availableTypes
      .map((type) => ({ type, count: Number(values[type] ?? 0) }))
      .filter((item) => item.count > 0)
      .map((item) => `${item.type}:${item.count}`)
      .join(',');
    if (!counts) {
      message.warning('请至少选择题型并填写题数');
      return;
    }
    const row = randomRepo;
    setRandomRepo(null);
    navigate(`/exercise/practice/${row.id}?mode=random&counts=${encodeURIComponent(counts)}`, {
      state: { repoName: row.name },
    });
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getWithPagination<RepoView>('/api/repo/list', {
        current: page,
        pageSize,
        name: keyword,

        category: categoryFilter || undefined,

        memberOnly: canCreate ? undefined : true,

        sortBy: sortKey || undefined,
        sortDesc: sortKey ? sortDesc : undefined,
      });
      setRows(res.data);
      setTotal(res.total);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, keyword, categoryFilter, canCreate, sortKey, sortDesc]);

  useEffect(() => {
    void load();
  }, [load]);


  const loadCategories = useCallback(async () => {
    setCategoriesLoading(true);
    try {
      const list = await get<RepoCategory[]>('/api/repo/categories');
      setCategories(Array.isArray(list) ? list : []);
    } catch (e) {
      message.error((e as Error).message || '读取题库分类失败');
      setCategories([]);
    } finally {
      setCategoriesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories, treeToken]);

  const categoryOptions = useMemo(
    () =>
      categories
        .filter((item) => Boolean((item.path || '').trim()))
        .map((item) => {
          const value = (item.path || '').trim();
          return { value, label: value };
        }),
    [categories],
  );

  const openCreate = () => {
    createForm.setFieldsValue({ name: '', category: categoryFilter || '', mode: 'exam', description: '', window: undefined });
    setCreateOpen(true);
  };

  const submitCreate = async () => {
    if (creating) return;
    let v: {
      name: string;
      category: string;
      mode: 'exam' | 'survey';
      description?: string;
      window?: [Dayjs | null, Dayjs | null];
    };
    try {
      v = await createForm.validateFields();
    } catch {
      return;
    }
    setCreating(true);
    try {
      await post<void>('/api/repo/create', {
        name: v.name.trim(),
        category: v.category.trim(),
        mode: v.mode,
        description: v.description?.trim() || undefined,

        openStartAt: v.window?.[0]?.valueOf() ?? null,
        openEndAt: v.window?.[1]?.valueOf() ?? null,
      });
      setCreateOpen(false);
      message.success('已创建题库');
      refreshTree();
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const submitRename = async () => {
    if (!renaming || renameSaving) return;
    let values: {
      name: string;
      category?: string;
      tag?: string;
      description?: string;
      window?: [Dayjs | null, Dayjs | null];
    };
    try {
      values = await renameForm.validateFields();
    } catch {
      return;
    }
    const { name, category, tag, description } = values;
    setRenameSaving(true);
    try {

      await post<void>('/api/repo/update', {
        id: renaming.id,
        name: name.trim(),
        description: description ?? renaming.description,
        category: category ?? renaming.category,
        tag: tag === undefined ? (renaming.tag ?? []) : tag.split(/[,，]/).map((s) => s.trim()).filter(Boolean),
        mode: renaming.mode,
        shared: renaming.shared,
        isPractice: renaming.isPractice,
        priority: renaming.priority,
        setting: renaming.setting,

        openStartAt: values.window?.[0]?.valueOf() ?? null,
        openEndAt: values.window?.[1]?.valueOf() ?? null,
      });
      message.success('已保存');
      setRenaming(null);
      refreshTree();
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setRenameSaving(false);
    }
  };

  const remove = async (row: RepoView) => {
    try {
      await post<void>('/api/repo/delete', { id: row.id });
      message.success('已删除题库');
      refreshTree();
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  /** 批量删除：逐个调用已有删除接口，失败的收集起来一次性告知，不中断整批 */
  const batchRemove = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setDeletingBatch(true);
    const failed: string[] = [];
    for (const id of ids) {
      try {
        await post<void>('/api/repo/delete', { id });
      } catch (e) {
        failed.push((e as Error).message);
      }
    }
    setDeletingBatch(false);
    setSelectedIds([]);
    refreshTree();
    await load();
    if (failed.length === 0) {
      message.success('已删除 ' + ids.length + ' 个题库');
    } else {
      message.warning('已删除 ' + (ids.length - failed.length) + ' 个，' + failed.length + ' 个失败：' + failed[0]);
    }
  };

  /**
   * 批量导出：导出要先取 exportToken（可能还要导出密码），所以先向服务端换一次 token，
   * 再逐个触发下载；顺序执行避免同一 token 并发被限流。
   */
  const batchExport = async () => {
    const rows = displayRows.filter((row) => selectedIds.includes(row.id));
    if (rows.length === 0) return;
    setExporting(true);
    try {
      const tokenRes = await post<{ exportToken?: string }>('/api/repo/export/token', {});
      for (const row of rows) {
        await download(
          '/api/repo/export',
          { id: row.id, exportToken: tokenRes?.exportToken },
          (row.name || '题库') + '题目.xlsx',
        );
      }
      message.success('已开始导出 ' + rows.length + ' 个题库，请查看浏览器下载');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  /** 题库名称与「题目」入口统一走这里：没有 canOpen 时名称退化成纯文本，不给出无效点击 */
  const openRepo = (row: RepoView) => {
    if (!canOpen) return;

    const query = row.name ? `?repoName=${encodeURIComponent(row.name)}` : '';
    navigate(`/repo/${row.id}/questions/normal${query}`, { state: { repoName: row.name } });
  };


  const emptyNode = (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={
        keyword ? (
          '没有匹配的结果'
        ) : categoryFilter ? (
          '这个分类下还没有题库'
        ) : canCreate ? (
          '还没有题库，点右上角「新建题库」开始'
        ) : (
          <div style={{ lineHeight: 1.9 }}>
            还没有可浏览的题库
            <br />
            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
              仅显示你创建、被授权或共享的题库
            </span>
          </div>
        )
      }
    />
  );

  const openRename = (row: RepoView) => {
    renameForm.setFieldsValue({
      name: row.name || '',
      category: row.category,
      tag: (row.tag || []).join(','),
      description: row.description,
      window:
        row.openStartAt || row.openEndAt
          ? [
              row.openStartAt ? dayjs(row.openStartAt) : null,
              row.openEndAt ? dayjs(row.openEndAt) : null,
            ]
          : undefined,
    });
    setRenaming(row);
  };

  return (
    <>
      {isMobile && canBook && (
        <div style={{ marginBottom: 12 }}>
          <Segmented
            block
            value="list"
            onChange={(val) => {
              if (val === 'book') navigate('/repo/book');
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
          alignItems: isMobile ? 'flex-start' : 'flex-end',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div style={{ minWidth: 0, flex: isMobile ? '1 1 100%' : '1 1 auto' }}>
          <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>
            REPO / 题库中心
          </div>
          <h2 className="bp-title" style={{ fontSize: 18, margin: '6px 0 0', letterSpacing: '0.06em' }}>
            {canCreate ? '我的题库' : '题库浏览'}
          </h2>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 4 }}>
            {canCreate
              ? '管理题目与 Excel 导入导出；练习记录在「我的练习」。'
              : '浏览题库题目；练习记录在「我的练习」。'}
          </div>
        </div>
        {canUpdate && (
          <Button icon={<TagsOutlined />} onClick={() => setTagOpen(true)}>
            标签管理
          </Button>
        )}
        {canCreate && (
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            新建题库
          </Button>
        )}
      </div>

      <hr className="bp-dim" style={{ margin: '0 0 16px' }} />

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        {isMobile && (
          <Button size="small" icon={<FolderOutlined />} onClick={() => setTreeOpen((open) => !open)}>
            {treeOpen ? '收起分类' : '分类'}
          </Button>
        )}
        <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>共 {total} 个题库</span>
        {/* 批量操作跟文件页一致：放在列表上方的操作条里，不挤在「新建题库」旁边 */}
        {selectedIds.length > 0 && (
          <>
            <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>已选 {selectedIds.length} 个</span>
            {canUpdate && <Button size="small" onClick={() => setMoveOpen(true)}>移动到分类</Button>}
            {canGrant && (
              <Button size="small" icon={<TeamOutlined />} onClick={() => setBatchGrantIds(selectedIds)}>
                批量授权
              </Button>
            )}
            <Button size="small" onClick={() => void batchExport()} loading={exporting} icon={<ExportOutlined />}>
              导出
            </Button>
            {canDelete && (
              <Popconfirm
                title={'删除选中的 ' + selectedIds.length + ' 个题库？'}
                description="题库及其题目会一并删除，且不可恢复。"
                okText="删除"
                cancelText="取消"
                onConfirm={() => void batchRemove()}
              >
                <Button size="small" danger icon={<DeleteOutlined />} loading={deletingBatch}>
                  删除
                </Button>
              </Popconfirm>
            )}
            <Button size="small" type="text" onClick={() => setSelectedIds([])}>
              取消选择
            </Button>
          </>
        )}
        <div style={{ flex: 1 }} />
        {gridSortActive && (
          <Space size={6} wrap>
            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>排序</span>
            <Select<GridSortKey>
              size="small"
              value={gridSortKey}
              onChange={(value) => setGridSortKey(value)}
              options={GRID_SORT_OPTIONS}
              style={{ width: 96 }}
            />
            <Button size="small" onClick={() => setGridSortDesc((desc) => !desc)}>
              {gridSortDesc ? '降序' : '升序'}
            </Button>
          </Space>
        )}
        <Input.Search
          allowClear
          placeholder="搜索题库名称"
          style={{ width: isMobile ? '100%' : 220 }}
          onSearch={(v) => {
            setKeyword(v.trim());
            setPage(1);
          }}
        />
        {!isMobile && <ViewToggle value={viewMode} onChange={setViewMode} />}
      </div>


      <div
        style={{
          display: 'flex',
          flexDirection: isMobile ? 'column' : 'row',
          alignItems: 'flex-start',
          gap: 12,
        }}
      >
        {(!isMobile || treeOpen) && (
          <LeftRail mobile={isMobile} storageKey="repo-list" style={isMobile ? { maxHeight: 260, overflowY: 'auto' } : undefined}>
            <RepoCategoryTree
              categories={categories}
              loading={categoriesLoading}
              selectedPath={categoryFilter}
              canCreate={canCreate}
              showActions={isMobile}
              onSelect={enterCategory}
              onChanged={refreshTree}
            />
          </LeftRail>
        )}
        <div style={{ flex: '1 1 auto', width: '100%', minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              marginBottom: subCategories.length > 0 ? 8 : 12,
            }}
          >
            <Breadcrumb
              items={[
                {
                  title: crumbs.length ? (
                    <LinkAction onClick={() => enterCategory(undefined)}>全部分类</LinkAction>
                  ) : (
                    <span>全部分类</span>
                  ),
                },
                ...crumbs.map((crumb, index) => ({
                  title:
                    index === crumbs.length - 1 ? (
                      <span style={CRUMB_STYLE}>{crumb.name}</span>
                    ) : (
                      <LinkAction onClick={() => enterCategory(crumb.path)}>
                        <span style={CRUMB_STYLE}>{crumb.name}</span>
                      </LinkAction>
                    ),
                })),
              ]}
            />
          </div>
          {/* 桌面端左侧已有分类树，这一排分类按钮是重复的；只在移动端（树被收起）时显示 */}
          {isMobile && subCategories.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              {subCategories.map((child) => (
                <Button
                  key={child.path ?? child.name}
                  size="small"
                  style={{ maxWidth: '100%', minWidth: 0 }}
                  onClick={() => enterCategory(child.path)}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <FolderOutlined style={{ color: 'var(--bp-blue)' }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {child.name || '(未命名分类)'}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{child.count ?? 0}</span>
                  </span>
                </Button>
              ))}
            </div>
          )}
      <RepoListViews
        isMobile={isMobile}
        viewMode={viewMode}
        loading={loading}
        rows={rows}
        displayRows={displayRows}
        emptyNode={emptyNode}
        selectable={selectable}
        pageAllSelected={pageAllSelected}
        selectedIds={selectedIds}
        setSelectedIds={setSelectedIds}
        togglePageSelection={togglePageSelection}
        toggleRowSelection={toggleRowSelection}
        gridRef={gridRef}
        marqueeRect={marqueeRect}
        canOpen={canOpen}
        canReport={canReport}
        canExport={canExport}
        canPractice={canPractice}
        canGrant={canGrant}
        canUpdate={canUpdate}
        canDelete={canDelete}
        openRepo={openRepo}
        navigate={navigate}
        setExportTarget={setExportTarget}
        openRandom={openRandom}
        hasPracticeProgress={hasPracticeProgress}
        startPractice={startPractice}
        setGranting={setGranting}
        openRename={openRename}
        remove={remove}
        openStateOf={openStateOf}
        formatAt={formatAt}
        page={page}
        pageSize={pageSize}
        total={total}
        setPage={setPage}
        setPageSize={setPageSize}
        scrollX={scrollX}
        actionWidth={actionWidth}
        sortOrderOf={sortOrderOf}
        setSortKey={setSortKey}
        setSortDesc={setSortDesc}
      />
        </div>
      </div>

      <RepoListModals
        isMobile={isMobile}
        randomRepo={randomRepo}
        setRandomRepo={setRandomRepo}
        submitRandom={submitRandom}
        getAvailableRandomTypes={getAvailableRandomTypes}
        applyRandomPreset={applyRandomPreset}
        randomForm={randomForm}
        createOpen={createOpen}
        setCreateOpen={setCreateOpen}
        submitCreate={submitCreate}
        creating={creating}
        createForm={createForm}
        categoryOptions={categoryOptions}
        renaming={renaming}
        setRenaming={setRenaming}
        submitRename={submitRename}
        renameSaving={renameSaving}
        renameForm={renameForm}
        batchGrantIds={batchGrantIds}
        setBatchGrantIds={setBatchGrantIds}
        setSelectedIds={setSelectedIds}
        granting={granting}
        setGranting={setGranting}
        moveOpen={moveOpen}
        setMoveOpen={setMoveOpen}
        selectedIds={selectedIds}
        refreshTree={refreshTree}
        onReload={() => void load()}
        tagOpen={tagOpen}
        setTagOpen={setTagOpen}
        exportTarget={exportTarget}
        setExportTarget={setExportTarget}
      />

      {isMobile && (canGrant || canUpdate) && (
        <MobileBatchBar
          allIds={rows.map((row) => row.id)}
          selected={selectedIds}
          onChange={setSelectedIds}
          unit="个"
          actions={
            <>
              {canUpdate && (
                <Button size="small" onClick={() => setMoveOpen(true)}>
                  移动到分类
                </Button>
              )}
              {canGrant && (
                <Button size="small" onClick={() => setBatchGrantIds(selectedIds)}>
                  批量授权
                </Button>
              )}
            </>
          }
        />
      )}
    </>
  );
}