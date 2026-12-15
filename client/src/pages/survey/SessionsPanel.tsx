import { appMessage as message } from '../../utils/antdFeedback';
/** 考试场次面板：一份试卷的多个场次（各自的分发链接、时间窗、班级与答卷数） */
import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, ConfigProvider, DatePicker, Empty, Input, Modal, Popconfirm, Select, Space, Switch, Table, Tag } from 'antd';
import type { TableProps } from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import dayjs, { type Dayjs } from 'dayjs';
import LinkAction from '../../components/LinkAction';
import { get } from '../../api';
import {
  createProjectSession,
  deleteProjectSession,
  listProjectSessions,
  sessionShareUrl,
  updateProjectSession,
  type ProjectSessionView,
} from '../../api/project';
import { flattenClassLeaves, type ClassNode } from './data/filters';

const { RangePicker } = DatePicker;

const TIME_FORMAT = 'YYYY-MM-DD HH:mm';
const SUBMIT_FORMAT = 'YYYY-MM-DD HH:mm:ss';

type RangeValue = [Dayjs | null, Dayjs | null] | null;

interface SessionForm {
  name: string;
  range: RangeValue;
  classIds: string[];
  status: boolean;
}

const EMPTY_FORM: SessionForm = { name: '', range: null, classIds: [], status: true };

function timeText(value?: string): string {
  if (!value) return '不限';
  const at = dayjs(value);
  return at.isValid() ? at.format(TIME_FORMAT) : value;
}

function windowText(row: ProjectSessionView): string {
  if (!row.startAt && !row.endAt) return '不限';
  return (row.startAt ? timeText(row.startAt) : '不限') + ' ~ ' + (row.endAt ? timeText(row.endAt) : '不限');
}

function copyByPrompt(url: string): boolean {
  window.prompt('浏览器不允许自动复制，请手动复制这个分发链接', url);
  return false;
}

async function copyLink(url: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      return copyByPrompt(url);
    }
  }
  return copyByPrompt(url);
}

function toDay(value?: string): Dayjs | null {
  if (!value) return null;
  const at = dayjs(value);
  return at.isValid() ? at : null;
}

