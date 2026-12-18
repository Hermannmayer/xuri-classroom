import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  App,
  Button,
  Checkbox,
  DatePicker,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Spin,
  Segmented,
  Select,
  Space,
  Switch,
  Table,
  Tag,
} from 'antd';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useTheme } from '../../theme/ThemeProvider';
import type { ColumnsType } from 'antd/es/table';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import QRCode from 'qrcode';
import { get, getWithPagination, post } from '../../api';
import type { ProjectMode, ProjectView } from '../../api';
import LinkAction from '../../components/LinkAction';
import MobileBatchBar from '../../components/MobileBatchBar';
import TableScrollRegion from '../../components/TableScrollRegion';
import ClassAnswersDrawer from './ClassAnswersDrawer';
import ClassFilesPanel from './ClassFilesPanel';
import ProjectBriefDrawer from './ProjectBriefDrawer';


interface RepoView {
  id: string;
  name?: string;
  mode?: string;
  isPractice?: boolean;
}

interface ProjectTreeNode {
  id: string;
  name?: string;
  mode?: ProjectMode;
  children?: ProjectTreeNode[];
}


type ResourceKind = 'project' | 'repo' | 'file';


interface ClassResource {
  id: string;
  classId?: string;
  className?: string;
  resourceType?: string;
  resourceId?: string;
  shareToken?: string;
  settings?: ClassResourceSetting;
  resourceName?: string;
  resourceMode?: ProjectMode;

  status?: number | null;

  startAt?: string | number;
  endAt?: string | number;
  globalStartAt?: string | number;
  globalEndAt?: string | number;
  assignedBy?: string;
  assignedByName?: string;
  answerCount?: number;

  effectiveStatus?: 'CLOSED' | 'NOT_STARTED' | 'OPEN' | 'ENDED';
}

interface ClassResourceSetting {
  extraAttempts?: number | null;
  answerAnalysis?: boolean | null;
  practiceEnabled?: boolean | null;
  source?: 'MANUAL' | 'SCHEDULE';
  scheduleAccessMode?: string;
  scheduleItemId?: string;
  scheduleTitle?: string;
  lessonDate?: string;
}

interface WindowValues {
  window?: [Dayjs | null, Dayjs | null] | null;
  status?: boolean;
  extraAttempts?: number | null;
  answerAnalysis?: 'inherit' | 'yes' | 'no';
  practiceEnabled?: boolean;
  source?: 'MANUAL' | 'SCHEDULE';
  scheduleAccessMode?: string;
  scheduleTitle?: string;
  lessonDate?: string;
}

interface AssignValues extends WindowValues {
  resourceIds?: string[];
}

const EFFECTIVE_META: Record<string, { label: string; color: string }> = {
  CLOSED: { label: '已关闭', color: 'default' },
  NOT_STARTED: { label: '未开始', color: 'blue' },
  OPEN: { label: '进行中', color: 'success' },
  ENDED: { label: '已结束', color: 'warning' },
};

const MODE_META: Partial<Record<ProjectMode, { label: string; color: string }>> = {
  exam: { label: '考试', color: 'orange' },
  survey: { label: '问卷', color: 'blue' },
};

/** 题库的类型文案：练习库优先，其次按 mode 显示考试/问卷 */
function repoTypeLabel(repo: RepoView) {
  if (repo.isPractice) return '练习库';
  if (repo.mode === 'exam') return '考试';
  if (repo.mode === 'survey') return '问卷';
  return '题库';
}

function rangeText(start?: string | number, end?: string | number, emptyLabel = '不限') {
  if (!start && !end) {
    return <span style={{ color: 'var(--bp-text-soft)' }}>{emptyLabel}</span>;
  }
  const fmt = (value?: string | number) =>
    value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '不限';
  return `${fmt(start)} ~ ${fmt(end)}`;
}

function isForbidden(error: unknown) {
  return (error as { code?: number } | undefined)?.code === 403;
}

