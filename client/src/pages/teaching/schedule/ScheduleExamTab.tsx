// 课次抽屉「安排试卷与定时发卷」页签组件。
import { useCallback, useEffect, useState } from 'react';
import { App, Button, Card, Empty, Form, Input, InputNumber, Popconfirm, Radio, Select, Space, Switch, Table, Tag, Tooltip } from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import {
  cancelScheduleExam,
  dispatchScheduleExam,
  listScheduleExamBindings,
  listSelectableScheduleExams,
  retryScheduleExam,
  type ScheduleExamBindingView,
  type ScheduleItemView,
  type ScheduleSelectableExamView,
} from '../../../api/schedule';
import ClassAnswersDrawer from '../ClassAnswersDrawer';

interface Props {
  item: ScheduleItemView;
  isMobile: boolean;
  onChanged: () => void;
}

const STATUS_TAG: Record<string, { color: string; text: string }> = {
  PENDING: { color: 'orange', text: '待派发' },
  PROCESSING: { color: 'blue', text: '派发中' },
  DISPATCHED: { color: 'green', text: '已派发' },
  CANCELLED: { color: 'default', text: '已取消' },
  FAILED: { color: 'red', text: '派发失败' },
};

export default function ScheduleExamTab({ item, isMobile, onChanged }: Props) {
  const { message } = App.useApp();
  const [bindings, setBindings] = useState<ScheduleExamBindingView[]>([]);
  const [loading, setLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [exams, setExams] = useState<ScheduleSelectableExamView[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();
  const dispatchMode = Form.useWatch('dispatchMode', form);

  const [answersTarget, setAnswersTarget] = useState<{ projectId: string; projectName?: string } | null>(null);

  const loadBindings = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listScheduleExamBindings(item.id);
      setBindings(list || []);
    } finally {
      setLoading(false);
    }
  }, [item.id]);

  useEffect(() => {
    void loadBindings();
  }, [loadBindings]);

  const openDispatchForm = async () => {
    setFormOpen(true);
    form.setFieldsValue({
      dispatchMode: 'IMMEDIATE',
      relativeAnchor: 'BEFORE_END',
      offsetMinutes: 15,
      autoNotify: true,
    });
    try {
      const list = await listSelectableScheduleExams(item.courseId);
      setExams(list || []);
    } catch {
      setExams([]);
    }
  };

  const toBackendTime = (val?: string) => (val ? `${val.replace('T', ' ')}:00`.slice(0, 19) : undefined);

  const handleDispatch = async () => {
    const values = await form.validateFields();
    setSubmitting(true);
    try {
      await dispatchScheduleExam({
        scheduleItemId: item.id,
        projectId: values.projectId,
        sessionName: values.sessionName,
        dispatchMode: values.dispatchMode,
        relativeAnchor: values.relativeAnchor,
        offsetMinutes: values.offsetMinutes,
        triggerAt: toBackendTime(values.triggerAt),
        examStartAt: toBackendTime(values.examStartAt),
        examEndAt: toBackendTime(values.examEndAt),
        autoNotify: values.autoNotify,
      });
      message.success(values.dispatchMode === 'IMMEDIATE' ? '试卷已立即下发到班级' : '定时发卷任务已创建');
      setFormOpen(false);
      await loadBindings();
      onChanged();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: string) => {
    await cancelScheduleExam(id);
    message.success('已取消或关闭作答窗口');
    await loadBindings();
    onChanged();
  };

  const handleRetry = async (id: string) => {
    await retryScheduleExam(id);
    message.success('已重新触发发卷');
    await loadBindings();
    onChanged();
  };

  const renderActions = (row: ScheduleExamBindingView) => (
    <Space size={6} wrap>
      {row.dispatchStatus === 'PENDING' ? (
        <Popconfirm title="确认取消此定时发卷？" onConfirm={() => void handleCancel(row.id)}>
          <Button size="small" danger type="link">
            取消定时
          </Button>
        </Popconfirm>
      ) : null}
      {row.dispatchStatus === 'DISPATCHED' ? (
        <>
          <Button
            size="small"
            type="link"
            onClick={() => setAnswersTarget({ projectId: row.projectId, projectName: row.projectName })}
          >
            查看答卷
          </Button>
          {item.canDispatchExam ? (
            <Popconfirm title="确认关闭该试卷作答窗口？" onConfirm={() => void handleCancel(row.id)}>
              <Button size="small" danger type="link">
                关闭作答
              </Button>
            </Popconfirm>
          ) : null}
        </>
      ) : null}
      {row.dispatchStatus === 'FAILED' && item.canDispatchExam ? (
        <Button size="small" type="link" icon={<ReloadOutlined />} onClick={() => void handleRetry(row.id)}>
          重试
        </Button>
      ) : null}
    </Space>
  );

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
          将试卷绑定到本节课次，支持立即发卷或到点自动发放至班级
        </div>
        {item.canDispatchExam ? (
          <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => void openDispatchForm()}>
            安排试卷
          </Button>
        ) : null}
      </div>

      {formOpen ? (
        <div
          style={{
            padding: 12,
            marginBottom: 14,
            border: '1px solid var(--bp-border)',
            borderRadius: 8,
            background: 'var(--xuri-bg-surface-soft)',
          }}
        >
          <Form form={form} layout="vertical" size="small">
            <Form.Item name="projectId" label="选择试卷" rules={[{ required: true, message: '请选择试卷' }]}>
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="搜索试卷名称"
                options={exams.map((e) => ({
                  value: e.id,
                  label: e.status === 1 ? e.name : `${e.name} (草稿)`,
                }))}
              />
            </Form.Item>
            <Form.Item name="sessionName" label="场次名称（可选）">
              <Input placeholder="留空则自动生成，如：12-11 电工实操 随堂测" />
            </Form.Item>
            <Form.Item name="dispatchMode" label="发卷时机" rules={[{ required: true }]}>
              <Radio.Group>
                <Radio value="IMMEDIATE">立即发卷</Radio>
                <Radio value="FIXED_TIME">指定时间定时发卷</Radio>
                <Radio value="RELATIVE_TO_LESSON">相对本节课时间</Radio>
              </Radio.Group>
            </Form.Item>

            {dispatchMode === 'FIXED_TIME' ? (
              <Form.Item name="triggerAt" label="定时触发时间" rules={[{ required: true, message: '请选择触发时间' }]}>
                <Input type="datetime-local" />
              </Form.Item>
            ) : null}

            {dispatchMode === 'RELATIVE_TO_LESSON' ? (
              <Space wrap style={{ marginBottom: 8 }}>
                <Form.Item name="relativeAnchor" label="时间锚点">
                  <Select
                    style={{ width: 140 }}
                    options={[
                      { value: 'BEFORE_START', label: '开课前' },
                      { value: 'BEFORE_END', label: '下课前' },
                      { value: 'AFTER_END', label: '下课后' },
                    ]}
                  />
                </Form.Item>
                <Form.Item name="offsetMinutes" label="偏移分钟">
                  <InputNumber min={0} max={1440} />
                </Form.Item>
              </Space>
            ) : null}

            <Space wrap>
              <Form.Item name="examStartAt" label="开放时间（可选）">
                <Input type="datetime-local" />
              </Form.Item>
              <Form.Item name="examEndAt" label="截止时间（可选）">
                <Input type="datetime-local" />
              </Form.Item>
            </Space>

            <Form.Item name="autoNotify" label="发卷后自动发班级公告" valuePropName="checked">
              <Switch />
            </Form.Item>

            <Space>
              <Button type="primary" loading={submitting} onClick={() => void handleDispatch()}>
                确认安排
              </Button>
              <Button onClick={() => setFormOpen(false)}>取消</Button>
            </Space>
          </Form>
        </div>
      ) : null}

      {bindings.length === 0 ? (
        <Empty description="本节课暂无安排试卷" />
      ) : isMobile ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {bindings.map((row) => {
            const st = STATUS_TAG[row.dispatchStatus] || { color: 'default', text: row.dispatchStatus };
            return (
              <Card key={row.id} size="small">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ fontWeight: 600 }}>{row.projectName || row.projectId}</div>
                  <Tag color={st.color}>{st.text}</Tag>
                </div>
                <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginTop: 4 }}>
                  触发：{row.triggerAt} · 交卷 {row.submittedCount ?? 0} / {row.totalStudents ?? 0}
                </div>
                {row.errorMsg ? <div style={{ fontSize: 12, color: 'var(--xuri-color-danger)', marginTop: 4 }}>{row.errorMsg}</div> : null}
                <div style={{ marginTop: 6 }}>{renderActions(row)}</div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Table
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={bindings}
          pagination={false}
          columns={[
            {
              title: '试卷 / 场次',
              render: (_, r) => (
                <div>
                  <div style={{ fontWeight: 500 }}>{r.projectName || r.projectId}</div>
                  {r.sessionName ? <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>{r.sessionName}</div> : null}
                </div>
              ),
            },
            {
              title: '触发时间',
              dataIndex: 'triggerAt',
              width: 150,
            },
            {
              title: '状态',
              width: 90,
              render: (_, r) => {
                const st = STATUS_TAG[r.dispatchStatus] || { color: 'default', text: r.dispatchStatus };
                return r.errorMsg ? (
                  <Tooltip title={r.errorMsg}>
                    <Tag color={st.color}>{st.text}</Tag>
                  </Tooltip>
                ) : (
                  <Tag color={st.color}>{st.text}</Tag>
                );
              },
            },
            {
              title: '交卷',
              width: 75,
              render: (_, r) => `${r.submittedCount ?? 0}/${r.totalStudents ?? 0}`,
            },
            {
              title: '操作',
              width: 150,
              render: (_, r) => renderActions(r),
            },
          ]}
        />
      )}

      {answersTarget ? (
        <ClassAnswersDrawer
          open={Boolean(answersTarget)}
          projectId={answersTarget.projectId}
          projectName={answersTarget.projectName}
          deptId={item.classId}
          deptName={item.className}
          onClose={() => setAnswersTarget(null)}
        />
      ) : null}
    </div>
  );
}
