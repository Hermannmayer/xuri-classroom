// 按周规律批量排课弹窗组件。
import { useState } from 'react';
import { Alert, App, Checkbox, Form, Input, Modal, Select, Space, Switch } from 'antd';
import {
  batchCreateScheduleItems,
  type CourseView,
  type ScheduleConflictView,
  type SchedulePeriodView,
} from '../../../api/schedule';

interface Props {
  open: boolean;
  onClose: () => void;
  scheduleId: string;
  defaultStartDate?: string;
  defaultEndDate?: string;
  courses: CourseView[];
  teachers: { id: string; name: string }[];
  periods: SchedulePeriodView[];
  canAssignTeacher: boolean;
  isMobile: boolean;
  onSuccess: () => void;
}

const WEEKDAY_OPTIONS = [
  { label: '周一', value: 1 },
  { label: '周二', value: 2 },
  { label: '周三', value: 3 },
  { label: '周四', value: 4 },
  { label: '周五', value: 5 },
  { label: '周六', value: 6 },
  { label: '周日', value: 7 },
];

export default function ScheduleBatchModal({
  open,
  onClose,
  scheduleId,
  defaultStartDate,
  defaultEndDate,
  courses,
  teachers,
  periods,
  canAssignTeacher,
  isMobile,
  onSuccess,
}: Props) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [skipped, setSkipped] = useState<ScheduleConflictView[]>([]);

  const handlePeriodSelect = (periodNo?: number) => {
    if (!periodNo) return;
    const p = periods.find((item) => item.periodNo === periodNo);
    if (p) {
      form.setFieldsValue({ startTime: p.startTime, endTime: p.endTime });
    }
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    setSubmitting(true);
    setSkipped([]);
    try {
      const res = await batchCreateScheduleItems({
        scheduleId,
        courseId: values.courseId,
        teacherId: values.teacherId,
        lessonTitlePrefix: values.lessonTitlePrefix,
        startDate: values.startDate,
        endDate: values.endDate,
        daysOfWeek: values.daysOfWeek,
        periodNo: values.periodNo,
        startTime: values.startTime,
        endTime: values.endTime,
        location: values.location,
        allowTeacherOverlap: values.allowTeacherOverlap,
        skipConflicts: values.skipConflicts,
      });
      if (res.skippedConflicts?.length > 0) {
        setSkipped(res.skippedConflicts);
        message.warning(`已生成 ${res.createdCount} 节，跳过 ${res.skippedConflicts.length} 节冲突课次`);
      } else {
        message.success(`成功生成 ${res.createdCount} 节课次`);
        onClose();
      }
      onSuccess();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="按周规律批量排课"
      open={open}
      onCancel={onClose}
      onOk={() => void handleSubmit()}
      confirmLoading={submitting}
      width={isMobile ? '96vw' : 560}
      destroyOnClose
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          startDate: defaultStartDate,
          endDate: defaultEndDate,
          daysOfWeek: [1, 3, 5],
          startTime: '08:30',
          endTime: '10:00',
          skipConflicts: true,
          allowTeacherOverlap: false,
        }}
      >
        <Form.Item name="courseId" label="课程" rules={[{ required: true, message: '请选择课程' }]}>
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="选择启用课程"
            options={courses.map((c) => ({ value: c.id, label: c.code ? `${c.name} (${c.code})` : c.name }))}
          />
        </Form.Item>

        {canAssignTeacher ? (
          <Form.Item name="teacherId" label="授课老师">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="可选：指派授课老师"
              options={teachers.map((t) => ({ value: t.id, label: t.name }))}
            />
          </Form.Item>
        ) : null}

        <Form.Item name="lessonTitlePrefix" label="课次标题模板（可选，{n} 代表第几讲）">
          <Input placeholder="如：第{n}讲" />
        </Form.Item>

        <Space style={{ width: '100%' }} wrap>
          <Form.Item
            name="startDate"
            label="开始日期 (YYYY-MM-DD)"
            rules={[{ required: true, message: '请输入开始日期' }]}
          >
            <Input type="date" />
          </Form.Item>
          <Form.Item
            name="endDate"
            label="结束日期 (YYYY-MM-DD)"
            rules={[{ required: true, message: '请输入结束日期' }]}
          >
            <Input type="date" />
          </Form.Item>
        </Space>

        <Form.Item name="daysOfWeek" label="每周上课日" rules={[{ required: true, message: '请至少选择一天' }]}>
          <Checkbox.Group options={WEEKDAY_OPTIONS} />
        </Form.Item>

        <Space style={{ width: '100%' }} wrap>
          {periods.length > 0 ? (
            <Form.Item name="periodNo" label="套用节次">
              <Select
                allowClear
                style={{ width: 140 }}
                placeholder="选节次"
                onChange={handlePeriodSelect}
                options={periods.map((p) => ({
                  value: p.periodNo,
                  label: `${p.name} (${p.startTime}-${p.endTime})`,
                }))}
              />
            </Form.Item>
          ) : null}
          <Form.Item name="startTime" label="开始时间 (HH:mm)" rules={[{ required: true, message: '必填' }]}>
            <Input placeholder="08:30" style={{ width: 110 }} />
          </Form.Item>
          <Form.Item name="endTime" label="结束时间 (HH:mm)" rules={[{ required: true, message: '必填' }]}>
            <Input placeholder="10:00" style={{ width: 110 }} />
          </Form.Item>
        </Space>

        <Form.Item name="location" label="教室 / 地点">
          <Input placeholder="如：实训楼 302 / 腾讯会议" />
        </Form.Item>

        <Space wrap>
          <Form.Item name="allowTeacherOverlap" label="允许合班授课" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item name="skipConflicts" label="遇到冲突自动跳过" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Space>

        {skipped.length > 0 ? (
          <Alert
            type="warning"
            showIcon
            message={`已跳过 ${skipped.length} 个冲突时段`}
            description={
              <ul style={{ paddingLeft: 18, margin: 0 }}>
                {skipped.slice(0, 6).map((c, idx) => (
                  <li key={idx}>{c.message}</li>
                ))}
              </ul>
            }
          />
        ) : null}
      </Form>
    </Modal>
  );
}
