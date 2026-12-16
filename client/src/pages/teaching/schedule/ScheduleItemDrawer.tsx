// 单节排课、调课与课次详情抽屉组件。
import { useEffect, useState, type ReactNode } from 'react';
import {
  Alert,
  App,
  Button,
  Drawer,
  Form,
  Input,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  TimePicker,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  checkScheduleConflicts,
  deleteScheduleItem,
  saveScheduleItem,
  updateScheduleItemStatus,
  type CourseView,
  type ScheduleConflictView,
  type ScheduleItemView,
  type SchedulePeriodView,
} from '../../../api/schedule';
import { getWithPagination } from '../../../api';
import StaffSelect, { type StaffOption } from '../../../components/StaffSelect';
import { formatHm } from '../../../utils/scheduleDateUtils';
import { publishClassScheduleNotice } from './scheduleExport';

interface Props {
  open: boolean;
  onClose: () => void;
  scheduleId: string;
  item?: ScheduleItemView | null;
  defaultDate?: string;
  defaultPeriodNo?: number;
  courses: CourseView[];
  teachers: StaffOption[];
  periods: SchedulePeriodView[];
  canManageSchedule: boolean;
  canAssignTeacher: boolean;
  canNotifyClass?: boolean;
  defaultClassId?: string;
  isMobile: boolean;
  onSaved: () => void;
  renderExamTab?: (item: ScheduleItemView) => ReactNode;
}