export default function SessionsPanel({
  projectId,
  canManage = false,
  canViewAnswers = false,
}: {
  projectId: string;
  canManage?: boolean;
  canViewAnswers?: boolean;
}) {
  const [rows, setRows] = useState<ProjectSessionView[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [forbidden, setForbidden] = useState(false);
  const [classes, setClasses] = useState<{ value: string; label: string }[]>([]);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectSessionView>();
  const [form, setForm] = useState<SessionForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string>();

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const list = await listProjectSessions(projectId);
      setRows(Array.isArray(list) ? list : []);
      setLoadError(undefined);
      setForbidden(false);
    } catch (e) {
      if ((e as { code?: number }).code === 403) {
        setRows([]);
        setLoadError(undefined);
        setForbidden(true);
      } else {
        setLoadError((e as Error).message || '场次读取失败');
      }
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let alive = true;
    void get<ClassNode[]>('/api/teaching/classes/tree')
      .then((list) => {
        if (alive) setClasses(flattenClassLeaves(Array.isArray(list) ? list : []));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const classNameOf = (id: string) => classes.find((item) => item.value === id)?.label ?? '未知班级';

  const classText = (ids?: string[]) => {
    const list = (ids ?? []).filter(Boolean);
    return list.length === 0 ? '不限' : list.map(classNameOf).join('、');
  };

  const openCreate = () => {
    setEditing(undefined);
    setForm(EMPTY_FORM);
    setOpen(true);
  };

  const openEdit = (row: ProjectSessionView) => {
    setEditing(row);
    setForm({
      name: row.name ?? '',
      range: [toDay(row.startAt), toDay(row.endAt)],
      classIds: (row.classIds ?? []).filter(Boolean),
      status: (row.status ?? 1) === 1,
    });
    setOpen(true);
  };

  const save = async () => {
    const name = form.name.trim();
    if (!name) {
      message.warning('先填写场次名称');
      return;
    }
    const [start, end] = form.range ?? [];
    if (start && end && start.isAfter(end)) {
      message.warning('开始时间不能晚于结束时间');
      return;
    }
    const payload = {
      projectId,
      name,
      startAt: start ? start.format(SUBMIT_FORMAT) : null,
      endAt: end ? end.format(SUBMIT_FORMAT) : null,
      status: form.status ? 1 : 0,
      classIds: form.classIds,
    };
    setSaving(true);
    try {
      if (editing) await updateProjectSession({ ...payload, id: editing.id });
      else await createProjectSession(payload);
      message.success(editing ? '场次已更新' : '场次已创建');
      setOpen(false);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const copy = async (row: ProjectSessionView) => {
    const copied = await copyLink(sessionShareUrl(projectId, row.token));
    if (copied) message.success('分发链接已复制');
  };

  const remove = async (row: ProjectSessionView) => {
    if (row.isDefault || removingId) return;
    setRemovingId(row.id);
    try {
      await deleteProjectSession(projectId, row.id);
      message.success('场次已删除');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setRemovingId(undefined);
    }
  };

  const columns: TableProps<ProjectSessionView>['columns'] = [
    {
      title: '名称',
      key: 'name',
      width: 220,
      render: (_, row) => (
        <Space size={6} wrap>
          <span style={{ fontSize: 12 }}>{row.name || '未命名场次'}</span>
          {row.isDefault && <Tag color="blue">默认</Tag>}
        </Space>
      ),
    },
    {
      title: '时间窗',
      key: 'window',
      width: 250,
      render: (_, row) => (
        <span style={{ fontSize: 12, color: row.startAt || row.endAt ? undefined : 'var(--bp-text-soft)' }}>
          {windowText(row)}
        </span>
      ),
    },
    {
      title: '班级',
      key: 'classes',
      render: (_, row) => (
        <span style={{ fontSize: 12, color: (row.classIds ?? []).length ? undefined : 'var(--bp-text-soft)' }}>
          {classText(row.classIds)}
        </span>
      ),
    },
    {
      title: '答卷数',
      key: 'answers',
      width: 96,
      align: 'center',
      render: (_, row) => {
        const count = row.answerCount ?? 0;
        const text = <span style={{ fontSize: 12, color: count > 0 ? 'var(--bp-orange)' : 'var(--bp-text-soft)' }}>{count}</span>;
        if (!canViewAnswers) return text;
        return (
          <Link to={'/survey/' + projectId + '/data?sessionId=' + encodeURIComponent(row.id)} title="看这一场的答卷">
            {text}
          </Link>
        );
      },
    },
    {
      title: '状态',
      key: 'status',
      width: 88,
      render: (_, row) => ((row.status ?? 1) === 1 ? <Tag color="green">开放</Tag> : <Tag>关闭</Tag>),
    },
    {
      title: '操作',
      key: 'ops',
      width: 190,
      render: (_, row) => (
        <Space size={10} wrap>
          <LinkAction onClick={() => void copy(row)}>复制链接</LinkAction>
          {canManage && <LinkAction onClick={() => openEdit(row)}>编辑</LinkAction>}
          {canManage && !row.isDefault && (
            <Popconfirm
              title={'删除场次「' + (row.name || '未命名场次') + '」？'}
              okText="删除"
              cancelText="取消"
              onConfirm={() => void remove(row)}
            >
              <LinkAction style={{ color: removingId === row.id ? 'var(--bp-text-soft)' : 'var(--bp-orange)' }}>
                删除
              </LinkAction>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <ConfigProvider componentDisabled={false}>
      {forbidden ? (
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
          没有权限查看考试场次（需要「项目编辑」project:update 权限）。
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', flex: 1, minWidth: 220, lineHeight: 1.8 }}>
              每个场次有自己的分发链接（带 ?s= 参数）、时间窗与班级限制；用哪个链接作答，答卷就归属哪个场次。
            </div>
            <Button size="small" icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>
              刷新
            </Button>
            {canManage && (
              <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openCreate}>
                新建场次
              </Button>
            )}
          </div>

          {loadError && (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 10 }}
              title="场次读取失败"
              description={loadError}
              action={
                <Button size="small" onClick={() => void load()}>
                  重试
                </Button>
              }
            />
          )}

          {!canManage && (
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 8 }}>
              只读：没有「项目编辑」（project:update）权限，看不到新建/编辑/删除入口。
            </div>
          )}

          <Table<ProjectSessionView>
            rowKey="id"
            size="small"
            loading={loading}
            dataSource={rows}
            pagination={false}
            scroll={{ x: 860 }}
            locale={{
              emptyText: (
                <Empty
                  description="还没有场次：直接发原来的答题链接也能作答"
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                />
              ),
            }}
            columns={columns}
          />
        </>
      )}

      <Modal
        title={editing ? '编辑场次' : '新建场次'}
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => void save()}
        confirmLoading={saving}
        okText={editing ? '保存' : '创建'}
        cancelText="取消"
        destroyOnHidden
        width={520}
      >
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          <div>
            <div style={{ fontSize: 12, marginBottom: 6 }}>场次名称</div>
            <Input
              value={form.name}
              maxLength={128}
              placeholder="例如：周三上午场 / 补考"
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
            />
          </div>
          <div>
            <div style={{ fontSize: 12, marginBottom: 6 }}>时间窗</div>
            <RangePicker
              showTime={{ format: 'HH:mm' }}
              format={TIME_FORMAT}
              allowEmpty={[true, true]}
              style={{ width: '100%' }}
              placeholder={['开始时间（空=不限）', '结束时间（空=不限）']}
              value={form.range}
              onChange={(dates) => setForm((prev) => ({ ...prev, range: (dates as RangeValue) ?? null }))}
            />
            <div style={{ marginTop: 4, fontSize: 11, color: 'var(--bp-text-soft)' }}>
              两头都留空表示不限时间；只填一头就是「从这个时间开始」或「到这个时间为止」。
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, marginBottom: 6 }}>班级</div>
            <Select
              mode="multiple"
              allowClear
              showSearch
              optionFilterProp="label"
              maxTagCount="responsive"
              style={{ width: '100%' }}
              placeholder="留空表示所有班都能用"
              value={form.classIds}
              onChange={(next: string[]) => setForm((prev) => ({ ...prev, classIds: next }))}
              options={classes}
            />
            {classes.length === 0 && (
              <div style={{ marginTop: 4, fontSize: 11, color: 'var(--bp-orange)' }}>
                班级列表没读到（可能没有班级权限或还没建班级），可以先把班级留空。
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12 }}>状态</span>
            <Switch checked={form.status} onChange={(next) => setForm((prev) => ({ ...prev, status: next }))} />
            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
              {form.status ? '开放：链接可以正常作答' : '关闭：链接打不开'}
            </span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', lineHeight: 1.8 }}>
            分发链接形如 /s/{projectId}?s=…；用这个链接提交的答卷会归属本场次，答卷列表里可以按场次筛选。
          </div>
        </Space>
      </Modal>
    </ConfigProvider>
  );
}
