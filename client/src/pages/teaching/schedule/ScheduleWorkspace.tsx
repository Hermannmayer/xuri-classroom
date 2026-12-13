// 老师与教辅课程表工作台主容器组件（桌面二维周日历/月日历/日程卡片 + 手机端时间轴）。
import { useCallback, useEffect, useState } from 'react';
import { App, Button, Dropdown, Form, Input, Modal, Segmented, Select, Space, Spin, Tag, type MenuProps } from 'antd';
import {
  BookOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  LeftOutlined,
  MoreOutlined,
  PlusOutlined,
  RightOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { get } from '../../../api';
import {
  listClassSchedules,
  listCourses,
  listScheduleItems,
  listSchedulePeriods,
  publishClassSchedule,
  saveClassSchedule,
  type ClassScheduleView,
  type CourseView,
  type ScheduleItemView,
  type SchedulePeriodView,
} from '../../../api/schedule';
import { can, loadAuthorities } from '../../../auth/permissions';
import { PERMISSION_CODES } from '../../../auth/permission-codes';
import { useIsMobile } from '../../../hooks/useIsMobile';
import CourseManageDrawer from './CourseManageDrawer';
import ScheduleBatchModal from './ScheduleBatchModal';
import ScheduleCardList from './ScheduleCardList';
import ScheduleExamTab from './ScheduleExamTab';
import ScheduleImportModal from './ScheduleImportModal';
import ScheduleItemDrawer from './ScheduleItemDrawer';
import ScheduleMobileTimeline from './ScheduleMobileTimeline';
import ScheduleMonthGrid from './ScheduleMonthGrid';
import ScheduleWeekGrid from './ScheduleWeekGrid';
import {
  addDays,
  addMonths,
  formatYmd,
  getMondayOfWeek,
  getMonthGridDays,
  getMonthTitle,
  getWeekTitle,
} from './dateUtils';

type DisplayMode = 'WEEK' | 'MONTH' | 'CARD';

export default function ScheduleWorkspace() {
  const { message } = App.useApp();
  const isMobile = useIsMobile();
  const [authorities, setAuthorities] = useState<string[]>();
  const [viewMode, setViewMode] = useState<'MY' | 'CLASS' | 'TEACHER'>('MY');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('WEEK');
  const [weekStart, setWeekStart] = useState<Date>(() => getMondayOfWeek(new Date()));
  const [monthBase, setMonthBase] = useState<Date>(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));

  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>();
  const [classSchedules, setClassSchedules] = useState<ClassScheduleView[]>([]);
  const [selectedScheduleId, setSelectedScheduleId] = useState<string>();

  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([]);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>();

  const [courses, setCourses] = useState<CourseView[]>([]);
  const [periods, setPeriods] = useState<SchedulePeriodView[]>([]);
  const [items, setItems] = useState<ScheduleItemView[]>([]);
  const [loading, setLoading] = useState(false);

  const [courseDrawerOpen, setCourseDrawerOpen] = useState(false);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [itemDrawerOpen, setItemDrawerOpen] = useState(false);
  const [activeItem, setActiveItem] = useState<ScheduleItemView | null>(null);
  const [quickAddDate, setQuickAddDate] = useState<string>();
  const [quickAddPeriodNo, setQuickAddPeriodNo] = useState<number>();

  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleForm] = Form.useForm();

  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
  }, []);

  const canManageSchedule = authorities ? can(authorities, PERMISSION_CODES.scheduleManage) : false;
  const canAssignTeacher = authorities ? can(authorities, PERMISSION_CODES.scheduleAssignTeacher) : false;
  const canViewAllTeacher =
    authorities ? can(authorities, PERMISSION_CODES.classGrant) || can(authorities, PERMISSION_CODES.scheduleManage) : false;

  const loadBaseMeta = useCallback(async () => {
    try {
      const [clsList, teacherList, courseRes, periodList] = await Promise.all([
        get<{ id: string; name: string }[]>('/api/system/dept/list', { deptType: 'class' }).catch(() => []),
        get<{ id: string; name: string }[]>('/api/system/user/options', { userType: 'staff' }).catch(() => []),
        listCourses({ current: 1, pageSize: 200, selectableOnly: true }).catch(() => ({ data: [], total: 0 })),
        listSchedulePeriods().catch(() => []),
      ]);
      setClasses(clsList || []);
      if (!selectedClassId && clsList?.length) {
        setSelectedClassId(clsList[0].id);
      }
      setTeachers(teacherList || []);
      setCourses(courseRes.data || []);
      setPeriods(periodList || []);
    } catch {
      // 忽略部分下拉权限不足
    }
  }, [selectedClassId]);

  useEffect(() => {
    if (authorities) {
      void loadBaseMeta();
    }
  }, [authorities, loadBaseMeta]);

  const loadClassScheduleList = useCallback(async (classId?: string) => {
    if (!classId) {
      setClassSchedules([]);
      setSelectedScheduleId(undefined);
      return;
    }
    try {
      const list = await listClassSchedules(classId);
      setClassSchedules(list || []);
      setSelectedScheduleId((prev) => (prev && list.some((s) => s.id === prev) ? prev : list[0]?.id));
    } catch {
      setClassSchedules([]);
      setSelectedScheduleId(undefined);
    }
  }, []);

  useEffect(() => {
    if (viewMode === 'CLASS' && selectedClassId) {
      void loadClassScheduleList(selectedClassId);
    }
  }, [viewMode, selectedClassId, loadClassScheduleList]);

  const loadItems = useCallback(async () => {
    if (!authorities) return;
    if (viewMode === 'CLASS' && !selectedClassId) {
      setItems([]);
      return;
    }
    if (viewMode === 'TEACHER' && !selectedTeacherId) {
      setItems([]);
      return;
    }
    const monthCells = !isMobile && displayMode === 'MONTH' ? getMonthGridDays(monthBase) : undefined;
    const startDate = monthCells ? monthCells[0].date : formatYmd(weekStart);
    const endDate = monthCells ? monthCells[monthCells.length - 1].date : formatYmd(addDays(weekStart, 6));

    setLoading(true);
    try {
      const data = await listScheduleItems({
        viewMode,
        classId: viewMode === 'CLASS' ? selectedClassId : undefined,
        scheduleId: viewMode === 'CLASS' ? selectedScheduleId : undefined,
        teacherId: viewMode === 'TEACHER' ? selectedTeacherId : undefined,
        startDate,
        endDate,
      });
      setItems(data || []);
    } finally {
      setLoading(false);
    }
  }, [authorities, viewMode, selectedClassId, selectedScheduleId, selectedTeacherId, weekStart, monthBase, displayMode, isMobile]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const currentSchedule = classSchedules.find((s) => s.id === selectedScheduleId);
  const canEditCurrentSchedule = Boolean(currentSchedule?.canManage);
  const canOperateClassSchedule = viewMode === 'CLASS' && canEditCurrentSchedule && Boolean(selectedScheduleId);

  const handleSaveClassSchedule = async () => {
    const values = await scheduleForm.validateFields();
    const saved = await saveClassSchedule({
      classId: values.classId,
      name: values.name,
      term: values.term,
      startDate: values.startDate,
      endDate: values.endDate,
    });
    message.success('班级课表已创建');
    setScheduleModalOpen(false);
    setSelectedClassId(saved.classId);
    setViewMode('CLASS');
    await loadClassScheduleList(saved.classId);
    setSelectedScheduleId(saved.id);
  };

  const handleTogglePublish = async () => {
    if (!currentSchedule) return;
    const target = currentSchedule.status === 'PUBLISHED' ? 'ARCHIVED' : 'PUBLISHED';
    await publishClassSchedule(currentSchedule.id, target);
    message.success(target === 'PUBLISHED' ? '课表已发布，学员端可见' : '课表已归档');
    await loadClassScheduleList(selectedClassId);
    await loadItems();
  };

  const openQuickAdd = (dateStr: string, periodNo?: number) => {
    setActiveItem(null);
    setQuickAddDate(dateStr);
    setQuickAddPeriodNo(periodNo);
    setItemDrawerOpen(true);
  };

  const moreMenuItems: MenuProps['items'] = [
    ...(canOperateClassSchedule
      ? [
          {
            key: 'batch',
            icon: <CalendarOutlined />,
            label: '按周批量排课',
            onClick: () => setBatchModalOpen(true),
          },
          {
            key: 'publish',
            icon: <CheckCircleOutlined />,
            label: currentSchedule?.status === 'PUBLISHED' ? '归档当前课表' : '发布当前课表',
            onClick: () => void handleTogglePublish(),
          },
        ]
      : []),
    ...(canManageSchedule
      ? [
          {
            key: 'new-schedule',
            icon: <PlusOutlined />,
            label: '新建班级课表',
            onClick: () => {
              scheduleForm.resetFields();
              scheduleForm.setFieldsValue({
                classId: selectedClassId,
                startDate: formatYmd(weekStart),
                endDate: formatYmd(addDays(weekStart, 90)),
              });
              setScheduleModalOpen(true);
            },
          },
        ]
      : []),
    {
      key: 'courses',
      icon: <BookOutlined />,
      label: '课程库与作息节次',
      onClick: () => setCourseDrawerOpen(true),
    },
  ];

  if (!authorities) {
    return (
      <div style={{ padding: 48, textAlign: 'center' }}>
        <Spin />
      </div>
    );
  }

  return (
    <div>
      {!isMobile ? (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 12,
            background: 'var(--xuri-bg-surface)',
            border: '1px solid var(--xuri-border-color)',
            borderRadius: 10,
            padding: '8px 12px',
          }}
        >
          <Space size={8} wrap>
            <Segmented
              size="small"
              value={viewMode}
              onChange={(v) => setViewMode(v as 'MY' | 'CLASS' | 'TEACHER')}
              options={[
                { label: '我的课表', value: 'MY' },
                { label: '按班级', value: 'CLASS' },
                ...(canViewAllTeacher ? [{ label: '按老师', value: 'TEACHER' }] : []),
              ]}
            />
            {viewMode === 'CLASS' ? (
              <>
                <Select
                  size="small"
                  style={{ width: 170 }}
                  showSearch
                  optionFilterProp="label"
                  placeholder="选择班级"
                  value={selectedClassId}
                  onChange={setSelectedClassId}
                  options={classes.map((c) => ({ value: c.id, label: c.name }))}
                />
                <Select
                  size="small"
                  style={{ width: 200 }}
                  placeholder="选择班级课表"
                  value={selectedScheduleId}
                  onChange={setSelectedScheduleId}
                  options={classSchedules.map((s) => ({
                    value: s.id,
                    label: `${s.name} (${s.status === 'PUBLISHED' ? '已发布' : s.status === 'ARCHIVED' ? '已归档' : '草稿'})`,
                  }))}
                />
                {currentSchedule ? (
                  <Tag color={currentSchedule.status === 'PUBLISHED' ? 'green' : 'orange'} style={{ marginRight: 0 }}>
                    {currentSchedule.status === 'PUBLISHED' ? '已发布' : currentSchedule.status === 'ARCHIVED' ? '已归档' : '草稿'}
                  </Tag>
                ) : null}
              </>
            ) : null}
            {viewMode === 'TEACHER' ? (
              <Select
                size="small"
                style={{ width: 170 }}
                showSearch
                optionFilterProp="label"
                placeholder="选择老师"
                value={selectedTeacherId}
                onChange={setSelectedTeacherId}
                options={teachers.map((t) => ({ value: t.id, label: t.name }))}
              />
            ) : null}
          </Space>

          <Space size={6} wrap>
            <Button
              size="small"
              icon={<LeftOutlined />}
              onClick={() =>
                displayMode === 'MONTH'
                  ? setMonthBase(addMonths(monthBase, -1))
                  : setWeekStart(addDays(weekStart, -7))
              }
            />
            <Button
              size="small"
              onClick={() => {
                const now = new Date();
                setWeekStart(getMondayOfWeek(now));
                setMonthBase(new Date(now.getFullYear(), now.getMonth(), 1));
              }}
            >
              {displayMode === 'MONTH' ? `${getMonthTitle(monthBase)} · 今月` : `${getWeekTitle(weekStart)} · 本周`}
            </Button>
            <Button
              size="small"
              icon={<RightOutlined />}
              onClick={() =>
                displayMode === 'MONTH'
                  ? setMonthBase(addMonths(monthBase, 1))
                  : setWeekStart(addDays(weekStart, 7))
              }
            />
            <Segmented
              size="small"
              value={displayMode}
              onChange={(v) => setDisplayMode(v as DisplayMode)}
              options={[
                { label: '周历', value: 'WEEK' },
                { label: '月历', value: 'MONTH' },
                { label: '卡片', value: 'CARD' },
              ]}
            />
            {canOperateClassSchedule ? (
              <>
                <Button size="small" icon={<UploadOutlined />} onClick={() => setImportModalOpen(true)}>
                  Excel 导入
                </Button>
                <Button
                  size="small"
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => openQuickAdd(formatYmd(new Date()))}
                >
                  排课
                </Button>
              </>
            ) : null}
            <Dropdown menu={{ items: moreMenuItems }} trigger={['click']}>
              <Button size="small" icon={<MoreOutlined />}>
                更多
              </Button>
            </Dropdown>
          </Space>
        </div>
      ) : null}

      <Spin spinning={loading}>
        {isMobile ? (
          <ScheduleMobileTimeline
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            canViewAllTeacher={canViewAllTeacher}
            classes={classes}
            selectedClassId={selectedClassId}
            onClassChange={setSelectedClassId}
            teachers={teachers}
            selectedTeacherId={selectedTeacherId}
            onTeacherChange={setSelectedTeacherId}
            weekStart={weekStart}
            onPrevWeek={() => setWeekStart(addDays(weekStart, -7))}
            onNextWeek={() => setWeekStart(addDays(weekStart, 7))}
            onToday={() => setWeekStart(getMondayOfWeek(new Date()))}
            items={items}
            onSelectItem={(item) => {
              setActiveItem(item);
              setItemDrawerOpen(true);
            }}
            onOpenCourses={() => setCourseDrawerOpen(true)}
            canAddItem={canOperateClassSchedule}
            onAddItem={(dateStr) => openQuickAdd(dateStr)}
          />
        ) : displayMode === 'MONTH' ? (
          <ScheduleMonthGrid
            monthBase={monthBase}
            items={items}
            canQuickAdd={canOperateClassSchedule}
            onQuickAddDate={(dateStr) => openQuickAdd(dateStr)}
            onDrillDownDate={(dateStr) => {
              const d = new Date(`${dateStr}T00:00:00`);
              if (!Number.isNaN(d.getTime())) {
                setWeekStart(getMondayOfWeek(d));
                setDisplayMode('WEEK');
              }
            }}
            onSelectItem={(item) => {
              setActiveItem(item);
              setItemDrawerOpen(true);
            }}
          />
        ) : displayMode === 'CARD' ? (
          <ScheduleCardList
            items={items}
            onSelectItem={(item) => {
              setActiveItem(item);
              setItemDrawerOpen(true);
            }}
          />
        ) : (
          <ScheduleWeekGrid
            weekStart={weekStart}
            periods={periods}
            items={items}
            showClassMeta={viewMode !== 'CLASS'}
            canQuickAdd={canOperateClassSchedule}
            onQuickAddDate={openQuickAdd}
            onSelectItem={(item) => {
              setActiveItem(item);
              setItemDrawerOpen(true);
            }}
          />
        )}
      </Spin>

      <CourseManageDrawer
        open={courseDrawerOpen}
        onClose={() => setCourseDrawerOpen(false)}
        authorities={authorities}
        isMobile={isMobile}
        onChanged={() => void loadBaseMeta()}
      />

      {selectedScheduleId ? (
        <>
          <ScheduleBatchModal
            open={batchModalOpen}
            onClose={() => setBatchModalOpen(false)}
            scheduleId={selectedScheduleId}
            defaultStartDate={currentSchedule?.startDate}
            defaultEndDate={currentSchedule?.endDate}
            courses={courses}
            teachers={teachers}
            periods={periods}
            canAssignTeacher={canAssignTeacher}
            isMobile={isMobile}
            onSuccess={() => void loadItems()}
          />
          <ScheduleImportModal
            open={importModalOpen}
            scheduleId={selectedScheduleId}
            scheduleName={currentSchedule?.name}
            onClose={() => setImportModalOpen(false)}
            onImported={() => {
              void loadItems();
              void loadBaseMeta();
            }}
          />
        </>
      ) : null}

      <ScheduleItemDrawer
        open={itemDrawerOpen}
        onClose={() => setItemDrawerOpen(false)}
        scheduleId={selectedScheduleId || activeItem?.scheduleId || ''}
        item={activeItem}
        defaultDate={quickAddDate}
        defaultPeriodNo={quickAddPeriodNo}
        courses={courses}
        teachers={teachers}
        periods={periods}
        canManageSchedule={canManageSchedule}
        canAssignTeacher={canAssignTeacher}
        isMobile={isMobile}
        onSaved={() => void loadItems()}
        renderExamTab={(item) => (
          <ScheduleExamTab item={item} isMobile={isMobile} onChanged={() => void loadItems()} />
        )}
      />

      <Modal
        title="新建班级课表"
        open={scheduleModalOpen}
        onCancel={() => setScheduleModalOpen(false)}
        onOk={() => void handleSaveClassSchedule()}
        width={isMobile ? '94vw' : 460}
        destroyOnClose
      >
        <Form form={scheduleForm} layout="vertical">
          <Form.Item name="classId" label="所属班级" rules={[{ required: true, message: '请选择班级' }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={classes.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Form.Item>
          <Form.Item name="name" label="课表名称" rules={[{ required: true, message: '请输入课表名称' }]}>
            <Input placeholder="如：2026秋·电工1班课表" />
          </Form.Item>
          <Form.Item name="term" label="学期/期次">
            <Input placeholder="如：2026-Q4" />
          </Form.Item>
          <Space style={{ width: '100%' }} wrap>
            <Form.Item name="startDate" label="开始日期" rules={[{ required: true, message: '必填' }]}>
              <Input type="date" />
            </Form.Item>
            <Form.Item name="endDate" label="结束日期" rules={[{ required: true, message: '必填' }]}>
              <Input type="date" />
            </Form.Item>
          </Space>
        </Form>
      </Modal>
    </div>
  );
}
