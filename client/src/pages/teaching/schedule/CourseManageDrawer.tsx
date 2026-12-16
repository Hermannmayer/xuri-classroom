// 课程目录管理与作息节次模板配置抽屉。
import { useEffect, useState } from 'react';
import { Alert, App, Button, Drawer, Dropdown, Form, Input, InputNumber, Popconfirm, Select, Space, Switch, Table, Tabs, Tag, TimePicker } from 'antd';
import dayjs from 'dayjs';
import OrgTreeSelect from '../../../components/OrgTreeSelect';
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
  const [defaultDurationMin, setDefaultDurationMin] = useState(45);
  const [defaultBreakMin, setDefaultBreakMin] = useState(10);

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

  const parseMinutes = (hm?: string): number | null => {
    if (!hm || !/^\d{1,2}:\d{2}$/.test(hm.trim())) return null;
    const [h, m] = hm.trim().split(':').map(Number);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  };

  const fmtMinutes = (totalMin: number): string => {
    const clamped = Math.max(0, Math.min(23 * 60 + 55, totalMin));
    const h = String(Math.floor(clamped / 60)).padStart(2, '0');
    const m = String(clamped % 60).padStart(2, '0');
    return `${h}:${m}`;
  };

  const daySlotTag = (hm?: string) => {
    const mins = parseMinutes(hm);
    if (mins == null) return null;
    if (mins < 12 * 60) return <Tag color="blue" style={{ margin: 0 }}>上午</Tag>;
    if (mins < 18 * 60) return <Tag color="orange" style={{ margin: 0 }}>下午</Tag>;
    return <Tag color="purple" style={{ margin: 0 }}>晚间</Tag>;
  };

  const periodIssues = (() => {
    const issues: string[] = [];
    const sorted = [...periods].sort((a, b) => (parseMinutes(a.startTime) ?? 0) - (parseMinutes(b.startTime) ?? 0));
    for (let i = 0; i < sorted.length; i++) {
      const st = parseMinutes(sorted[i].startTime);
      const et = parseMinutes(sorted[i].endTime);
      if (st == null || et == null) {
        issues.push(`${sorted[i].name || `第${sorted[i].periodNo}节`} 时间格式无效`);
      } else if (st >= et) {
        issues.push(`${sorted[i].name || `第${sorted[i].periodNo}节`} 结束时间必须晚于开始时间`);
      }
      if (i > 0) {
        const prevEt = parseMinutes(sorted[i - 1].endTime);
        if (prevEt != null && st != null && st < prevEt) {
          issues.push(`${sorted[i - 1].name} 与 ${sorted[i].name} 时段重叠`);
        }
      }
    }
    return issues;
  })();

  const applyPeriodPreset = (presetKey: string) => {
    const presets: Record<string, SchedulePeriodView[]> = {
      standard8: [
        { periodNo: 1, name: '第1节', startTime: '08:30', endTime: '09:15', sortCode: 1 },
        { periodNo: 2, name: '第2节', startTime: '09:25', endTime: '10:10', sortCode: 2 },
        { periodNo: 3, name: '第3节', startTime: '10:30', endTime: '11:15', sortCode: 3 },
        { periodNo: 4, name: '第4节', startTime: '11:25', endTime: '12:10', sortCode: 4 },
        { periodNo: 5, name: '第5节', startTime: '14:00', endTime: '14:45', sortCode: 5 },
        { periodNo: 6, name: '第6节', startTime: '14:55', endTime: '15:40', sortCode: 6 },
        { periodNo: 7, name: '第7节', startTime: '16:00', endTime: '16:45', sortCode: 7 },
        { periodNo: 8, name: '第8节', startTime: '16:55', endTime: '17:40', sortCode: 8 },
      ],
      vocational4: [
        { periodNo: 1, name: '上午第1大节', startTime: '08:30', endTime: '10:00', sortCode: 1 },
        { periodNo: 2, name: '上午第2大节', startTime: '10:20', endTime: '11:50', sortCode: 2 },
        { periodNo: 3, name: '下午第3大节', startTime: '14:00', endTime: '15:30', sortCode: 3 },
        { periodNo: 4, name: '下午第4大节', startTime: '15:50', endTime: '17:20', sortCode: 4 },
      ],
      intensive3: [
        { periodNo: 1, name: '上午时段', startTime: '09:00', endTime: '11:30', sortCode: 1 },
        { periodNo: 2, name: '下午时段', startTime: '13:30', endTime: '16:00', sortCode: 2 },
        { periodNo: 3, name: '晚间时段', startTime: '19:00', endTime: '21:00', sortCode: 3 },
      ],
    };
    const next = presets[presetKey];
    if (next) {
      setPeriods(next);
      message.info('已套用预设作息模板，确认无误后请点击「保存全部节次」');
    }
  };

  const handleSavePeriods = async () => {
    if (periodIssues.length > 0) {
      message.warning(periodIssues[0]);
      return;
    }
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
    let startMin = 8 * 60 + 30;
    if (periods.length > 0) {
      const lastEnd = parseMinutes(periods[periods.length - 1].endTime);
      if (lastEnd != null) {
        startMin = lastEnd + defaultBreakMin;
        // 跨越午休自动顺延至下午 14:00
        if (lastEnd <= 12 * 60 + 30 && startMin >= 12 * 60) {
          startMin = 14 * 60;
        }
      }
    }
    const endMin = startMin + defaultDurationMin;
    setPeriods([
      ...periods,
      {
        periodNo: nextNo,
        name: `第${nextNo}节`,
        startTime: fmtMinutes(startMin),
        endTime: fmtMinutes(endMin),
        sortCode: nextNo,
      },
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
                          <OrgTreeSelect
                            nodes={orgDepts}
                            style={{ width: 200 }}
                            placeholder="选择教研组"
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
                {canManageSchedule ? (
                  <Space style={{ marginBottom: 12, width: '100%', justifyContent: 'space-between' }} wrap>
                    <Space size={8} wrap>
                      <Dropdown
                        menu={{
                          items: [
                            { key: 'standard8', label: '标准全日制（8节 · 每节45分钟）' },
                            { key: 'vocational4', label: '职业培训全天（4大节 · 每节90分钟）' },
                            { key: 'intensive3', label: '集中/晚班模式（上午/下午/晚间 3时段）' },
                          ],
                          onClick: ({ key }) => applyPeriodPreset(key),
                        }}
                      >
                        <Button>一键套用预设模板</Button>
                      </Dropdown>
                      <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>单节</span>
                      <Select
                        size="small"
                        style={{ width: 82 }}
                        value={defaultDurationMin}
                        onChange={setDefaultDurationMin}
                        options={[
                          { value: 40, label: '40分' },
                          { value: 45, label: '45分' },
                          { value: 60, label: '60分' },
                          { value: 90, label: '90分' },
                          { value: 120, label: '120分' },
                        ]}
                      />
                      <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>课间</span>
                      <Select
                        size="small"
                        style={{ width: 76 }}
                        value={defaultBreakMin}
                        onChange={setDefaultBreakMin}
                        options={[
                          { value: 5, label: '5分' },
                          { value: 10, label: '10分' },
                          { value: 15, label: '15分' },
                          { value: 20, label: '20分' },
                        ]}
                      />
                      <Button icon={<PlusOutlined />} onClick={addPeriodRow}>
                        顺延新增节次
                      </Button>
                    </Space>
                    <Button type="primary" loading={savingPeriods} onClick={() => void handleSavePeriods()}>
                      保存全部节次
                    </Button>
                  </Space>
                ) : null}
                {periodIssues.length > 0 ? (
                  <Alert
                    type="warning"
                    showIcon
                    style={{ marginBottom: 10 }}
                    message={periodIssues[0]}
                  />
                ) : null}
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
                      title: '时段',
                      width: 64,
                      render: (_, row) => daySlotTag(row.startTime),
                    },
                    {
                      title: '开始时间',
                      dataIndex: 'startTime',
                      width: 112,
                      render: (val, _, idx) => (
                        <TimePicker
                          size="small"
                          format="HH:mm"
                          minuteStep={5}
                          allowClear={false}
                          disabled={!canManageSchedule}
                          value={val ? dayjs(val, 'HH:mm') : null}
                          onChange={(d) => {
                            if (!d) return;
                            const next = [...periods];
                            next[idx] = { ...next[idx], startTime: d.format('HH:mm') };
                            setPeriods(next);
                          }}
                        />
                      ),
                    },
                    {
                      title: '结束时间',
                      dataIndex: 'endTime',
                      width: 112,
                      render: (val, _, idx) => (
                        <TimePicker
                          size="small"
                          format="HH:mm"
                          minuteStep={5}
                          allowClear={false}
                          disabled={!canManageSchedule}
                          value={val ? dayjs(val, 'HH:mm') : null}
                          onChange={(d) => {
                            if (!d) return;
                            const next = [...periods];
                            next[idx] = { ...next[idx], endTime: d.format('HH:mm') };
                            setPeriods(next);
                          }}
                        />
                      ),
                    },
                    {
                      title: '时长',
                      width: 68,
                      render: (_, row) => {
                        const st = parseMinutes(row.startTime);
                        const et = parseMinutes(row.endTime);
                        if (st == null || et == null || et <= st) return <span style={{ color: 'var(--bp-orange)' }}>—</span>;
                        return <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>{et - st}分</span>;
                      },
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
