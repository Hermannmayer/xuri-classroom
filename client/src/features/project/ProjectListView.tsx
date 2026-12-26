import { appMessage as message } from '../../utils/antdFeedback';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Breadcrumb, Button, Empty, Form, Input, Pagination, Popconfirm, Select, Spin, Tag } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import LeftRail from '../../components/LeftRail';
import { useIsMobile } from '../../hooks/useIsMobile';
import {
  GridCell,
  GridCellActions,
  GridCellMeta,
  GridCellTitle,
  ListGrid,
  MarqueeOverlay,
  useMarqueeSelection,
  useViewMode,
  ViewToggle,
} from '../../components/ListGrid';
import LinkAction from '../../components/LinkAction';
import MobileBatchBar from '../../components/MobileBatchBar';
import { createProject, deleteProject, get, listProjects, updateProject, updateProjectStatus } from '../../api';
import type { ProjectMode, ProjectView } from '../../api';
import { can, loadAuthorities } from '../../auth/permissions';
import type { ProjectSetting } from '../../schema/project';
import { pager } from '../../components/DataTable';
import { StudentProjectList } from './StudentProjectList';
import { ProjectDesktopTable } from './ProjectDesktopTable';
import { ProjectMobileList } from './ProjectMobileList';
import { ProjectListModals } from './ProjectListModals';
import { recordPaperImport } from '../../api/import';
import type { ImportSubmitPayload } from '../import/ImportWizard';
import { type ProjectExportTarget } from './ProjectExportModal';
import { type ProjectCopyTarget } from './ProjectCopyModal';
import ProjectTree, { type ProjectTreeNode } from './ProjectTree';
import { PERMISSION_CODES } from '../../auth/permission-codes';

type Crumb = { id: string; name: string };

type ProjectRow = ProjectView & { setting?: ProjectSetting; category?: string };


interface CategoryCount {
  name?: string;
  count?: number;
}

const MODE_LABEL: Record<ProjectMode, string> = {
  survey: '问卷',
  exam: '考试',
  folder: '文件夹',
};

const MODE_COLOR: Record<ProjectMode, string> = {
  survey: 'blue',
  exam: 'orange',
  folder: 'default',
};

type GridSortKey = 'name' | 'createAt' | 'updateAt' | 'total';

const GRID_SORT_OPTIONS = [
  { value: 'createAt:desc', label: '创建时间 新→旧' },
  { value: 'createAt:asc', label: '创建时间 旧→新' },
  { value: 'updateAt:desc', label: '更新时间 新→旧' },
  { value: 'updateAt:asc', label: '更新时间 旧→新' },
  { value: 'name:asc', label: '名称 A→Z' },
  { value: 'name:desc', label: '名称 Z→A' },
  { value: 'total:desc', label: '答卷数 多→少' },
  { value: 'total:asc', label: '答卷数 少→多' },
];

/** 网格与移动端卡片共用的排序：只排当前页已拿到的考试/问卷，文件夹固定置顶 */
function sortProjectRows(list: ProjectRow[], key: GridSortKey, desc: boolean): ProjectRow[] {
  const direction = desc ? -1 : 1;
  return [...list].sort((a, b) => {
    if (key === 'name') return direction * (a.name || '').localeCompare(b.name || '', 'zh-CN');
    if (key === 'total') return direction * ((a.total ?? 0) - (b.total ?? 0));
    const [left, right] = key === 'updateAt' ? [a.updateAt, b.updateAt] : [a.createAt, b.createAt];
    return direction * String(left || '').localeCompare(String(right || ''));
  });
}

/** 排序下拉的值与状态互转，值形如 createAt:desc */
function parseGridSort(value: string): { key: GridSortKey; desc: boolean } {
  const [key, direction] = value.split(':');
  return { key: key as GridSortKey, desc: direction !== 'asc' };
}

/** 在文件夹树里按 id 找节点，找不到返回 undefined */
function findTreeNode(nodes: ProjectTreeNode[], id: string): ProjectTreeNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const hit = findTreeNode(node.children ?? [], id);
    if (hit) return hit;
  }
  return undefined;
}


