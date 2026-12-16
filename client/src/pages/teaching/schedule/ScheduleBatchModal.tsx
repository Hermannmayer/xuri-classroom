// 按周规律批量排课弹窗组件（支持多节次/连堂合并与时间选择器）。
import { useEffect, useMemo, useState } from 'react';
import { Alert, App, Checkbox, Form, Input, Modal, Select, Space, Switch, TimePicker } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  batchCreateScheduleItems,
  type CourseView,
  type ScheduleConflictView,
  type SchedulePeriodView,
} from '../../../api/schedule';
import StaffSelect, { type StaffOption } from '../../../components/StaffSelect';

interface Props {
  open: boolean;
  onClose: () => void;
  scheduleId: string;
  defaultStartDate?: string;
  defaultEndDate?: string;
  courses: CourseView[];
  teachers: StaffOption[];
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

function countMatchingDays(startDate?: string, endDate?: string, daysOfWeek?: number[]): number {
  if (!startDate || !endDate || !daysOfWeek?.length) return 0;
  const start = dayjs(startDate);
  const end = dayjs(endDate);
  if (!start.isValid() || !end.isValid() || end.isBefore(start)) return 0;
  const daySet = new Set(daysOfWeek);
  let total = 0;
  let cursor = start;
  let guard = 0;
  while (!cursor.isAfter(end) && guard < 400) {
    const isoDay = cursor.day() === 0 ? 7 : cursor.day();
    if (daySet.has(isoDay)) total += 1;
    cursor = cursor.add(1, 'day');
    guard += 1;
  }
  return total;
}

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

  const firstPeriod = periods[0];
  const watchedStartDate = Form.useWatch('startDate', form) as string | undefined;
  const watchedEndDate = Form.useWatch('endDate', form) as string | undefined;
  const watchedDays = Form.useWatch('daysOfWeek', form) as number[] | undefined;
  const watchedPeriodNos = Form.useWatch('periodNos', form) as number[] | undefined;
  const watchedMerge = Form.useWatch('mergePeriods', form) as boolean | undefined;

  useEffect(() => {
    if (!open) return;
    setSkipped([]);
    const initStart = firstPeriod?.startTime || '08:30';
    const initEnd = firstPeriod?.endTime || '10:00';
    form.setFieldsValue({
      startDate: defaultStartDate,
      endDate: defaultEndDate,
      daysOfWeek: [1, 3, 5],
      periodNos: firstPeriod ? [firstPeriod.periodNo] : [],
      mergePeriods: true,
      startTime: dayjs(initStart, 'HH:mm'),
      endTime: dayjs(initEnd, 'HH:mm'),
      skipConflicts: true,
      allowTeacherOverlap: false,
    });
  }, [open, defaultStartDate, defaultEndDate, firstPeriod, form]);

  const selectedPeriods = useMemo(() => {
    const ids = watchedPeriodNos ?? [];
    return periods
      .filter((p) => ids.includes(p.periodNo))
      .sort((a, b) => a.periodNo - b.periodNo);
  }, [periods, watchedPeriodNos]);

  const handlePeriodsChange = (periodNos: number[]) => {
    if (!periodNos?.length) return;
    const picked = periods
      .filter((p) => periodNos.includes(p.periodNo))
      .sort((a, b) => a.periodNo - b.periodNo);
    if (picked.length > 0) {
      form.setFieldsValue({
        startTime: dayjs(picked[0].startTime, 'HH:mm'),
        endTime: dayjs(picked[picked.length - 1].endTime, 'HH:mm'),
      });
    }
  };

  const estimatedSlotsPerDay = selectedPeriods.length > 1 && watchedMerge === false ? selectedPeriods.length : 1;
  const estimatedDays = countMatchingDays(watchedStartDate, watchedEndDate, watchedDays);
  const estimatedTotal = estimatedDays * estimatedSlotsPerDay;