/** 班级资源面板：考试/问卷（project）、题库（repo）与资料（file）三类 */
export default function ClassResourcesPanel({
  classId,
  manageable,
}: {
  classId: string;

  manageable: boolean;
}) {
  const { message } = App.useApp();
  const navigate = useNavigate();

  const [kind, setKind] = useState<ResourceKind>('project');
  const [rows, setRows] = useState<ClassResource[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [forbidden, setForbidden] = useState(false);

  const [projects, setProjects] = useState<ProjectView[]>([]);
  const [projectLoading, setProjectLoading] = useState(false);
  const [repos, setRepos] = useState<RepoView[]>([]);
  const [repoLoading, setRepoLoading] = useState(false);

  const [assignOpen, setAssignOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkRow, setLinkRow] = useState<ClassResource>();
  const [linkToken, setLinkToken] = useState<string>('');
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkQr, setLinkQr] = useState<string>();
  const [answersRow, setAnswersRow] = useState<ClassResource>();
  const [repoAnswersRow, setRepoAnswersRow] = useState<ClassResource>();

  const [briefRow, setBriefRow] = useState<ClassResource>();
  const [selectedResourceIds, setSelectedResourceIds] = useState<string[]>([]);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchSaving, setBatchSaving] = useState(false);
  const [batchForm] = Form.useForm<WindowValues>();
  const [assignSaving, setAssignSaving] = useState(false);
  const [assignForm] = Form.useForm<AssignValues>();

  const [editing, setEditing] = useState<ClassResource | null>(null);
  const isMobile = useIsMobile();
  const [editSaving, setEditSaving] = useState(false);
  const [editForm] = Form.useForm<WindowValues>();

  const load = useCallback(async () => {
    if (!classId) {
      setRows([]);
      return;
    }
    if (kind === 'file') {
      setRows([]);
      setLoadError(undefined);
      return;
    }
    setLoading(true);
    setLoadError(undefined);
    try {
      const list = await get<ClassResource[]>('/api/teaching/classes/resources', {
        deptId: classId,
        resourceType: kind,
      });
      setRows(Array.isArray(list) ? list : []);
      setForbidden(false);
    } catch (e) {
      if (isForbidden(e)) {
        setForbidden(true);
        setLoadError(undefined);
        setRows([]);
        return;
      }
      const text = (e as Error).message || '读取班级资源失败';
      setLoadError(text);
      message.error(text);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [classId, kind, message]);

  useEffect(() => {
    void load();
  }, [load]);


  useEffect(() => {
    setRows([]);
    setProjects([]);
    setRepos([]);
    setSelectedResourceIds([]);
    setForbidden(false);
    setAssignOpen(false);
    setEditing(null);
  }, [kind, classId]);

  /** 已分配的项目：添加时禁用，避免重复分配 */
  const assignedIds = useMemo(
    () => new Set(rows.map((row) => row.resourceId).filter(Boolean) as string[]),
    [rows],
  );

  /** 当前类型的可选项：project=考试/问卷，repo=题库 */
  const resourceOptions = useMemo(() => {
    if (kind === 'project') {
      return projects
        .filter((project) => project.mode !== 'folder')
        .map((project) => {
          const meta = project.mode ? MODE_META[project.mode] : undefined;
          return {
            value: project.id,
            label: `${project.name || '(未命名)'}（${meta?.label ?? '项目'}）`,
            disabled: assignedIds.has(project.id),
          };
        });
    }
    return repos.map((repo) => ({
      value: repo.id,
      label: `${repo.name || '(未命名题库)'}（${repoTypeLabel(repo)}）`,
      disabled: assignedIds.has(repo.id),
    }));
  }, [kind, projects, repos, assignedIds]);

  const optionLoading = kind === 'project' ? projectLoading : repoLoading;

  const loadProjects = useCallback(async () => {
    setProjectLoading(true);
    try {

      const tree = await get<ProjectTreeNode[]>('/api/project/tree');
      const flat: ProjectView[] = [];
      const walk = (nodes: ProjectTreeNode[]) => {
        for (const node of nodes ?? []) {
          if (node.mode && node.mode !== 'folder') {
            flat.push({ id: node.id, name: node.name, mode: node.mode } as ProjectView);
          }
          walk(node.children ?? []);
        }
      };
      walk(Array.isArray(tree) ? tree : []);
      setProjects(flat);
    } catch (e) {
      message.error((e as Error).message);
      setProjects([]);
    } finally {
      setProjectLoading(false);
    }
  }, [message]);

  const loadRepos = useCallback(async () => {
    setRepoLoading(true);
    try {
      const res = await getWithPagination<RepoView>('/api/repo/list', { current: 1, pageSize: 200 });
      const list = Array.isArray(res?.data) ? res.data : [];

      setRepos(list.filter((repo) => Boolean(repo?.id)));
    } catch (e) {
      message.error((e as Error).message);
      setRepos([]);
    } finally {
      setRepoLoading(false);
    }
  }, [message]);


  useEffect(() => {
    if (!assignOpen) return;
    assignForm.resetFields();
    assignForm.setFieldsValue({ status: true, resourceIds: [] });
    if (kind === 'project') void loadProjects();
    else void loadRepos();
  }, [assignOpen, kind, assignForm, loadProjects, loadRepos]);


  useEffect(() => {
    if (!editing) return;
    editForm.setFieldsValue({
      window:
        editing.startAt || editing.endAt
          ? [editing.startAt ? dayjs(editing.startAt) : null, editing.endAt ? dayjs(editing.endAt) : null]
          : undefined,
      status: editing.status !== 0,
      extraAttempts: editing.settings?.extraAttempts ?? undefined,
      answerAnalysis:
        editing.settings?.answerAnalysis === true
          ? 'yes'
          : editing.settings?.answerAnalysis === false
            ? 'no'
            : 'inherit',
      practiceEnabled: editing.settings?.practiceEnabled !== false,
    });
  }, [editing, editForm]);

  const submitAssign = async () => {
    if (!classId || assignSaving) return;
    let values: AssignValues;
    try {
      values = await assignForm.validateFields();
    } catch {
      return;
    }
    const ids = values.resourceIds ?? [];
    if (ids.length === 0) {
      message.warning(kind === 'repo' ? '请选择要分配的题库' : '请选择要分配的考试或问卷');
      return;
    }
    const [from, to] = values.window ?? [];
    setAssignSaving(true);
    try {
      await post('/api/teaching/classes/resources/assign', {
        classId,
        resourceType: kind,
        resourceIds: ids,

        startAt: from ? from.valueOf() : null,
        endAt: to ? to.valueOf() : null,
        status: values.status === false ? 0 : 1,
      });
      message.success('已分配 ' + ids.length + ' 个' + (kind === 'repo' ? '题库' : '考试/问卷'));
      setAssignOpen(false);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setAssignSaving(false);
    }
  };

  const openBatch = () => {
    if (!selectedResourceIds.length) return;
    batchForm.resetFields();
    batchForm.setFieldsValue({ status: true, answerAnalysis: 'inherit', practiceEnabled: true });
    setBatchOpen(true);
  };

  const submitBatch = async () => {
    if (!selectedResourceIds.length || batchSaving) return;
    let values: WindowValues;
    try {
      values = await batchForm.validateFields();
    } catch {
      return;
    }
    const [from, to] = values.window ?? [];
    setBatchSaving(true);
    try {
      for (const id of selectedResourceIds) {
        await post('/api/teaching/classes/resources/update', {
          id,
          startAt: from ? from.valueOf() : null,
          endAt: to ? to.valueOf() : null,
          status: values.status === false ? 0 : 1,
          settings:
            kind === 'repo'
              ? { practiceEnabled: values.practiceEnabled !== false }
              : {
                  extraAttempts: values.extraAttempts ?? null,
                  answerAnalysis:
                    values.answerAnalysis === 'inherit' ? null : values.answerAnalysis === 'yes',
                },
        });
      }
      message.success('已批量更新 ' + selectedResourceIds.length + ' 项');
      setBatchOpen(false);
      setSelectedResourceIds([]);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBatchSaving(false);
    }
  };

  const removeBatch = async () => {
    if (!selectedResourceIds.length) return;
    try {
      for (const id of selectedResourceIds) {
        await post('/api/teaching/classes/resources/delete', { id });
      }
      message.success('已移除 ' + selectedResourceIds.length + ' 项');
      setSelectedResourceIds([]);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const submitEdit = async () => {
    if (!editing || editSaving) return;
    let values: WindowValues;
    try {
      values = await editForm.validateFields();
    } catch {
      return;
    }
    const [from, to] = values.window ?? [];
    setEditSaving(true);
    try {
      await post('/api/teaching/classes/resources/update', {
        id: editing.id,
        startAt: from ? from.valueOf() : null,
        endAt: to ? to.valueOf() : null,
        status: values.status === false ? 0 : 1,
        settings:
          kind === 'repo'
            ? { practiceEnabled: values.practiceEnabled !== false }
            : {
                extraAttempts: values.extraAttempts ?? null,
                answerAnalysis:
                  values.answerAnalysis === 'inherit' ? null : values.answerAnalysis === 'yes',
              },
      });
      message.success('已保存班级设置');
      setEditing(null);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setEditSaving(false);
    }
  };

  const remove = async (row: ClassResource) => {
    try {
      await post('/api/teaching/classes/resources/delete', { id: row.id });
      message.success('已移除「' + (row.resourceName || (kind === 'repo' ? '该题库' : '该考试/问卷')) + '」');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const openClassLink = async (row: ClassResource) => {
    setLinkRow(row);
    setLinkOpen(true);
    setLinkLoading(true);
    setLinkToken(row.shareToken || '');
    try {
      const res = await post<{ token: string }>('/api/teaching/classes/resources/link', {
        classId: row.classId || classId,
        resourceId: row.resourceId,
      });
      setLinkToken(res?.token || '');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLinkLoading(false);
    }
  };

  const classLink = linkRow?.resourceId && linkToken
    ? window.location.origin + '/s/' + linkRow.resourceId + '?classToken=' + encodeURIComponent(linkToken)
    : '';

  const { themeId, mode } = useTheme();

  useEffect(() => {
    if (!classLink) {
      setLinkQr(undefined);
      return;
    }
    let alive = true;
    const styles = getComputedStyle(document.documentElement);
    const hexPattern = /^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
    const darkRaw = styles.getPropertyValue('--xuri-text-primary').trim();
    const lightRaw = styles.getPropertyValue('--xuri-bg-elevated').trim();
    const dark = hexPattern.test(darkRaw) ? darkRaw : (mode === 'dark' ? '#ffffff' : '#111827');
    const light = hexPattern.test(lightRaw) ? lightRaw : (mode === 'dark' ? '#1b3352' : '#ffffff');
    QRCode.toDataURL(classLink, { width: 360, margin: 1, color: { dark, light } })
      .then((url) => { if (alive) setLinkQr(url); })
      .catch(() => { if (alive) setLinkQr(undefined); });
    return () => { alive = false; };
  }, [classLink, themeId, mode]);

  const columns: ColumnsType<ClassResource> = [
    {
      title: '名称',
      dataIndex: 'resourceName',
      ellipsis: true,
      render: (value: string | undefined, row: ClassResource) => {
        const text = value || '—';

        if (kind === 'repo' || !row.resourceId) return text;
        return (
          <Space size={6} wrap>
            <LinkAction title="查看试卷速览" onClick={() => setBriefRow(row)}>
              {text}
            </LinkAction>
            {row.settings?.source === 'SCHEDULE' && (
              <Tag color="cyan" style={{ marginInlineEnd: 0 }}>
                课表联动{row.settings.lessonDate ? ` · ${row.settings.lessonDate}` : ''}
              </Tag>
            )}
          </Space>
        );
      },
    },
    {
      title: '类型',
      dataIndex: 'resourceMode',
      width: 84,
      render: (mode?: ProjectMode) => {
        if (kind === 'repo') return <Tag color="purple">题库</Tag>;
        const meta = mode ? MODE_META[mode] : undefined;
        return <Tag color={meta?.color ?? 'default'}>{meta?.label ?? '—'}</Tag>;
      },
    },
    {
      title: '状态',
      dataIndex: 'effectiveStatus',
      width: 96,
      render: (status?: string) => {
        const meta = status ? EFFECTIVE_META[status] : undefined;
        return <Tag color={meta?.color ?? 'default'}>{meta?.label ?? '—'}</Tag>;
      },
    },
    {
      title: '本班窗口',
      key: 'window',
      width: 210,
      render: (_: unknown, row: ClassResource) => rangeText(row.startAt, row.endAt, '继承全局'),
    },
    {
      title: '全局窗口',
      key: 'globalWindow',
      width: 210,
      render: (_: unknown, row: ClassResource) => rangeText(row.globalStartAt, row.globalEndAt, '不限'),
    },
    {
      title: kind === 'repo' ? '练习数' : '答卷数',
      dataIndex: 'answerCount',
      width: 90,
      render: (value?: number) => (kind === 'repo' ? `${value ?? 0} 次` : `${value ?? 0} 份`),
    },
    ...(manageable
      ? [
          {
            title: '操作',
            key: 'ops',
            width: 310,
            render: (_: unknown, row: ClassResource) => (
              <Space size={9} wrap>
                {kind === 'project' && (
                  <LinkAction
                    onClick={() =>
                      navigate(
                        '/survey/' +
                          row.resourceId +
                          '/report?classId=' +
                          encodeURIComponent(row.classId || classId) +
                          '&className=' +
                          encodeURIComponent(row.className || ''),
                      )
                    }
                  >
                    数据分析
                  </LinkAction>
                )}
                {kind === 'project' && (
                  <LinkAction onClick={() => setAnswersRow(row)}>查看答卷</LinkAction>
                )}


                {kind === 'project' ? (
                  <LinkAction


                    onClick={() =>
                      navigate(`/survey/${row.resourceId}/data?gradeStatus=pending&classId=${classId}`)
                    }
                  >
                    批改
                  </LinkAction>
                ) : null}
                {kind === 'repo' && (
                  <LinkAction onClick={() => setRepoAnswersRow(row)}>练习记录</LinkAction>
                )}
                {kind === 'project' && (
                  <LinkAction onClick={() => void openClassLink(row)}>班级链接</LinkAction>
                )}
                <LinkAction onClick={() => setEditing(row)}>编辑</LinkAction>
                <Popconfirm
                  title={'移除「' + (row.resourceName || (kind === 'repo' ? '该题库' : '该考试/问卷')) + '」？'}
                  description={
                    kind === 'repo'
                      ? '只解除本班的分配，不会删除题库本身。'
                      : '只解除本班的分配，不会删除考试/问卷本身。'
                  }
                  okText="移除"
                  okButtonProps={{ danger: true }}
                  cancelText="取消"
                  onConfirm={() => remove(row)}
                >
                  <LinkAction style={{ color: 'var(--bp-orange)' }}>删除</LinkAction>
                </Popconfirm>
              </Space>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <span className="bp-title" style={{ fontSize: 13 }}>
          考试与问卷 / 题库 / 资料
        </span>
        <Segmented
          size="small"
          value={kind}
          onChange={(value) => setKind(value as ResourceKind)}
          options={[
            { label: '考试/问卷', value: 'project' },
            { label: '题库', value: 'repo' },
            { label: '资料', value: 'file' },
          ]}
        />
        <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
          {kind === 'file'
            ? '给本班发布资料文件；取消资料不会删除文件本身'
            : kind === 'repo'
              ? '给本班分配题库并设置开放窗口；题库暂无全局窗口'
              : '给本班分配考试/问卷并设置开放窗口；全局窗口是硬上限'}
        </span>
        <div style={{ flex: 1 }} />
        {manageable && kind !== 'file' && (
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => setAssignOpen(true)}>
            {kind === 'repo' ? '添加题库' : '添加考试/问卷'}
          </Button>
        )}
      </div>

      {loadError && (
        <Alert type="warning" showIcon style={{ marginBottom: 10 }} title={loadError} />
      )}

      {!isMobile && manageable && kind !== 'file' && selectedResourceIds.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>已选 {selectedResourceIds.length} 项</span>
          <Button size="small" type="primary" onClick={openBatch}>批量设置</Button>
          <Popconfirm
            title={'移除选中的 ' + selectedResourceIds.length + ' 项？'}
            description={kind === 'repo' ? '只解除本班分配，不会删除题库本身。' : '只解除本班分配，不会删除考试/问卷本身。'}
            okText="移除"
            okButtonProps={{ danger: true }}
            cancelText="取消"
            onConfirm={() => void removeBatch()}
          >
            <Button size="small" danger>批量移除</Button>
          </Popconfirm>
        </div>
      )}

      {kind === 'file' ? (
        <ClassFilesPanel classId={classId} manageable={manageable} />
      ) : forbidden ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
              没有权限查看本班已分配的考试与题库
            </span>
          }
        />
      ) : isMobile ? (

        rows.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={kind === 'repo' ? '还没有给这个班分配题库' : '还没有给这个班分配考试/问卷'}
          />
        ) : (
          <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rows.map((row) => (
              <div key={row.id} className="bp-card" style={{ padding: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {manageable && (
                    <Checkbox
                      checked={selectedResourceIds.includes(row.id)}
                      aria-label="选择这项资源"
                      onChange={(e) =>
                        setSelectedResourceIds((prev) =>
                          e.target.checked ? [...prev, row.id] : prev.filter((id) => id !== row.id),
                        )
                      }
                    />
                  )}
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 13,
                      fontWeight: 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {row.resourceName || '(未命名)'}
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      padding: '1px 6px',
                      border: '1px solid var(--bp-line)',
                      color: row.resourceMode === 'survey' ? 'var(--xuri-color-accent)' : 'var(--bp-orange)',
                      flex: '0 0 auto',
                    }}
                  >
                    {row.resourceMode === 'survey' ? '问卷' : kind === 'repo' ? '题库' : '考试'}
                  </span>
                </div>
                <div style={{ marginTop: 6, fontSize: 11, color: 'var(--bp-text-soft)' }}>
                  {row.effectiveStatus === 'OPEN'
                    ? '进行中'
                    : row.effectiveStatus === 'NOT_STARTED'
                      ? '未开始'
                      : row.effectiveStatus === 'ENDED'
                        ? '已结束'
                        : '已关闭'}
                  {' · '}
                  {row.answerCount ?? 0} {kind === 'repo' ? '次练习' : '份答卷'}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
                  {kind === 'project' && manageable && (
                    <Button
                      size="small"
                      onClick={() =>
                        navigate(`/survey/${row.resourceId}/data?gradeStatus=pending&classId=${classId}`)
                      }
                    >
                      批改
                    </Button>
                  )}
                  {kind === 'project' && manageable && (
                    <Button
                      size="small"
                      onClick={() =>
                        navigate(
                          '/survey/' +
                            row.resourceId +
                            '/report?classId=' +
                            encodeURIComponent(row.classId || classId) +
                            '&className=' +
                            encodeURIComponent(row.className || ''),
                        )
                      }
                    >
                      数据分析
                    </Button>
                  )}
                  {kind === 'project' && manageable && (
                    <Button size="small" onClick={() => setAnswersRow(row)}>
                      查看答卷
                    </Button>
                  )}
                  {kind === 'repo' && (
                    <Button size="small" onClick={() => setRepoAnswersRow(row)}>
                      练习记录
                    </Button>
                  )}
                  {kind === 'project' && manageable && (
                    <Button size="small" onClick={() => void openClassLink(row)}>
                      班级链接
                    </Button>
                  )}
                  {manageable && (
                    <Button size="small" onClick={() => setEditing(row)}>
                      编辑
                    </Button>
                  )}
                  {manageable && (
                    <Popconfirm
                      title={'移除「' + (row.resourceName || (kind === 'repo' ? '该题库' : '该考试/问卷')) + '」？'}
                      description={
                        kind === 'repo'
                          ? '只解除本班的分配，不会删除题库本身。'
                          : '只解除本班的分配，不会删除考试/问卷本身。'
                      }
                      okText="移除"
                      okButtonProps={{ danger: true }}
                      cancelText="取消"
                      onConfirm={() => remove(row)}
                    >
                      <Button size="small" danger>
                        删除
                      </Button>
                    </Popconfirm>
                  )}
                </div>
              </div>
            ))}
          </div>
          {manageable && (
            <MobileBatchBar
              allIds={rows.map((row) => row.id)}
              selected={selectedResourceIds}
              onChange={setSelectedResourceIds}
              unit="项"
              actions={
                <>
                  <Button size="small" type="primary" onClick={openBatch}>
                    批量设置
                  </Button>
                  <Popconfirm
                    title={'移除选中的 ' + selectedResourceIds.length + ' 项？'}
                    description={
                      kind === 'repo'
                        ? '只解除本班分配，不会删除题库本身。'
                        : '只解除本班分配，不会删除考试/问卷本身。'
                    }
                    okText="移除"
                    okButtonProps={{ danger: true }}
                    cancelText="取消"
                    onConfirm={() => void removeBatch()}
                  >
                    <Button size="small" danger>
                      批量移除
                    </Button>
                  </Popconfirm>
                </>
              }
            />
          )}
          </>
        )
      ) : (
      <TableScrollRegion label="班级考试/问卷与题库（可横向滚动）">
        <Table<ClassResource>
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={rows}
          columns={columns}


          scroll={isMobile ? { x: 1180 } : undefined}
          rowSelection={
            manageable
              ? {
                  selectedRowKeys: selectedResourceIds,
                  onChange: (keys) => setSelectedResourceIds(keys as string[]),
                }
              : undefined
          }
          pagination={{ pageSize: 8, hideOnSinglePage: true, size: 'small' }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  kind === 'repo' ? '还没有给这个班分配题库' : '还没有给这个班分配考试/问卷'
                }
              />
            ),
          }}
        />
      </TableScrollRegion>
      )}

      <Modal
        title="班级专属考试链接"
        open={linkOpen}
        onCancel={() => setLinkOpen(false)}
        footer={<Button onClick={() => setLinkOpen(false)}>关闭</Button>}
        width="min(560px, 94vw)"
        destroyOnHidden
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          title="这个链接提交的匿名答卷会归到本班；普通公开链接没有班级归属，只在项目总面板的「普通链接匿名」里计数"
        />
        {linkLoading ? (
          <div style={{ padding: 24, textAlign: 'center' }}>生成中…</div>
        ) : classLink ? (
          <Space orientation="vertical" style={{ width: '100%' }} size={12}>
            <Input.TextArea value={classLink} readOnly autoSize={{ minRows: 2, maxRows: 4 }} />
            <Space wrap>
              <Button
                onClick={() => {
                  void navigator.clipboard?.writeText(classLink);
                  message.success('已复制班级专属链接');
                }}
              >
                复制链接
              </Button>
              <Button
                disabled={!linkQr}
                onClick={() => {
                  if (!linkQr) return;
                  const a = document.createElement('a');
                  a.href = linkQr;
                  a.download = '班级考试链接-' + (linkRow?.resourceName || linkRow?.resourceId || '二维码') + '.png';
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                }}
              >
                下载二维码
              </Button>
              <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
                仅当该考试仍分配给本班且窗口开放时有效
              </span>
            </Space>
            <div style={{ display: 'flex', justifyContent: 'center', padding: 8, background: '#fff' }}>
              {linkQr ? (
                <img src={linkQr} alt="班级专属链接二维码" style={{ width: 180, height: 180, display: 'block' }} />
              ) : (
                <Spin />
              )}
            </div>
          </Space>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="链接生成失败，请重试" />
        )}
      </Modal>

      <ProjectBriefDrawer
        open={!!briefRow}
        projectId={briefRow?.resourceId || ''}
        onClose={() => setBriefRow(undefined)}
      />

      <ClassAnswersDrawer
        open={!!answersRow}
        projectId={answersRow?.resourceId || ''}
        deptId={answersRow?.classId || classId}
        deptName={answersRow?.className}
        projectName={answersRow?.resourceName}
        onClose={() => setAnswersRow(undefined)}
      />

      <ClassAnswersDrawer
        open={!!repoAnswersRow}
        projectId="exercise"
        deptId={repoAnswersRow?.classId || classId}
        deptName={repoAnswersRow?.className}
        projectName={repoAnswersRow?.resourceName}
        onClose={() => setRepoAnswersRow(undefined)}
      />

      <Modal
        title={'批量设置 · 已选 ' + selectedResourceIds.length + ' 项'}
        open={batchOpen}
        onCancel={() => setBatchOpen(false)}
        onOk={() => void submitBatch()}
        confirmLoading={batchSaving}
        okText="应用到选中项"
        cancelText="取消"
        width="min(560px, 94vw)"
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', lineHeight: 1.9, marginBottom: 10 }}>
          窗口留空 = 继承项目全局 / 不限；这些设置会覆盖选中项的现有班级配置。
        </div>
        <Form form={batchForm} layout="vertical" size="small" preserve={false} requiredMark={false}>
          <Form.Item name="window" label="本班开放窗口">
            <DatePicker.RangePicker
              showTime={{ format: 'HH:mm' }}
              format="YYYY-MM-DD HH:mm"
              allowEmpty={[true, true]}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item name="status" label="状态" valuePropName="checked">
            <Switch checkedChildren="开放" unCheckedChildren="关闭" />
          </Form.Item>
          {kind === 'repo' ? (
            <Form.Item name="practiceEnabled" label="允许本班练习" valuePropName="checked">
              <Switch checkedChildren="允许" unCheckedChildren="禁止" />
            </Form.Item>
          ) : (
            <>
              <Form.Item name="extraAttempts" label="额外补考次数">
                <InputNumber min={0} max={20} precision={0} style={{ width: '100%' }} placeholder="0" />
              </Form.Item>
              <Form.Item name="answerAnalysis" label="交卷后看解析">
                <Select
                  options={[
                    { label: '继承项目设置', value: 'inherit' },
                    { label: '允许本班查看', value: 'yes' },
                    { label: '禁止本班查看', value: 'no' },
                  ]}
                />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>

      <Modal
        title={kind === 'repo' ? '添加题库' : '添加考试 / 问卷'}
        open={assignOpen}
        onCancel={() => setAssignOpen(false)}
        onOk={() => void submitAssign()}
        confirmLoading={assignSaving}
        okText="分配"
        cancelText="取消"
        width="min(560px, 94vw)"
        destroyOnHidden
      >
        <Form form={assignForm} layout="vertical" size="small" preserve={false} requiredMark={false}>
          <Form.Item
            name="resourceIds"
            label={kind === 'repo' ? '题库' : '考试 / 问卷'}
            rules={[
              {
                required: true,
                message: kind === 'repo' ? '请选择要分配的题库' : '请选择要分配的考试或问卷',
              },
            ]}
          >
            <Select
              mode="multiple"
              showSearch
              allowClear
              optionFilterProp="label"
              placeholder="搜索并选择，可多选"
              loading={optionLoading}
              options={resourceOptions}
              notFoundContent={
                optionLoading
                  ? '加载中…'
                  : kind === 'repo'
                    ? '没有可分配的题库'
                    : '没有可分配的考试/问卷'
              }
            />
          </Form.Item>

          <Form.Item
            name="window"
            label="本班开放窗口"
            extra={
              kind === 'repo'
                ? '题库暂无全局窗口，本班窗口留空=不限'
                : '全局窗口是硬上限，本班窗口必须落在其内；留空=继承全局'
            }
          >
            <DatePicker.RangePicker
              showTime={{ format: 'HH:mm' }}
              format="YYYY-MM-DD HH:mm"
              allowEmpty={[true, true]}
              style={{ width: '100%' }}
            />
          </Form.Item>

          <Form.Item
            name="status"
            label="状态"
            valuePropName="checked"
            extra={kind === 'repo' ? '关闭后本班学员看不到这些题库' : '关闭后本班学员看不到这些考试/问卷'}
          >
            <Switch checkedChildren="开放" unCheckedChildren="关闭" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={'编辑开放窗口' + (editing?.resourceName ? '：' + editing.resourceName : '')}
        open={Boolean(editing)}
        onCancel={() => setEditing(null)}
        onOk={() => void submitEdit()}
        confirmLoading={editSaving}
        okText="保存"
        cancelText="取消"
        width="min(560px, 94vw)"
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', lineHeight: 1.9, marginBottom: 10 }}>
          {kind === 'repo'
            ? '题库暂无全局窗口，本班窗口留空=不限。'
            : '全局窗口是硬上限，本班窗口必须落在其内；留空=继承全局。'}
        </div>
        <Form form={editForm} layout="vertical" size="small" preserve={false} requiredMark={false}>
          <Form.Item name="window" label="本班开放窗口">
            <DatePicker.RangePicker
              showTime={{ format: 'HH:mm' }}
              format="YYYY-MM-DD HH:mm"
              allowEmpty={[true, true]}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item name="status" label="状态" valuePropName="checked">
            <Switch checkedChildren="开放" unCheckedChildren="关闭" />
          </Form.Item>
          {kind === 'repo' ? (
            <Form.Item
              name="practiceEnabled"
              label="允许本班练习"
              valuePropName="checked"
              extra="关闭后本班学员能看题库列表，但打开/练习会被拒绝"
            >
              <Switch checkedChildren="允许" unCheckedChildren="禁止" />
            </Form.Item>
          ) : (
            <>
              <Form.Item
                name="extraAttempts"
                label="额外补考次数"
                extra="在本班开放窗口内，给学员额外几次交卷机会；0=不额外开放"
              >
                <InputNumber min={0} max={20} precision={0} style={{ width: '100%' }} placeholder="0" />
              </Form.Item>
              <Form.Item
                name="answerAnalysis"
                label="交卷后看解析"
                extra="只影响本班；继承则跟项目设置走"
              >
                <Select
                  options={[
                    { label: '继承项目设置', value: 'inherit' },
                    { label: '允许本班查看', value: 'yes' },
                    { label: '禁止本班查看', value: 'no' },
                  ]}
                />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>
    </div>
  );
}