const DEFAULT_SETTING = {
  status: 0,
  answerSetting: { progressBar: true, autoSave: true },
  submittedSetting: {},
};

/** 管理端 / 老师视图：增删改、批量、回收站、文件夹都还在这里， 但每个动作都按 authorities 逐项渲染，没权限的入口不出现（而不是点了才 403） */
function ManagerProjectList({
  authorities,
  embedded = false,
  mode,
}: {
  authorities: string[];
  embedded?: boolean;

  mode?: 'exam' | 'survey';
}) {
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const [viewMode, setViewMode] = useViewMode('exam-list');

  const canCreate = can(authorities, PERMISSION_CODES.projectCreate);
  const canUpdate = can(authorities, PERMISSION_CODES.projectUpdate);
  const canDelete = can(authorities, PERMISSION_CODES.projectDelete);
  const canPublish = can(authorities, PERMISSION_CODES.projectPublish);
  const canData = can(authorities, PERMISSION_CODES.answerList);

  const canReport = can(authorities, PERMISSION_CODES.projectReport);
  const canDetail = can(authorities, PERMISSION_CODES.projectDetail);
  const canPartner = can(authorities, PERMISSION_CODES.projectPartner);

  const [rows, setRows] = useState<ProjectRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [batchSettingOpen, setBatchSettingOpen] = useState(false);
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [crumbs, setCrumbs] = useState<Crumb[]>([]);

  const [category, setCategory] = useState<string>();

  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);

  const [treeToken, setTreeToken] = useState(0);
  const [treeNodes, setTreeNodes] = useState<ProjectTreeNode[]>([]);
  const [treeLoading, setTreeLoading] = useState(true);
  const [gridSort, setGridSort] = useState<{ key: GridSortKey; desc: boolean }>({ key: 'createAt', desc: true });
  const gridRef = useRef<HTMLDivElement>(null);
  const parentId = crumbs.length ? crumbs[crumbs.length - 1].id : undefined;

  const [createOpen, setCreateOpen] = useState(false);
  const [composeCtx, setComposeCtx] = useState<{
    open: boolean;
    name: string;
    category?: string;
    parentId?: string;
  }>({ open: false, name: '' });
  const [renaming, setRenaming] = useState<ProjectRow | null>(null);
  const [folderAuth, setFolderAuth] = useState<ProjectRow | null>(null);
  const [exportTarget, setExportTarget] = useState<ProjectExportTarget | null>(null);
  const [copyTarget, setCopyTarget] = useState<ProjectCopyTarget | null>(null);
  const copyFolders = useMemo(() => {
    const out: { id: string; name: string }[] = [];
    const walk = (nodes: ProjectTreeNode[], prefix: string) => {
      for (const n of nodes) {
        if (n.mode === 'folder') {
          const label = prefix ? `${prefix} / ${n.name || '未命名文件夹'}` : (n.name || '未命名文件夹');
          out.push({ id: n.id, name: label });
          if (n.children?.length) walk(n.children, label);
        }
      }
    };
    walk(treeNodes, '');
    return out;
  }, [treeNodes]);

  const [treeOpen, setTreeOpen] = useState(false);

  const [creating, setCreating] = useState(false);
  const [renameSaving, setRenameSaving] = useState(false);
  const [createForm] = Form.useForm<{
    name: string;
    mode: 'survey' | 'exam';
    source?: 'blank' | 'compose' | 'import';
    category?: string;
  }>();
  const [renameForm] = Form.useForm<{ name: string; category?: string }>();
  const createMode = Form.useWatch('mode', createForm);
  const createSource = Form.useWatch('source', createForm);
  const createName = Form.useWatch('name', createForm);

  const load = useCallback(async () => {
    setLoading(true);
    try {

      const query = { current: page, pageSize, name: keyword, parentId, category, mode };
      const res = await listProjects(query as Parameters<typeof listProjects>[0]);
      setRows(res.data.filter((row) => row.mode !== 'folder'));
      setTotal(res.total);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, keyword, parentId, category, mode]);

  useEffect(() => {
    void load();
  }, [load]);

  /** 文件夹树只拉一次：左侧树与右侧子文件夹行共用，避免各拉一遍 */
  const loadTree = useCallback(async () => {
    setTreeLoading(true);
    try {
      const list = await get<ProjectTreeNode[]>('/api/project/tree', mode ? { mode } : undefined);
      setTreeNodes(Array.isArray(list) ? list : []);
    } catch (e) {
      message.error((e as Error).message || '读取文件夹树失败');
      setTreeNodes([]);
    } finally {
      setTreeLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    void loadTree();
  }, [loadTree, treeToken]);


  useEffect(() => {
    setSelectedKeys([]);
  }, [page, pageSize, keyword, parentId, category]);


  useEffect(() => {
    get<CategoryCount[]>('/api/project/categories')
      .then((list) =>
        setCategoryOptions(
          (Array.isArray(list) ? list : [])
            .map((item) => (item.name || '').trim())
            .filter((name) => name && name !== '__UNCATEGORIZED__' && name !== '未分类'),
        ),
      )
      .catch(() => setCategoryOptions([]));
  }, [treeToken]);

  const selectedProjects = rows.filter(
    (row) => selectedKeys.includes(row.id) && row.mode !== 'folder',
  );

  const selectableIds = rows.filter((row) => row.mode !== 'folder').map((row) => row.id);

  /** 当前文件夹的直接子文件夹：来自文件夹树，与列表接口的 mode 过滤无关；分类筛选时列表不含文件夹，这里一并隐藏，关键词则按名称同口径过滤 */
  const subFolders = useMemo<ProjectRow[]>(() => {
    if (category) return [];
    const term = keyword.trim().toLowerCase();
    const siblings = parentId ? (findTreeNode(treeNodes, parentId)?.children ?? []) : treeNodes;
    return siblings
      .filter((node) => node.mode === 'folder')
      .filter((node) => !term || (node.name || '').toLowerCase().includes(term))
      .map<ProjectRow>((node) => ({ id: node.id, name: node.name, mode: 'folder', total: node.count ?? 0 }));
  }, [treeNodes, parentId, category, keyword]);

  /** 网格与移动端卡片的行：子文件夹置顶 + 按下拉排序的当前页考试/问卷 */
  const cardRows = useMemo(() => sortProjectRows(rows, gridSort.key, gridSort.desc), [rows, gridSort]);
  const gridRows = useMemo(() => [...subFolders, ...cardRows], [subFolders, cardRows]);

  /** 表格保持接口返回顺序，与网格排序互不影响 */
  const tableRows = useMemo(() => [...subFolders, ...rows], [subFolders, rows]);

  const gridSortValue = `${gridSort.key}:${gridSort.desc ? 'desc' : 'asc'}`;

  const openCreate = () => {
    createForm.setFieldsValue({
      name: '',
      mode: 'exam',
      source: 'blank',

      category: category && category !== '__UNCATEGORIZED__' ? category : '',
    });
    setCreateOpen(true);
  };

  const submitCreate = async () => {
    if (creating) return;
    let v: {
      name: string;
      mode: 'survey' | 'exam';
      source?: 'blank' | 'compose' | 'import';
      category?: string;
    };
    try {
      v = await createForm.validateFields();
    } catch {
      return;
    }
    if (v.mode === 'exam' && v.source === 'compose') {

      setCreateOpen(false);
      setComposeCtx({ open: true, name: v.name.trim(), category: v.category?.trim(), parentId });
      return;
    }
    setCreating(true);
    try {
      const payload = {
        name: v.name,
        mode: v.mode,
        category: v.category?.trim() || undefined,
        parentId,
        setting: { ...DEFAULT_SETTING, examSetting: { scoringEnabled: v.mode === 'exam' } },

        survey: { title: v.name, type: 'Survey', attribute: { mode: v.mode }, children: [] },
      };

      const created = await createProject(payload as Parameters<typeof createProject>[0]);
      setCreateOpen(false);
      message.success('已创建');
      setTreeToken((token) => token + 1);
      navigate(`/survey/${created.id}/edit`);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setCreating(false);
    }
  };

  /** 文本导入建卷：先解析后建卷，创建失败不会留下空项目 */
  const handleImportCreate = async ({ preview, format }: ImportSubmitPayload) => {
    const name = String(createForm.getFieldValue('name') ?? '').trim() || '未命名试卷';
    const survey = {
      ...preview.tree,
      title: name,
      description: preview.description ?? preview.tree?.description,
    };
    const created = await createProject({
      name,
      mode: 'exam',
      category: String(createForm.getFieldValue('category') ?? '').trim() || undefined,
      parentId,
      setting: { ...DEFAULT_SETTING, mode: 'exam', examSetting: { scoringEnabled: true } },
      survey,
    } as Parameters<typeof createProject>[0]);
    message.success('已导入 ' + preview.stats.total + ' 题，共 ' + preview.stats.score + ' 分');
    void recordPaperImport({ projectId: created.id, source: format, total: preview.stats.total }).catch(() => undefined);
    setTreeToken((token) => token + 1);
    navigate('/survey/' + created.id + '/edit');
  };

  const submitRename = async () => {
    if (!renaming || renameSaving) return;
    let values: { name: string; category?: string };
    try {
      values = await renameForm.validateFields();
    } catch {
      return;
    }
    const { name, category: nextCategory } = values;
    setRenameSaving(true);
    try {

      await updateProject({ id: renaming.id, name, category: nextCategory?.trim() ?? '' });
      message.success('已重命名');

      setCrumbs((prev) => prev.map((crumb) => (crumb.id === renaming.id ? { ...crumb, name } : crumb)));
      setRenaming(null);
      setTreeToken((token) => token + 1);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setRenameSaving(false);
    }
  };

  /** 开启 / 关闭：POST /api/project/status（project:publish），不再借道整包更新 */
  const setStatus = async (row: ProjectView, next: 0 | 1) => {
    try {
      await updateProjectStatus({ id: row.id, status: next });
      message.success(next === 1 ? '已开启' : '已关闭');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const remove = async (row: ProjectView) => {
    try {
      await deleteProject(row.id);
      message.success('已移入回收站');
      setTreeToken((token) => token + 1);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const toggleSelected = (id: string, checked: boolean) => {
    setSelectedKeys((prev) =>
      checked ? Array.from(new Set([...prev, id])) : prev.filter((item) => item !== id),
    );
  };

  /** 网格模式的全选：只覆盖当前页可选行（跳过文件夹），已选的其它页保留 */
  const allPageSelected =
    selectableIds.length > 0 && selectableIds.every((id) => selectedKeys.includes(id));
  const toggleSelectPage = (checked: boolean) => {
    setSelectedKeys((prev) =>
      checked
        ? Array.from(new Set([...prev, ...selectableIds]))
        : prev.filter((id) => !selectableIds.includes(id)),
    );
  };

  const batchDelete = async () => {
    if (!selectedKeys.length) return;
    const ids = [...selectedKeys];
    setBatchDeleting(true);
    try {

      for (const id of ids) {
        await deleteProject(id);
      }
      message.success(`已删除 ${ids.length} 项`);
      setTreeToken((token) => token + 1);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBatchDeleting(false);
      setSelectedKeys([]);
      await load();
    }
  };

  const enterFolder = (row: ProjectView) => {
    setCrumbs((prev) => [...prev, { id: row.id, name: row.name || '未命名文件夹' }]);

    setCategory(undefined);
    setPage(1);
  };

  const emptyNode = (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={keyword ? '没有匹配的结果' : '还没有考试，点右上角「新建」开始'}
    />
  );

  const openRename = (row: ProjectRow) => {
    renameForm.setFieldsValue({ name: row.name || '', category: row.category ?? '' });
    setRenaming(row);
  };

  /** 复制答题链接：优先 clipboard；非安全上下文/失败时退回 prompt 手动复制 */
  const copyLink = async (row: ProjectView) => {
    const url = `${window.location.origin}/s/${row.id}`;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        window.prompt('请手动复制答题链接', url);
        return;
      }
      message.success('已复制答题链接');
    } catch {
      window.prompt('请手动复制答题链接', url);
    }
  };

  const copyLinkLabel = (row: ProjectRow) =>
    row.setting?.answerSetting?.loginRequired === true ? '复制链接（需登录）' : '复制链接';


  const canBatch = canUpdate || canDelete;

  /** 网格框选：拖动命中的卡片直接写入 selectedKeys，按住 Ctrl/Cmd/Shift 追加；移动端不启用 */
  const { rect } = useMarqueeSelection({
    containerRef: gridRef,
    enabled: canBatch && !isMobile && viewMode === 'grid',
    onSelect: (ids, additive) => {
      setSelectedKeys((prev) => (additive ? Array.from(new Set([...prev, ...ids])) : ids));
    },
  });

  /** 移动端卡片同样逐项 gate：一个动作都没有时整行按钮不渲染；文件夹永远能进入 */
  const mobileHasActions = (row: ProjectRow) =>
    row.mode === 'folder'
      ? true
      : canDetail || canPublish || canUpdate || canData || canPartner;

  /** 网格卡片：点空白处打开（与点名称一致），复选框独立切换选择 */
  const gridCell = (row: ProjectRow) => {
    const isFolder = row.mode === 'folder';
    const openRow = () =>
      isFolder ? enterFolder(row) : navigate(canUpdate ? `/survey/${row.id}/edit` : `/survey/${row.id}`);
    const pending = Number((row as { pendingCount?: number }).pendingCount ?? 0);
    return (
      <GridCell
        key={row.id}
        title={row.name || '(未命名)'}
        marqueeId={isFolder ? undefined : row.id}
        selectable={canBatch && !isFolder}
        selected={selectedKeys.includes(row.id)}
        onSelectChange={(checked) => toggleSelected(row.id, checked)}
        onClick={openRow}
      >
        <GridCellTitle title={row.name}>{row.name || '(未命名)'}</GridCellTitle>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {isFolder ? (
            <Tag color={MODE_COLOR.folder}>文件夹</Tag>
          ) : (
            <>
              <Tag color={row.mode ? MODE_COLOR[row.mode] ?? 'default' : 'default'}>
                {row.mode ? MODE_LABEL[row.mode] ?? row.mode : '—'}
              </Tag>
              <Tag color={row.status === 1 ? 'success' : 'default'}>{row.status === 1 ? '已发布' : '未发布'}</Tag>
            </>
          )}
        </div>
        <GridCellMeta
          items={[
            ...(isFolder
              ? []
              : [
                  {
                    label: '分类',
                    value: row.category || <span style={{ color: 'var(--bp-text-soft)' }}>未分类</span>,
                  },
                ]),
            ...(crumbs.length
              ? [{ label: '文件夹', value: crumbs.map((crumb) => crumb.name).join(' / ') }]
              : []),
            { label: isFolder ? '内容' : '答卷', value: isFolder ? `${row.total ?? 0} 项` : `${row.total ?? 0} 份` },
            ...(row.updateAt
              ? [{ label: '更新', value: row.updateAt }]
              : row.createAt
                ? [{ label: '创建', value: row.createAt }]
                : []),
          ]}
        />
        <GridCellActions>
          <span
            style={{ display: 'contents' }}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            {!isFolder && (
              <>
                {canDetail && <LinkAction onClick={() => navigate(`/survey/${row.id}`)}>设置</LinkAction>}
                {canUpdate && <LinkAction onClick={() => navigate(`/survey/${row.id}/edit`)}>编辑</LinkAction>}
                {canCreate && <LinkAction onClick={() => setCopyTarget(row)}>复制</LinkAction>}
                {canDetail && <LinkAction onClick={() => setExportTarget(row)}>导出</LinkAction>}
                {canData && (
                  <LinkAction
                    onClick={() => navigate(`/survey/${row.id}/data${pending > 0 ? '?gradeStatus=pending' : ''}`)}
                  >
                    {pending > 0 ? `待批改 ${pending}` : '批改'}
                  </LinkAction>
                )}
                {canReport && <LinkAction onClick={() => navigate(`/survey/${row.id}/report`)}>统计</LinkAction>}
                <LinkAction onClick={() => void copyLink(row)}>{copyLinkLabel(row)}</LinkAction>
                {canPublish &&
                  (row.status === 1 ? (
                    <Popconfirm
                      title="关闭后学员将无法打开答题链接"
                      description="已收集的答卷不受影响，可随时重新开启。"
                      okText="关闭"
                      cancelText="取消"
                      onConfirm={() => setStatus(row, 0)}
                    >
                      <LinkAction style={{ color: 'var(--bp-orange)' }}>关闭</LinkAction>
                    </Popconfirm>
                  ) : (
                    <LinkAction onClick={() => setStatus(row, 1)}>开启</LinkAction>
                  ))}
              </>
            )}
            {isFolder && <LinkAction onClick={() => enterFolder(row)}>进入</LinkAction>}
            {canPartner && (
              <LinkAction onClick={() => (isFolder ? setFolderAuth(row) : navigate(`/survey/${row.id}`))}>授权</LinkAction>
            )}
            {canUpdate && <LinkAction onClick={() => openRename(row)}>重命名</LinkAction>}
            {canDelete && (
              <Popconfirm
                title={`删除「${row.name || ''}」？`}
                description="删除后可在回收站找回。"
                okText="删除"
                cancelText="取消"
                onConfirm={() => remove(row)}
              >
                <LinkAction style={{ color: 'var(--bp-orange)' }}>删除</LinkAction>
              </Popconfirm>
            )}
          </span>
        </GridCellActions>
      </GridCell>
    );
  };

  return (
    <>
      <style>{`
        .survey-project-table .ant-table-thead > tr > th { padding: 8px 8px !important; }
        .survey-project-table .ant-table-tbody > tr > td { padding: 6px 8px !important; }
        .survey-project-table .ant-table-tbody > tr { height: 42px; }
      `}</style>


      <div
        style={{
          marginBottom: embedded ? 12 : 18,
          display: 'flex',
          alignItems: isMobile ? 'flex-start' : 'flex-end',

          justifyContent: embedded ? 'flex-end' : 'space-between',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        {!embedded && (
          <div style={{ minWidth: 0, flex: isMobile ? '1 1 100%' : '1 1 auto' }}>
            <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>
              EXAMS / 考试管理
            </div>
            <h2 className="bp-title" style={{ fontSize: 18, margin: '6px 0 0', letterSpacing: '0.06em' }}>
              我的考试与问卷
            </h2>
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 4 }}>
              这里是你创建和参与协作的考试/问卷；题库在「题库中心」，不在此列表。
            </div>
          </div>
        )}
        <Button icon={<DeleteOutlined />} onClick={() => navigate('/project/trash')}>
          回收站
        </Button>
        {canCreate && (
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            新建
          </Button>
        )}
      </div>

      {!embedded && <hr className="bp-dim" style={{ margin: '0 0 16px' }} />}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
        <Breadcrumb
          items={[
            {
              title: (
                <LinkAction onClick={() => {
                  setCrumbs([]);
                  setCategory(undefined);
                  setPage(1);
                }}>
                  全部
                </LinkAction>
              ),
            },
            ...crumbs.map((c, i) => ({
              title:
                i === crumbs.length - 1 ? (
                  c.name
                ) : (
                  <LinkAction onClick={() => {
                    setCrumbs(crumbs.slice(0, i + 1));
                    setCategory(undefined);
                    setPage(1);
                  }}>
                    {c.name}
                  </LinkAction>
                ),
            })),
          ]}
        />
        <div style={{ flex: 1 }} />
        <Input.Search
          allowClear
          placeholder="搜索名称"
          style={{ width: isMobile ? '100%' : 220 }}
          onSearch={(v) => {
            setKeyword(v.trim());
            setPage(1);
          }}
        />
        {(isMobile || viewMode === 'grid') && (
          <Select
            size="small"
            value={gridSortValue}
            onChange={(value) => setGridSort(parseGridSort(String(value)))}
            options={GRID_SORT_OPTIONS}
            style={{ width: isMobile ? '100%' : 156 }}
            aria-label="排序"
          />
        )}
        {!isMobile && viewMode === 'grid' && canBatch && (
          <Button size="small" disabled={selectableIds.length === 0} onClick={() => toggleSelectPage(!allPageSelected)}>
            {allPageSelected ? '取消全选' : '全选本页'}
          </Button>
        )}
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
        <LeftRail mobile={isMobile} storageKey="project-list">
          {isMobile && (
            <button
              type="button"
              onClick={() => setTreeOpen((v) => !v)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 10px',
                marginBottom: treeOpen ? 8 : 0,
                background: 'transparent',
                border: '1px dashed var(--bp-line)',
                color: 'var(--bp-text-soft)',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              <span>文件夹筛选{parentId || category ? '（已启用）' : ''}</span>
              <span style={{ fontSize: 10 }}>{treeOpen ? '收起 ▾' : '展开 ▸'}</span>
            </button>
          )}
          {(!isMobile || treeOpen) && (
          <ProjectTree
            nodes={treeNodes}
            loading={treeLoading}
            selectedId={parentId}
            selectedCategory={category}
            refreshToken={treeToken}
            mode={mode}
            onSelect={(_id, path) => {
              setCrumbs(path);
              setPage(1);
            }}
            onSelectCategory={(next) => {
              setCategory(next);
              setPage(1);
            }}
            onFolderCreated={() => {

              setTreeToken((token) => token + 1);
              void load();
            }}
            canCreate={canCreate}
          />
          )}
        </LeftRail>
        <div style={{ flex: '1 1 auto', width: '100%', minWidth: 0 }}>

      {!isMobile && selectedKeys.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            marginBottom: 12,
            padding: '8px 10px',
            border: '1px dashed var(--bp-line)',
          }}
        >
          <span style={{ fontSize: 12 }}>已选中 {selectedKeys.length} 项</span>
          <div style={{ flex: 1 }} />
          {canUpdate && (
            <Button size="small" onClick={() => setBatchSettingOpen(true)}>
              批量设置
            </Button>
          )}
          {canDelete && (
            <Popconfirm
              title={`删除选中的 ${selectedKeys.length} 个考试/问卷？`}
              description="可在回收站恢复。"
              okText="删除"
              cancelText="取消"
              onConfirm={() => batchDelete()}
            >
              <Button danger size="small" loading={batchDeleting}>
                批量删除
              </Button>
            </Popconfirm>
          )}
          <Button size="small" onClick={() => setSelectedKeys([])}>
            取消选择
          </Button>
        </div>
      )}

      {!isMobile && viewMode === 'grid' ? (
        <Spin spinning={loading}>
          {gridRows.length ? (
            <ListGrid minWidth={280} containerRef={gridRef}>
              <MarqueeOverlay rect={rect} />
              {gridRows.map((row) => gridCell(row))}
            </ListGrid>
          ) : (
            emptyNode
          )}
          <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
            <Pagination {...pager(page, pageSize, total, setPage, setPageSize, (n) => `共 ${n} 项`)} />
          </div>
        </Spin>
      ) : isMobile ? (
        <ProjectMobileList
          loading={loading}
          gridRows={gridRows}
          emptyNode={emptyNode}
          canBatch={canBatch}
          selectedKeys={selectedKeys}
          toggleSelected={toggleSelected}
          canDetail={canDetail}
          canUpdate={canUpdate}
          canCreate={canCreate}
          canData={canData}
          canReport={canReport}
          canPublish={canPublish}
          canPartner={canPartner}
          canDelete={canDelete}
          enterFolder={enterFolder}
          navigate={navigate}
          copyLink={copyLink}
          copyLinkLabel={copyLinkLabel}
          mobileHasActions={mobileHasActions}
          openRename={openRename}
          remove={remove}
          setFolderAuth={setFolderAuth}
          setCopyTarget={setCopyTarget}
          setExportTarget={setExportTarget}
          setStatus={setStatus}
          page={page}
          pageSize={pageSize}
          total={total}
          setPage={setPage}
          setPageSize={setPageSize}
        />
      ) : (
      <ProjectDesktopTable
        loading={loading}
        tableRows={tableRows}
        canBatch={canBatch}
        selectedKeys={selectedKeys}
        setSelectedKeys={setSelectedKeys}
        keyword={keyword}
        page={page}
        pageSize={pageSize}
        total={total}
        setPage={setPage}
        setPageSize={setPageSize}
        canDetail={canDetail}
        canUpdate={canUpdate}
        canCreate={canCreate}
        canData={canData}
        canReport={canReport}
        canPublish={canPublish}
        canPartner={canPartner}
        canDelete={canDelete}
        enterFolder={enterFolder}
        navigate={navigate}
        setCopyTarget={setCopyTarget}
        setExportTarget={setExportTarget}
        copyLink={copyLink}
        copyLinkLabel={copyLinkLabel}
        setStatus={setStatus}
        setFolderAuth={setFolderAuth}
        openRename={openRename}
        remove={remove}
      />
      )}
        </div>
      </div>

      <ProjectListModals
        createOpen={createOpen}
        setCreateOpen={setCreateOpen}
        submitCreate={submitCreate}
        creating={creating}
        createMode={createMode}
        createSource={createSource}
        createName={createName}
        createForm={createForm}
        categoryOptions={categoryOptions}
        handleImportCreate={handleImportCreate}
        composeCtx={composeCtx}
        setComposeCtx={setComposeCtx}
        onRefresh={() => {
          setTreeToken((token) => token + 1);
          void load();
        }}
        folderAuth={folderAuth}
        setFolderAuth={setFolderAuth}
        canPartner={canPartner}
        batchSettingOpen={batchSettingOpen}
        setBatchSettingOpen={setBatchSettingOpen}
        selectedProjects={selectedProjects}
        setSelectedKeys={setSelectedKeys}
        exportTarget={exportTarget}
        setExportTarget={setExportTarget}
        copyTarget={copyTarget}
        setCopyTarget={setCopyTarget}
        copyFolders={copyFolders}
        navigate={navigate}
        renaming={renaming}
        setRenaming={setRenaming}
        submitRename={submitRename}
        renameSaving={renameSaving}
        renameForm={renameForm}
      />

      {isMobile && canBatch && (
        <MobileBatchBar
          allIds={selectableIds}
          selected={selectedKeys}
          onChange={setSelectedKeys}
          unit="项"
          actions={
            <>
              {canUpdate && (
                <Button size="small" onClick={() => setBatchSettingOpen(true)}>
                  批量设置
                </Button>
              )}
              {canDelete && (
                <Popconfirm
                  title={`删除选中的 ${selectedKeys.length} 个考试/问卷？`}
                  description="可在回收站恢复。"
                  okText="删除"
                  cancelText="取消"
                  onConfirm={() => batchDelete()}
                >
                  <Button danger size="small" loading={batchDeleting}>
                    批量删除
                  </Button>
                </Popconfirm>
              )}
            </>
          }
        />
      )}
    </>
  );
}

/** 「我的考试」入口：按权限分成两种视图，权限判断统一走 auth/permissions 的 can() */
export default function ProjectList({
  embedded = false,
  mode,
}: {
  embedded?: boolean;

  mode?: 'exam' | 'survey';
}) {
  const [authorities, setAuthorities] = useState<string[]>();

  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
  }, []);


  if (!authorities) {
    return (
      <div style={{ padding: 60, textAlign: 'center' }}>
        <Spin />
      </div>
    );
  }

  const isManager = can(authorities, PERMISSION_CODES.projectUpdate);
  const canList = can(authorities, PERMISSION_CODES.projectList);

  if (!isManager && canList) {
    return <StudentProjectList authorities={authorities} embedded={embedded} mode={mode} />;
  }

  return <ManagerProjectList authorities={authorities} embedded={embedded} mode={mode} />;
}