  const handleSubmit = async () => {
    const values = await form.validateFields();
    setSubmitting(true);
    setSkipped([]);
    try {
      const pickedPeriods = periods
        .filter((p) => (values.periodNos ?? []).includes(p.periodNo))
        .sort((a, b) => a.periodNo - b.periodNo);

      const slots: { periodNo?: number; startTime: string; endTime: string }[] = [];
      if (pickedPeriods.length > 1 && values.mergePeriods === false) {
        pickedPeriods.forEach((p) => {
          slots.push({ periodNo: p.periodNo, startTime: p.startTime, endTime: p.endTime });
        });
      } else {
        const st = (values.startTime as Dayjs)?.format('HH:mm');
        const et = (values.endTime as Dayjs)?.format('HH:mm');
        if (!st || !et || st >= et) {
          message.warning('结束时间必须晚于开始时间');
          return;
        }
        slots.push({
          periodNo: pickedPeriods[0]?.periodNo,
          startTime: st,
          endTime: et,
        });
      }

      let totalCreated = 0;
      const allSkipped: ScheduleConflictView[] = [];
      for (const slot of slots) {
        const res = await batchCreateScheduleItems({
          scheduleId,
          courseId: values.courseId,
          teacherId: values.teacherId,
          lessonTitlePrefix: values.lessonTitlePrefix,
          startDate: values.startDate,
          endDate: values.endDate,
          daysOfWeek: values.daysOfWeek,
          periodNo: slot.periodNo,
          startTime: slot.startTime,
          endTime: slot.endTime,
          location: values.location,
          allowTeacherOverlap: values.allowTeacherOverlap,
          skipConflicts: values.skipConflicts,
        });
        totalCreated += res.createdCount ?? 0;
        if (res.skippedConflicts?.length) {
          allSkipped.push(...res.skippedConflicts);
        }
      }

      if (allSkipped.length > 0) {
        setSkipped(allSkipped);
        message.warning(`已生成 ${totalCreated} 节，跳过 ${allSkipped.length} 节冲突课次`);
      } else {
        message.success(`成功生成 ${totalCreated} 节课次`);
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
      width={isMobile ? '96vw' : 600}
      destroyOnClose
    >
      <Form form={form} layout="vertical">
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
            <StaffSelect users={teachers} placeholder="可选：按姓名或教研组搜索授课老师" />
          </Form.Item>
        ) : null}

        <Form.Item name="lessonTitlePrefix" label="课次标题模板（可选，{n} 代表第几讲）">
          <Input placeholder="如：第{n}讲" />
        </Form.Item>

        <Space style={{ width: '100%' }} wrap>
          <Form.Item
            name="startDate"
            label="开始日期"
            rules={[{ required: true, message: '请输入开始日期' }]}
          >
            <Input type="date" />
          </Form.Item>
          <Form.Item
            name="endDate"
            label="结束日期"
            rules={[{ required: true, message: '请输入结束日期' }]}
          >
            <Input type="date" />
          </Form.Item>
        </Space>

        <Form.Item name="daysOfWeek" label="每周上课日" rules={[{ required: true, message: '请至少选择一天' }]}>
          <Checkbox.Group options={WEEKDAY_OPTIONS} />
        </Form.Item>

        {periods.length > 0 ? (
          <Form.Item
            name="periodNos"
            label="套用节次（可多选，留空则手动选时间）"
            extra="多选节次时，可选择合并为一节连堂大课，或按各节次分别建课"
          >
            <Select
              mode="multiple"
              allowClear
              placeholder="选择作息节次（可多选）"
              onChange={handlePeriodsChange}
              options={periods.map((p) => ({
                value: p.periodNo,
                label: `${p.name} (${p.startTime}-${p.endTime})`,
              }))}
            />
          </Form.Item>
        ) : null}

        {selectedPeriods.length > 1 ? (
          <Form.Item
            name="mergePeriods"
            label="多节次合并为 1 节连堂大课"
            valuePropName="checked"
            extra={
              watchedMerge === false
                ? `将按所选的 ${selectedPeriods.length} 个节次每天分别生成 ${selectedPeriods.length} 条课次`
                : `将合并为 ${selectedPeriods[0].startTime}–${selectedPeriods[selectedPeriods.length - 1].endTime} 的 1 节大课`
            }
          >
            <Switch />
          </Form.Item>
        ) : null}

        {!(selectedPeriods.length > 1 && watchedMerge === false) ? (
          <Space style={{ width: '100%' }} wrap>
            <Form.Item name="startTime" label="开始时间" rules={[{ required: true, message: '必填' }]}>
              <TimePicker format="HH:mm" minuteStep={5} allowClear={false} style={{ width: 130 }} />
            </Form.Item>
            <Form.Item name="endTime" label="结束时间" rules={[{ required: true, message: '必填' }]}>
              <TimePicker format="HH:mm" minuteStep={5} allowClear={false} style={{ width: 130 }} />
            </Form.Item>
          </Space>
        ) : null}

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

        {estimatedTotal > 0 ? (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: skipped.length > 0 ? 10 : 0 }}
            message={`预计生成约 ${estimatedTotal} 节课次（共 ${estimatedDays} 个上课日 × 每天 ${estimatedSlotsPerDay} 个时段）`}
          />
        ) : null}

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