export default function ScheduleItemDrawer({
  open,
  onClose,
  scheduleId,
  item,
  defaultDate,
  defaultPeriodNo,
  courses,
  teachers,
  periods,
  canManageSchedule,
  canAssignTeacher,
  canNotifyClass = false,
  defaultClassId,
  isMobile,
  onSaved,
  renderExamTab,
}: Props) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [conflicts, setConflicts] = useState<ScheduleConflictView[]>([]);
  const [repos, setRepos] = useState<{ id: string; name: string }[]>([]);
  const [files, setFiles] = useState<{ id: string; originalName: string }[]>([]);
  const [notifyStudents, setNotifyStudents] = useState(false);

  const isCreate = !item?.id;
  const canEditScheduleFields = isCreate ? canManageSchedule : Boolean(item?.canEdit);
  const canEditContentFields = isCreate ? canManageSchedule : Boolean(item?.canEditContent);
  const effectiveScheduleId = item?.scheduleId || scheduleId;
  const effectiveClassId = item?.classId || defaultClassId;

  useEffect(() => {
    if (!open) return;
    setConflicts([]);
    setNotifyStudents(false);
    void getWithPagination<{ id: string; name: string }>('/api/repo/list', { current: 1, pageSize: 100 })
      .then((res) => setRepos(res.data || []))
      .catch(() => setRepos([]));
    void getWithPagination<{ id: string; originalName: string }>('/api/file/picker', { current: 1, pageSize: 100 })
      .then((res) => setFiles(res.data || []))
      .catch(() => setFiles([]));

    if (item) {
      form.setFieldsValue({
        courseId: item.courseId,
        teacherId: item.teacherId,
        lessonTitle: item.lessonTitle,
        lessonDate: item.lessonDate,
        periodNo: item.periodNo,
        startTime: dayjs(formatHm(item.startAt), 'HH:mm'),
        endTime: dayjs(formatHm(item.endAt), 'HH:mm'),
        location: item.location,
        summary: item.config?.summary,
        fileIds: item.config?.fileIds || [],
        repoIds: item.config?.repoIds || [],
        repoAccessMode: item.config?.repoAccessMode || 'LESSON_DAY',
        allowTeacherOverlap: Boolean(item.config?.allowTeacherOverlap),
      });
    } else {
      form.resetFields();
      const matchedPeriod =
        (defaultPeriodNo ? periods.find((p) => p.periodNo === defaultPeriodNo) : undefined) ?? periods[0];
      form.setFieldsValue({
        lessonDate: defaultDate,
        periodNo: matchedPeriod?.periodNo,
        startTime: dayjs(matchedPeriod?.startTime || '08:30', 'HH:mm'),
        endTime: dayjs(matchedPeriod?.endTime || '10:00', 'HH:mm'),
        allowTeacherOverlap: false,
        fileIds: [],
        repoIds: [],
        repoAccessMode: 'LESSON_DAY',
      });
    }
  }, [open, item, defaultDate, defaultPeriodNo, periods, form]);

  const toHm = (val: string | Dayjs | undefined): string => {
    if (!val) return '';
    return typeof val === 'string' ? val : val.format('HH:mm');
  };
  const buildDateTimeStr = (dateStr: string, hm: string | Dayjs) => `${dateStr} ${toHm(hm)}:00`;

  const runConflictCheck = async () => {
    const values = form.getFieldsValue();
    if (!values.lessonDate || !values.startTime || !values.endTime || !effectiveScheduleId) return;
    try {
      const list = await checkScheduleConflicts({
        excludeItemId: item?.id,
        scheduleId: effectiveScheduleId,
        teacherId: values.teacherId,
        startAt: buildDateTimeStr(values.lessonDate, values.startTime),
        endAt: buildDateTimeStr(values.lessonDate, values.endTime),
        allowTeacherOverlap: values.allowTeacherOverlap,
      });
      setConflicts(list || []);
    } catch {
      setConflicts([]);
    }
  };

  const handlePeriodSelect = (periodNo?: number) => {
    if (!periodNo) return;
    const p = periods.find((entry) => entry.periodNo === periodNo);
    if (p) {
      form.setFieldsValue({ startTime: dayjs(p.startTime, 'HH:mm'), endTime: dayjs(p.endTime, 'HH:mm') });
      void runConflictCheck();
    }
  };

  const handleCourseSelect = (courseId: string) => {
    const course = courses.find((c) => c.id === courseId);
    const currentRepos: string[] = form.getFieldValue('repoIds') || [];
    if (course?.defaultRepoId && currentRepos.length === 0) {
      form.setFieldsValue({ repoIds: [course.defaultRepoId] });
    }
  };

  const handleSave = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      const res = await saveScheduleItem({
        id: item?.id,
        scheduleId: effectiveScheduleId,
        courseId: values.courseId,
        teacherId: values.teacherId,
        lessonTitle: values.lessonTitle,
        lessonDate: values.lessonDate,
        periodNo: values.periodNo,
        startAt: buildDateTimeStr(values.lessonDate, values.startTime),
        endAt: buildDateTimeStr(values.lessonDate, values.endTime),
        location: values.location,
        config: {
          summary: values.summary,
          fileIds: values.fileIds || [],
          repoIds: values.repoIds || [],
          repoAccessMode: values.repoAccessMode || 'LESSON_DAY',
          allowTeacherOverlap: Boolean(values.allowTeacherOverlap),
        },
      });
      if (res.rescheduledExamCount > 0) {
        message.success(`课次已保存，并同步顺延 ${res.rescheduledExamCount} 个相对时间发卷任务`);
      } else {
        message.success('课次已保存');
      }
      if (!isCreate && notifyStudents && canNotifyClass && effectiveClassId) {
        const courseName =
          courses.find((c) => c.id === values.courseId)?.name || item?.courseName || '课程';
        const teacherName = teachers.find((t) => t.id === values.teacherId)?.name;
        const lines = [
          `课程：${courseName}${values.lessonTitle ? `（${values.lessonTitle}）` : ''}`,
          `最新上课时间：${values.lessonDate} ${values.startTime}-${values.endTime}`,
          values.location ? `上课地点：${values.location}` : undefined,
          teacherName ? `授课老师：${teacherName}` : undefined,
          '请各位同学按最新课表安排准时参加。',
        ].filter(Boolean);
        try {
          await publishClassScheduleNotice({
            classId: effectiveClassId,
            title: `【调课通知】${courseName}上课安排更新`,
            content: lines.join('\n'),
          });
          message.success('已同步发布班级调课公告');
        } catch {
          message.warning('课次已保存，但班级公告发送失败，请前往公告页手动通知');
        }
      }
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!item?.id) return;
    const target = item.status === 'CANCELLED' ? 'NORMAL' : 'CANCELLED';
    const res = await updateScheduleItemStatus(item.id, target);
    if (target === 'CANCELLED' && res.dispatchedExamWarningCount > 0) {
      message.warning(`已停课（注意：本节课已有 ${res.dispatchedExamWarningCount} 场已发试卷，如需关闭请到安排试卷页操作）`);
    } else {
      message.success(target === 'CANCELLED' ? '已标记为停课' : '已恢复正常上课');
    }
    if (notifyStudents && canNotifyClass && effectiveClassId) {
      const courseName = item.courseName || '课程';
      const timeRange = `${item.lessonDate} ${formatHm(item.startAt)}-${formatHm(item.endAt)}`;
      const isCancelled = target === 'CANCELLED';
      try {
        await publishClassScheduleNotice({
          classId: effectiveClassId,
          title: isCancelled ? `【停课通知】${courseName}临时停课` : `【复课通知】${courseName}恢复上课`,
          content: isCancelled
            ? `原定于 ${timeRange} 的《${courseName}》已取消上课，后续补课安排将另行通知。`
            : `原定于 ${timeRange} 的《${courseName}》已恢复正常上课，请同学们按时参加。`,
        });
        message.success(isCancelled ? '已同步发布班级停课公告' : '已同步发布班级复课公告');
      } catch {
        message.warning('课次状态已更新，但班级公告发送失败，请前往公告页手动通知');
      }
    }
    onSaved();
    onClose();
  };

  const handleDelete = async () => {
    if (!item?.id) return;
    await deleteScheduleItem(item.id);
    message.success('课次已删除');
    onSaved();
    onClose();
  };

  const basicForm = (
    <Form form={form} layout="vertical" size={isMobile ? 'middle' : 'small'}>
      {item ? (
        <Space style={{ marginBottom: 10 }} wrap>
          {item.className ? <Tag color="blue">{item.className}</Tag> : null}
          <Tag color={item.status === 'CANCELLED' ? 'red' : item.status === 'RESCHEDULED' ? 'orange' : 'green'}>
            {item.status === 'CANCELLED' ? '已停课' : item.status === 'RESCHEDULED' ? '已调课' : '正常'}
          </Tag>
        </Space>
      ) : null}

      <Form.Item name="courseId" label="课程" rules={[{ required: true, message: '请选择课程' }]}>
        <Select
          disabled={!canEditScheduleFields}
          showSearch
          optionFilterProp="label"
          onChange={handleCourseSelect}
          options={courses.map((c) => ({ value: c.id, label: c.name }))}
        />
      </Form.Item>

      <Form.Item name="lessonTitle" label="本节主题 / 章节">
        <Input disabled={!canEditContentFields} placeholder="如：第3讲 高压绝缘测试" />
      </Form.Item>

      <Form.Item name="teacherId" label="授课老师">
        <StaffSelect
          users={teachers}
          disabled={!canEditScheduleFields || !canAssignTeacher}
          placeholder="选择授课老师"
          onChange={() => void runConflictCheck()}
        />
      </Form.Item>

      <Space style={{ width: '100%' }} wrap>
        <Form.Item name="lessonDate" label="上课日期" rules={[{ required: true, message: '必填' }]}>
          <Input type="date" disabled={!canEditScheduleFields} onChange={() => void runConflictCheck()} />
        </Form.Item>
        {periods.length > 0 ? (
          <Form.Item name="periodNo" label="作息节次">
            <Select
              allowClear
              disabled={!canEditScheduleFields}
              style={{ width: 130 }}
              onChange={handlePeriodSelect}
              options={periods.map((p) => ({ value: p.periodNo, label: p.name }))}
            />
          </Form.Item>
        ) : null}
        <Form.Item name="startTime" label="开始时间" rules={[{ required: true, message: '必填' }]}>
          <TimePicker
            format="HH:mm"
            minuteStep={5}
            allowClear={false}
            disabled={!canEditScheduleFields}
            style={{ width: 110 }}
            onChange={() => void runConflictCheck()}
          />
        </Form.Item>
        <Form.Item name="endTime" label="结束时间" rules={[{ required: true, message: '必填' }]}>
          <TimePicker
            format="HH:mm"
            minuteStep={5}
            allowClear={false}
            disabled={!canEditScheduleFields}
            style={{ width: 110 }}
            onChange={() => void runConflictCheck()}
          />
        </Form.Item>
      </Space>

      <Form.Item name="location" label="教室 / 上课地点">
        <Input disabled={!canEditScheduleFields} placeholder="如：实训楼 201" />
      </Form.Item>

      {canEditScheduleFields ? (
        <Form.Item name="allowTeacherOverlap" label="允许老师合班授课" valuePropName="checked">
          <Switch onChange={() => void runConflictCheck()} />
        </Form.Item>
      ) : null}

      {conflicts.length > 0 ? (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          message="检测到排课时间冲突"
          description={conflicts.map((c, idx) => (
            <div key={idx}>{c.message}</div>
          ))}
        />
      ) : null}

      <Form.Item name="fileIds" label="本节关联课件资料">
        <Select
          mode="multiple"
          disabled={!canEditContentFields}
          optionFilterProp="label"
          placeholder="从文件库选择关联资料"
          options={files.map((f) => ({ value: f.id, label: f.originalName }))}
        />
      </Form.Item>

      <Form.Item name="repoIds" label="配套练习题库">
        <Select
          mode="multiple"
          disabled={!canEditContentFields}
          optionFilterProp="label"
          placeholder="选择配套练习题库"
          options={repos.map((r) => ({ value: r.id, label: r.name }))}
        />
      </Form.Item>

      <Form.Item
        name="repoAccessMode"
        label="题库开放周期"
        tooltip="控制学员何时可通过本节配套题库进入练习；若班级资源已单独长期开放，则以班级资源为准。"
      >
        <Select
          disabled={!canEditContentFields}
          options={[
            { value: 'LESSON_DAY', label: '仅上课当天开放（默认）' },
            { value: 'FROM_LESSON_DAY', label: '上课当天及之后开放' },
            { value: 'SCHEDULE', label: '随已发布课表全周期开放' },
          ]}
        />
      </Form.Item>

      <Form.Item name="summary" label="课次摘要 / 授课说明">
        <Input.TextArea rows={2} disabled={!canEditContentFields} />
      </Form.Item>

      {!isCreate && canEditScheduleFields && canNotifyClass && effectiveClassId ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '8px 10px',
            marginBottom: 14,
            borderRadius: 6,
            background: 'var(--bp-surface-2)',
            fontSize: 12,
          }}
        >
          <span>保存调课或停/复课时，同步向班级学员发送公告通知</span>
          <Switch size="small" checked={notifyStudents} onChange={setNotifyStudents} />
        </div>
      ) : null}

      <Space wrap>
        {canEditContentFields ? (
          <Button type="primary" loading={saving} onClick={() => void handleSave()}>
            保存
          </Button>
        ) : null}
        {item?.id && canEditScheduleFields ? (
          <>
            <Popconfirm
              title={item.status === 'CANCELLED' ? '确认恢复该课次？' : '停课将自动取消待发定时试卷，确认继续？'}
              onConfirm={() => void handleToggleStatus()}
            >
              <Button>{item.status === 'CANCELLED' ? '恢复上课' : '停课'}</Button>
            </Popconfirm>
            <Popconfirm title="确认删除该课次？" onConfirm={() => void handleDelete()}>
              <Button danger>删除课次</Button>
            </Popconfirm>
          </>
        ) : null}
      </Space>
    </Form>
  );

  return (
    <Drawer
      title={isCreate ? '新增课次' : `${item?.courseName || '课次详情'}`}
      open={open}
      onClose={onClose}
      width={isMobile ? '100%' : 580}
      destroyOnClose
    >
      {item?.id && renderExamTab ? (
        <Tabs
          items={[
            { key: 'detail', label: '课次详情与资料', children: basicForm },
            { key: 'exam', label: `安排试卷 (${item.examCount ?? 0})`, children: renderExamTab(item) },
          ]}
        />
      ) : (
        basicForm
      )}
    </Drawer>
  );
}
