// 课程目录管理与作息节次模板配置抽屉。
import { useEffect, useState } from 'react';
import { App, Button, Drawer, Form, Input, InputNumber, Popconfirm, Select, Space, Switch, Table, Tabs, Tag } from 'antd';
import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import {
  createCourse,
  deleteCourse,
  listCourses,
  listSchedulePeriods,
  saveSchedulePeriods,
  updateCourse,
  type CourseRequest,
  type CourseView,
  type SchedulePeriodView,
} from '../../../api/schedule';
import { get, getWithPagination } from '../../../api';
import { can } from '../../../auth/permissions';
import { PERMISSION_CODES } from '../../../auth/permission-codes';

interface Props {
  open: boolean;
  onClose: () => void;
  authorities: string[];
  isMobile: boolean;
  onChanged: () => void;
}

export default function CourseManageDrawer({ open, onClose, authorities, isMobile, onChanged }: Props) {
  const { message } = App.useApp();
  const canManageCourse = can(authorities, PERMISSION_CODES.courseManage);
  const canManageSchedule = can(authorities, PERMISSION_CODES.scheduleManage);

  const [courses, setCourses] = useState<CourseView[]>([]);
  const [loading, setLoading] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [editing, setEditing] = useState<CourseView | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form] = Form.useForm<CourseRequest>();

  const [orgDepts, setOrgDepts] = useState<{ id: string; name: string }[]>([]);
  const [repos, setRepos] = useState<{ id: string; name: string }[]>([]);

  const [periods, setPeriods] = useState<SchedulePeriodView[]>([]);
  const [savingPeriods, setSavingPeriods] = useState(false);

  const loadCourses = async () => {
    setLoading(true);
    try {
      const res = await listCourses({ current: 1, pageSize: 100, keyword: keyword || undefined });
      setCourses(res.data || []);
    } finally {
      setLoading(false);
    }
  };

  const loadOptions = async () => {
    try {
      const [depts, repoRes] = await Promise.all([
        get<{ id: string; name: string }[]>('/api/system/dept/list', { deptType: 'org' }).catch(() => []),
        getWithPagination<{ id: string; name: string }>('/api/repo/list', { current: 1, pageSize: 100 }).catch(() => ({
          data: [],
          total: 0,
        })),
      ]);
      setOrgDepts(depts || []);
      setRepos(repoRes.data || []);
    } catch {
      // 忽略无权限选项
    }
  };

  const loadPeriods = async () => {
    try {
      const data = await listSchedulePeriods();
      setPeriods(data || []);
    } catch {
      setPeriods([]);
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadCourses();
    void loadOptions();
    void loadPeriods();
  }, [open]);

  const openCourseForm = (row?: CourseView) => {
    setEditing(row || null);
    form.setFieldsValue(
      row
        ? {
            id: row.id,
            name: row.name,
            code: row.code,
            category: row.category,
            description: row.description,
            totalHours: row.totalHours,
            orgDeptId: row.orgDeptId,
            shared: row.shared,
            defaultRepoId: row.defaultRepoId,
            status: row.status,
          }
        : { status: 1, shared: false },
    );
    setFormOpen(true);
  };

  const submitCourse = async () => {
    const values = await form.validateFields();
    if (editing?.id) {
      await updateCourse({ ...values, id: editing.id });
      message.success('课程已更新');
    } else {
      await createCourse(values);
      message.success('课程已创建');
    }
    setFormOpen(false);
    await loadCourses();
    onChanged();
  };

  const handleDeleteCourse = async (id: string) => {
    await deleteCourse(id);
    message.success('课程已删除');
    await loadCourses();
    onChanged();
  };

  const handleSavePeriods = async () => {
    setSavingPeriods(true);
    try {
      await saveSchedulePeriods(periods);
      message.success('作息节次模板已保存');
      onChanged();
    } finally {
      setSavingPeriods(false);
    }
  };

  const addPeriodRow = () => {
    const nextNo = periods.length > 0 ? Math.max(...periods.map((p) => p.periodNo)) + 1 : 1;
    setPeriods([
      ...periods,
      { periodNo: nextNo, name: `第${nextNo}节`, startTime: '08:30', endTime: '09:15', sortCode: nextNo },
    ]);
  };

  return (
    <Drawer
      title="课程库与作息节次"
      open={open}
      onClose={onClose}
      width={isMobile ? '100%' : 720}
      destroyOnClose
    >
      <Tabs
        items={[
          {
            key: 'courses',
            label: '课程目录',
            children: (
              <div>
                <Space style={{ marginBottom: 12, width: '100%', justifyContent: 'space-between' }} wrap>
                  <Input.Search
                    placeholder="搜索课程名称/编码"
                    allowClear
                    style={{ width: isMobile ? 200 : 240 }}
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    onSearch={() => void loadCourses()}
                  />
                  {canManageCourse ? (
                    <Button type="primary" icon={<PlusOutlined />} onClick={() => openCourseForm()}>
                      新建课程
                    </Button>
                  ) : null}
                </Space>

                {formOpen ? (
                  <div
                    style={{
                      padding: 12,
                      marginBottom: 14,
                      border: '1px solid var(--bp-border)',
                      borderRadius: 8,
                      background: 'var(--bp-surface-2)',
                    }}
                  >
                    <Form form={form} layout="vertical" size="small">
                      <Form.Item name="name" label="课程名称" rules={[{ required: true, message: '请输入课程名称' }]}>
                        <Input placeholder="如：高压电工实操" />
                      </Form.Item>
                      <Space style={{ width: '100%' }} wrap>
                        <Form.Item name="code" label="课程编码">
                          <Input placeholder="如：DG-101" />
                        </Form.Item>
                        <Form.Item name="category" label="分类">
                          <Input placeholder="如：实操课" />
                        </Form.Item>
                        <Form.Item name="totalHours" label="总学时">
                          <InputNumber min={1} max={1000} />
                        </Form.Item>
                      </Space>
                      <Space style={{ width: '100%' }} wrap>
                        <Form.Item name="orgDeptId" label="归属教研组">
                          <Select
                            allowClear
                            style={{ width: 180 }}
                            placeholder="选择教研组"
                            options={orgDepts.map((d) => ({ value: d.id, label: d.name }))}
                          />
                        </Form.Item>
                        <Form.Item name="defaultRepoId" label="默认关联题库">
                          <Select
                            allowClear
                            showSearch
                            optionFilterProp="label"
                            style={{ width: 200 }}
                            placeholder="选择题库"
                            options={repos.map((r) => ({ value: r.id, label: r.name }))}
                          />
                        </Form.Item>
                      </Space>
                      <Space wrap>
                        <Form.Item name="shared" label="全校共享" valuePropName="checked">
                          <Switch />
                        </Form.Item>
                        <Form.Item name="status" label="状态">
                          <Select
                            style={{ width: 110 }}
                            options={[
                              { value: 1, label: '启用' },
                              { value: 0, label: '归档' },
                            ]}
                          />
                        </Form.Item>
                      </Space>
                      <Form.Item name="description" label="课程简介">
                        <Input.TextArea rows={2} />
                      </Form.Item>
                      <Space>
                        <Button type="primary" onClick={() => void submitCourse()}>
                          保存
                        </Button>
                        <Button onClick={() => setFormOpen(false)}>取消</Button>
                      </Space>
                    </Form>
                  </div>
                ) : null}

                <Table
                  rowKey="id"
                  size="small"
                  loading={loading}
                  dataSource={courses}
                  pagination={false}
                  scroll={{ x: 520 }}
                  columns={[
                    {
                      title: '课程名称',
                      dataIndex: 'name',
                      render: (v, r) => (
                        <div>
                          <div style={{ fontWeight: 500 }}>{v}</div>
                          {r.code ? <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>{r.code}</div> : null}
                        </div>
                      ),
                    },
                    { title: '分类', dataIndex: 'category', width: 90, render: (v) => v || '-' },
                    {
                      title: '可见范围',
                      width: 110,
                      render: (_, r) => (r.shared ? <Tag color="blue">全校共享</Tag> : <Tag>{r.orgDeptName || '组内'}</Tag>),
                    },
                    {
                      title: '状态',
                      dataIndex: 'status',
                      width: 75,
                      render: (v) => (v === 1 ? <Tag color="green">启用</Tag> : <Tag>归档</Tag>),
                    },
                    {
                      title: '操作',
                      width: 100,
                      render: (_, r) =>
                        r.manageable ? (
                          <Space size={4}>
                            <Button type="link" size="small" icon={<EditOutlined />} onClick={() => openCourseForm(r)} />
                            <Popconfirm title="确认删除该课程？" onConfirm={() => void handleDeleteCourse(r.id)}>
                              <Button type="link" size="small" danger icon={<DeleteOutlined />} />
                            </Popconfirm>
                          </Space>
                        ) : (
                          '-'
                        ),
                    },
                  ]}
                />
              </div>
            ),
          },
          {
            key: 'periods',
            label: '作息节次模板',
            children: (
              <div>
                <Space style={{ marginBottom: 12 }}>
                  {canManageSchedule ? (
                    <>
                      <Button icon={<PlusOutlined />} onClick={addPeriodRow}>
                        新增节次
                      </Button>
                      <Button type="primary" loading={savingPeriods} onClick={() => void handleSavePeriods()}>
                        保存全部节次
                      </Button>
                    </>
                  ) : null}
                </Space>
                <Table
                  rowKey={(_, idx) => String(idx)}
                  size="small"
                  pagination={false}
                  dataSource={periods}
                  columns={[
                    {
                      title: '节次',
                      dataIndex: 'periodNo',
                      width: 75,
                      render: (val, _, idx) => (
                        <InputNumber
                          size="small"
                          min={1}
                          max={20}
                          disabled={!canManageSchedule}
                          value={val}
                          onChange={(v) => {
                            const next = [...periods];
                            next[idx] = { ...next[idx], periodNo: v || 1 };
                            setPeriods(next);
                          }}
                        />
                      ),
                    },
                    {
                      title: '名称',
                      dataIndex: 'name',
                      render: (val, _, idx) => (
                        <Input
                          size="small"
                          disabled={!canManageSchedule}
                          value={val}
                          onChange={(e) => {
                            const next = [...periods];
                            next[idx] = { ...next[idx], name: e.target.value };
                            setPeriods(next);
                          }}
                        />
                      ),
                    },
                    {
                      title: '开始 (HH:mm)',
                      dataIndex: 'startTime',
                      width: 110,
                      render: (val, _, idx) => (
                        <Input
                          size="small"
                          disabled={!canManageSchedule}
                          value={val}
                          onChange={(e) => {
                            const next = [...periods];
                            next[idx] = { ...next[idx], startTime: e.target.value };
                            setPeriods(next);
                          }}
                        />
                      ),
                    },
                    {
                      title: '结束 (HH:mm)',
                      dataIndex: 'endTime',
                      width: 110,
                      render: (val, _, idx) => (
                        <Input
                          size="small"
                          disabled={!canManageSchedule}
                          value={val}
                          onChange={(e) => {
                            const next = [...periods];
                            next[idx] = { ...next[idx], endTime: e.target.value };
                            setPeriods(next);
                          }}
                        />
                      ),
                    },
                    ...(canManageSchedule
                      ? [
                          {
                            title: '删',
                            width: 50,
                            render: (_: unknown, __: SchedulePeriodView, idx: number) => (
                              <Button
                                type="link"
                                danger
                                size="small"
                                icon={<DeleteOutlined />}
                                onClick={() => setPeriods(periods.filter((_, i) => i !== idx))}
                              />
                            ),
                          },
                        ]
                      : []),
                  ]}
                />
              </div>
            ),
          },
        ]}
      />
    </Drawer>
  );
}
