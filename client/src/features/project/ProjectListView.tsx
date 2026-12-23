import { appMessage as message, appModal } from '../../utils/antdFeedback';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AutoComplete, Breadcrumb, Button, Checkbox, Dropdown, Empty, Form, Input, Modal, Pagination, Popconfirm, Segmented, Select, Space, Spin, Table, Tag } from 'antd';
import { DeleteOutlined, FolderOutlined, PlusOutlined } from '@ant-design/icons';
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
import BatchSettingModal from './BatchSettingModal';
import ImportWizard, { type ImportSubmitPayload } from '../import/ImportWizard';
import ComposePanel from '../compose/ComposePage';
import { recordPaperImport } from '../../api/import';
import FolderAuthModal from './FolderAuthModal';
import ProjectExportModal, { type ProjectExportTarget } from './ProjectExportModal';
import ProjectCopyModal, { type ProjectCopyTarget } from './ProjectCopyModal';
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




const STUDENT_PAGE_SIZE = 200;

const STUDENT_MAX_PAGES = 10;

/** 学员视图：只有 project:list / project:detail、没有 project:update 的账号（学生 / 只读协作者） */
function StudentProjectList({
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

  const canAnswer = can(authorities, PERMISSION_CODES.projectAnswer);

  const [rows, setRows] = useState<ProjectView[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [sortKey, setSortKey] = useState<'name' | 'status' | 'createAt'>();
  const [sortDesc, setSortDesc] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);

  /** 列表接口只能在服务端按名称/父级/类型过滤，没法排除文件夹；而且后端把文件夹排在 */
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const all: ProjectView[] = [];
      for (let current = 1; current <= STUDENT_MAX_PAGES; current += 1) {

        const res = await listProjects({ current, pageSize: STUDENT_PAGE_SIZE, flat: true });
        all.push(...res.data);

        if (res.data.length < STUDENT_PAGE_SIZE || all.length >= res.total) break;
      }
      setRows(
        all.filter((row) => {
          if (row.mode === 'folder') return false;
          if (mode === 'exam') return row.mode === 'exam';
          if (mode === 'survey') return row.mode === 'survey';
          return true;
        }),
      );
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = keyword
    ? rows.filter((row) => (row.name || '').toLowerCase().includes(keyword.toLowerCase()))
    : rows;
  const sorted = (() => {
    if (!sortKey) return filtered;
    const arr = [...filtered];
    arr.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') cmp = (a.name || '').localeCompare(b.name || '', 'zh-CN');
      else if (sortKey === 'status') cmp = (a.status ?? 0) - (b.status ?? 0);
      else cmp = String(a.createAt || '').localeCompare(String(b.createAt || ''));
      return sortDesc ? -cmp : cmp;
    });
    return arr;
  })();
  const paged = sorted.slice((page - 1) * pageSize, page * pageSize);

  /** 公开答题页：/api/public/projectOutline 用项目 id 就能取题，不需要 project:detail */
  const start = (row: ProjectView) => navigate(`/s/${row.id}`);

  const statusTag = (row: ProjectView) => (
    <Tag color={row.status === 1 ? 'success' : 'default'}>{row.status === 1 ? '已发布' : '未发布'}</Tag>
  );

  const emptyNode = (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>{keyword ? '没有匹配的结果' : mode === 'survey' ? '还没有分配给你的问卷' : '还没有分配给你的考试'}</span>
          {!keyword && (
            <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
              {mode === 'survey'
                ? '请联系老师把问卷分配到你的班级（班级管理 → 班级资源 → 考试/问卷）'
                : '请联系老师把考试分配到你的班级（班级管理 → 班级资源 → 考试/问卷）'}
            </span>
          )}
        </div>
      }
    />
  );

  return (
    <>
      {!embedded && (
        <>
          <div style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>
              EXAMS / 考试安排
            </div>
            <h2 className="bp-title" style={{ fontSize: 18, margin: '6px 0 0', letterSpacing: '0.06em' }}>
              考试安排
            </h2>
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 4 }}>
              这里是被分配给你参加的考试；点「开始答题」直接进入答题页。
            </div>
          </div>

          <hr className="bp-dim" style={{ margin: '0 0 16px' }} />
        </>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>共 {filtered.length} 项</span>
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
      </div>

      {isMobile ? (
        <>
          <Spin spinning={loading}>
            {paged.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {paged.map((row) => (
                  <div
                    key={row.id}
                    className="bp-card"
                    style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          fontSize: 14,
                        }}
                      >
                        {row.name || '(未命名)'}
                      </span>
                      {statusTag(row)}
                    </div>
                    {row.createAt && (
                      <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
                        创建于 {row.createAt}
                      </div>
                    )}
                    {canAnswer ? (
                      <Button
                        type="primary"
                        style={{ height: 38, paddingInline: 0 }}
                        onClick={() => start(row)}
                      >
                        开始答题
                      </Button>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>未开放作答</span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              emptyNode
            )}
          </Spin>
          {filtered.length > pageSize && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
              <Pagination
                simple
                current={page}
                pageSize={pageSize}
                total={filtered.length}
                onChange={(p, s) => {
                  setPage(p);
                  setPageSize(s);
                }}
              />
            </div>
          )}
        </>
      ) : (
        <Table<ProjectView>
          rowKey="id"
          size="middle"
          loading={loading}
          dataSource={paged}
          locale={{ emptyText: emptyNode }}
          pagination={pager(page, pageSize, filtered.length, setPage, setPageSize, (n) => `共 ${n} 项`)}
          onChange={(_pagination, _filters, sorter) => {
            const single = Array.isArray(sorter) ? sorter[0] : sorter;
            if (!single || !single.order) {
              setSortKey(undefined);
              setSortDesc(false);
            } else {
              setSortKey(single.field as 'name' | 'status' | 'createAt');
              setSortDesc(single.order === 'descend');
            }
            setPage(1);
          }}
          columns={[
            {
              title: '名称',
              dataIndex: 'name',
              sorter: true,
              sortOrder: sortKey === 'name' ? (sortDesc ? 'descend' : 'ascend') : null,
              render: (_: unknown, row) => row.name || '(未命名)',
            },
            {
              title: '状态',
              dataIndex: 'status',
              width: 100,
              sorter: true,
              sortOrder: sortKey === 'status' ? (sortDesc ? 'descend' : 'ascend') : null,
              render: (_: unknown, row) => statusTag(row),
            },
            {
              title: '创建时间',
              dataIndex: 'createAt',
              width: 170,
              sorter: true,
              sortOrder: sortKey === 'createAt' ? (sortDesc ? 'descend' : 'ascend') : null,
            },
            {
              title: '操作',
              width: 140,
              render: (_: unknown, row) =>
                canAnswer ? (
                  <Button type="primary" size="small" onClick={() => start(row)}>
                    开始答题
                  </Button>
                ) : (
                  <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>未开放作答</span>
                ),
            },
          ]}
        />
      )}
    </>
  );
}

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
        <>
          <Spin spinning={loading}>
            {gridRows.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {gridRows.map((row) => (
                  <div
                    key={row.id}
                    className="bp-card"
                    style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {canBatch && row.mode !== 'folder' && (
                        <Checkbox
                          checked={selectedKeys.includes(row.id)}
                          onChange={(e) => toggleSelected(row.id, e.target.checked)}
                        />
                      )}
                      <LinkAction
                        style={{
                          flex: 1,
                          minWidth: 0,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          fontSize: 14,
                        }}
                        onClick={() =>
                          row.mode === 'folder'
                            ? enterFolder(row)
                            : navigate(canUpdate ? `/survey/${row.id}/edit` : `/survey/${row.id}`)
                        }
                      >
                        {row.name || '(未命名)'}
                      </LinkAction>
                      <Tag color={row.mode ? MODE_COLOR[row.mode] ?? 'default' : 'default'}>
                        {row.mode ? MODE_LABEL[row.mode] ?? row.mode : '—'}
                      </Tag>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 12,
                        color: 'var(--bp-text-soft)',
                      }}
                    >
                      {row.mode === 'folder' ? (
                        <span>{row.total ?? 0} 项</span>
                      ) : (
                        <>
                          <Tag color={row.status === 1 ? 'success' : 'default'}>
                            {row.status === 1 ? '收集中' : '未发布'}
                          </Tag>
                          <span>{row.total ?? 0} 份答卷</span>
                          <div style={{ flex: 1 }} />
                          <LinkAction onClick={() => void copyLink(row)}>{copyLinkLabel(row)}</LinkAction>
                        </>
                      )}
                    </div>

                    {mobileHasActions(row) && (
                      <div style={{ display: 'flex', gap: 8 }}>
                        {row.mode === 'folder' ? (
                          <>
                            <Button
                              type="primary"
                              style={{ flex: 1, height: 38, paddingInline: 0 }}
                              onClick={() => enterFolder(row)}
                            >
                              进入
                            </Button>
                            {canUpdate && (
                              <Button
                                style={{ flex: 1, height: 38, paddingInline: 0 }}
                                onClick={() => openRename(row)}
                              >
                                重命名
                              </Button>
                            )}
                            {canDelete && (
                              <Popconfirm
                                title={`删除「${row.name || ''}」？`}
                                description="删除后可在回收站找回。"
                                okText="删除"
                                cancelText="取消"
                                onConfirm={() => remove(row)}
                              >
                                <Button danger style={{ flex: 1, height: 38, paddingInline: 0 }}>
                                  删除
                                </Button>
                              </Popconfirm>
                            )}
                            {canPartner && (
                              <Button
                                style={{ flex: 1, height: 38, paddingInline: 0 }}
                                onClick={() => setFolderAuth(row)}
                              >
                                授权
                              </Button>
                            )}
                          </>
                        ) : (
                          <>


                            {canData &&
                              (() => {
                                const pending = Number((row as { pendingCount?: number }).pendingCount ?? 0);
                                return (
                                  <Button
                                    style={{ flex: 1, height: 40, paddingInline: 0 }}
                                    onClick={() =>
                                      navigate(`/survey/${row.id}/data${pending > 0 ? '?gradeStatus=pending' : ''}`)
                                    }
                                  >
                                    {pending > 0 ? `待批改 ${pending}` : '数据'}
                                  </Button>
                                );
                              })()}
                            {canReport && (
                              <Button
                                style={{ flex: 1, height: 40, paddingInline: 0 }}
                                onClick={() => navigate(`/survey/${row.id}/report`)}
                              >
                                统计
                              </Button>
                            )}
                            <Dropdown
                              trigger={['click']}
                              menu={{
                                items: [
                                  canDetail ? { key: 'setting', label: '设置' } : null,
                                  canUpdate ? { key: 'edit', label: '编辑' } : null,
                                  canCreate ? { key: 'copy', label: '复制' } : null,
                                  canDetail ? { key: 'export', label: '导出' } : null,
                                  canPartner ? { key: 'auth', label: '授权' } : null,
                                  canPublish
                                    ? { key: 'status', label: row.status === 1 ? '关闭（停止收集）' : '开启' }
                                    : null,
                                  canDelete ? { key: 'delete', label: '删除', danger: true } : null,
                                ].filter(Boolean) as { key: string; label: string; danger?: boolean }[],
                                onClick: ({ key }) => {
                                  if (key === 'setting') navigate(`/survey/${row.id}`);
                                  if (key === 'edit') navigate(`/survey/${row.id}/edit`);
                                  if (key === 'copy') setCopyTarget(row);
                                  if (key === 'export') setExportTarget(row);
                                  if (key === 'auth') navigate(`/survey/${row.id}`);
                                  if (key === 'status') void setStatus(row, row.status === 1 ? 0 : 1);
                                  if (key === 'delete') {
                                    appModal.confirm({
                                      title: `删除「${row.name || ''}」？`,
                                      content: '删除后可在回收站找回。',
                                      okText: '删除',
                                      cancelText: '取消',
                                      okButtonProps: { danger: true },
                                      onOk: () => void remove(row),
                                    });
                                  }
                                },
                              }}
                            >
                              <Button style={{ flex: 1, height: 40, paddingInline: 0 }}>更多</Button>
                            </Dropdown>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              emptyNode
            )}
          </Spin>
          {gridRows.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginTop: 12,
              }}
            >
              <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>共 {total} 项</span>
              {total > pageSize && (
                <Pagination
                  simple
                  current={page}
                  pageSize={pageSize}
                  total={total}
                  onChange={(p, s) => {
                    setPage(p);
                    setPageSize(s);
                  }}
                />
              )}
            </div>
          )}
        </>
      ) : (
      <Table<ProjectRow>
        rowKey="id"
        className="survey-project-table"
        size="small"
        loading={loading}
        dataSource={tableRows}
        scroll={{ x: 1040 }}
        rowSelection={
          canBatch
            ? {
                selectedRowKeys: selectedKeys,
                onChange: (keys) => setSelectedKeys(keys.map(String)),
                getCheckboxProps: (row) => ({ disabled: row.mode === 'folder' }),
              }
            : undefined
        }
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={keyword ? '没有匹配的结果' : '还没有考试，点右上角「新建」开始'}
            />
          ),
        }}
        pagination={pager(page, pageSize, total, setPage, setPageSize, (n) => `共 ${n} 项`)}
        columns={[
          {
            title: '名称',
            dataIndex: 'name',
            ellipsis: true,
            render: (_: unknown, row) =>
              row.mode === 'folder' ? (
                <Space style={{ cursor: 'pointer', maxWidth: '100%' }} onClick={() => enterFolder(row)}>
                  <FolderOutlined style={{ color: 'var(--bp-text-soft)' }} />
                  <span
                    title={row.name}
                    style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    {row.name}
                  </span>
                </Space>
              ) : (
                <LinkAction
                  title={row.name}
                  style={{
                    display: 'inline-block',
                    maxWidth: '100%',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    verticalAlign: 'bottom',
                  }}
                  onClick={() => navigate(canUpdate ? `/survey/${row.id}/edit` : `/survey/${row.id}`)}
                >
                  {row.name || '(未命名)'}
                </LinkAction>
              ),
          },
          {
            title: '类型',
            dataIndex: 'mode',
            width: 78,
            render: (mode: ProjectMode) => (
              <Tag color={MODE_COLOR[mode] ?? 'default'}>{MODE_LABEL[mode] ?? mode}</Tag>
            ),
          },
          {
            title: '分类',
            dataIndex: 'category',
            width: 110,
            ellipsis: true,
            render: (value: string | undefined, row) =>
              row.mode === 'folder' ? (
                <span style={{ color: 'var(--bp-text-soft)' }}>—</span>
              ) : (
                value || <span style={{ color: 'var(--bp-text-soft)' }}>未分类</span>
              ),
          },
          {
            title: '状态',
            dataIndex: 'status',
            width: 86,
            render: (status: number, row) =>
              row.mode === 'folder' ? (
                <span style={{ color: 'var(--bp-text-soft)' }}>{row.total ?? 0} 项</span>
              ) : (
                <Tag color={status === 1 ? 'success' : 'default'}>{status === 1 ? '已发布' : '未发布'}</Tag>
              ),
          },
          {
            title: '答卷',
            dataIndex: 'total',
            width: 76,
            render: (v: number, row) => (row.mode === 'folder' ? '—' : `${v ?? 0} 份`),
          },
          {
            title: '创建时间',
            dataIndex: 'createAt',
            width: 150,
            render: (value: string | undefined, row) =>
              row.mode === 'folder' ? <span style={{ color: 'var(--bp-text-soft)' }}>—</span> : value,
          },
          {
            title: '操作',
            width: 460,
            render: (_: unknown, row) => (
              <Space size={10} wrap>
                {row.mode === 'folder' && <LinkAction onClick={() => enterFolder(row)}>进入</LinkAction>}
                {row.mode !== 'folder' && (
                  <>
                    {canDetail && (
                      <LinkAction onClick={() => navigate(`/survey/${row.id}`)}>设置</LinkAction>
                    )}
                    {canUpdate && (
                      <LinkAction onClick={() => navigate(`/survey/${row.id}/edit`)}>编辑</LinkAction>
                    )}
                    {canCreate && (
                      <LinkAction onClick={() => setCopyTarget(row)}>复制</LinkAction>
                    )}
                    {canDetail && (
                      <LinkAction onClick={() => setExportTarget(row)}>导出</LinkAction>
                    )}
                    {canData && (
                      <LinkAction
                        onClick={() =>
                          navigate(
                            `/survey/${row.id}/data${
                              Number((row as { pendingCount?: number }).pendingCount ?? 0) > 0
                                ? '?gradeStatus=pending'
                                : ''
                            }`,
                          )
                        }
                      >
                        {Number((row as { pendingCount?: number }).pendingCount ?? 0) > 0
                          ? `待批改 ${Number((row as { pendingCount?: number }).pendingCount)}`
                          : '批改'}
                      </LinkAction>
                    )}
                    {canReport && (
                      <LinkAction onClick={() => navigate(`/survey/${row.id}/report`)}>统计</LinkAction>
                    )}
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
                {canPartner && (
                  <LinkAction
                    onClick={() =>
                      row.mode === 'folder' ? setFolderAuth(row) : navigate(`/survey/${row.id}`)
                    }
                  >
                    授权
                  </LinkAction>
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
              </Space>
            ),
          },
        ]}
      />
      )}
        </div>
      </div>

      <Modal
        title="新建"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={submitCreate}
        confirmLoading={creating}
        okText={createMode === 'exam' && createSource === 'compose' ? '下一步' : '创建'}
        cancelText="取消"
        destroyOnHidden
        width={createMode === 'exam' && createSource === 'import' ? 'min(980px, 96vw)' : 'min(560px, 94vw)'}
        footer={createMode === 'exam' && createSource === 'import' ? null : undefined}
        styles={{ body: { maxHeight: '72vh', overflowY: 'auto' } }}
      >
        <Form form={createForm} layout="vertical" preserve={false}>
          <Form.Item name="name" label="名称" rules={[{ required: true, message: '请填写名称' }]}>
            <Input placeholder="例如：2026 年第一季度安全培训考试" maxLength={120} />
          </Form.Item>
          <Form.Item name="mode" label="类型" rules={[{ required: true }]}>
            <Segmented
              options={[
                { label: '考试', value: 'exam' },
                { label: '问卷', value: 'survey' },
              ]}
            />
          </Form.Item>
          {createMode === 'survey' ? (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 14 }}
              title="问卷：适合收集、调研、报名"
              description="默认不判分；有回收上限、截止时间、匿名/登录和选项统计。需要成绩、排名、考试控制请选考试。"
            />
          ) : (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 14 }}
              title="考试：适合测验、考核、练习"
              description="默认计分；支持限时、切屏、排名、成绩单、补考和正确率分析。"
            />
          )}
          <Form.Item name="category" label="分类" extra="可自由输入；留空表示未分类">
            <AutoComplete
              allowClear
              placeholder="例如：保育员 / 养老护理员 / 育婴员"
              options={categoryOptions.map((name) => ({ value: name }))}
            />
          </Form.Item>
          {createMode === 'exam' && (
            <Form.Item name="source" label="新建方式">
              <Segmented
                options={[
                  { label: '空白新建', value: 'blank' },
                  { label: '从题库组卷', value: 'compose' },
                  { label: '导入试卷', value: 'import' },
                ]}
              />
            </Form.Item>
          )}
          {createMode === 'exam' && createSource === 'import' && (
            <div style={{ marginTop: -4 }}>
              <ImportWizard
                embedded
                open={createOpen}
                target="paper"
                formats={['word', 'excel', 'text', 'json', 'ai']}
                paperName={(createName || '').trim() || '未命名试卷'}
                onClose={() => setCreateOpen(false)}
                onSubmit={handleImportCreate}
              />
            </div>
          )}
        </Form>
      </Modal>

      <ComposePanel
        open={composeCtx.open}
        initialName={composeCtx.name}
        category={composeCtx.category}
        parentId={composeCtx.parentId}
        onClose={() => setComposeCtx((ctx) => ({ ...ctx, open: false }))}
        onCreated={() => {
          setTreeToken((token) => token + 1);
          void load();
        }}
      />

      <FolderAuthModal
        open={Boolean(folderAuth)}
        folderId={folderAuth?.id}
        folderName={folderAuth?.name}
        canManage={canPartner}
        onClose={() => setFolderAuth(null)}
      />

      <BatchSettingModal
        open={batchSettingOpen}
        projects={selectedProjects}
        onCancel={() => setBatchSettingOpen(false)}
        onUpdated={() => {
          setBatchSettingOpen(false);
          setSelectedKeys([]);

          setTreeToken((token) => token + 1);
          void load();
        }}
      />

      <ProjectExportModal target={exportTarget} onClose={() => setExportTarget(null)} />

      <ProjectCopyModal
        target={copyTarget}
        categories={categoryOptions}
        folders={copyFolders}
        onClose={() => setCopyTarget(null)}
        onCopied={(created, openEditor) => {
          setCopyTarget(null);
          setTreeToken((token) => token + 1);
          if (openEditor && created?.id) {
            navigate(`/survey/${created.id}/edit`);
          } else {
            void load();
          }
        }}
      />

      <Modal
        title="重命名"
        open={!!renaming}
        onCancel={() => setRenaming(null)}
        onOk={submitRename}
        confirmLoading={renameSaving}
        okText="确定"
        cancelText="取消"
        destroyOnHidden
      >
        <Form form={renameForm} layout="vertical" preserve={false}>
          <Form.Item name="name" label="名称" rules={[{ required: true, message: '请填写名称' }]}>
            <Input maxLength={120} />
          </Form.Item>
          {renaming?.mode !== 'folder' && (
            <Form.Item name="category" label="分类" extra="可自由输入；留空表示未分类">
              <AutoComplete
                allowClear
                placeholder="例如：保育员 / 养老护理员 / 育婴员"
                options={categoryOptions.map((name) => ({ value: name }))}
              />
            </Form.Item>
          )}
        </Form>
      </Modal>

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
