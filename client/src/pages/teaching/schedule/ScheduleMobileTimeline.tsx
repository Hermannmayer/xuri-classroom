// 老师与教辅手机端日时间轴课表视图组件。
import { useEffect, useState } from 'react';
import { Button, Empty, Segmented, Select, Space, Tag } from 'antd';
import { BookOutlined, LeftOutlined, PlusOutlined, RightOutlined } from '@ant-design/icons';
import type { ScheduleItemView } from '../../../api/schedule';
import { formatHm, formatYmd, getWeekDays, getWeekTitle } from '../../../utils/scheduleDateUtils';

interface Props {
  viewMode: 'MY' | 'CLASS' | 'TEACHER';
  onViewModeChange: (mode: 'MY' | 'CLASS' | 'TEACHER') => void;
  canViewAllTeacher: boolean;
  classes: { id: string; name: string }[];
  selectedClassId?: string;
  onClassChange: (id: string) => void;
  teachers: { id: string; name: string }[];
  selectedTeacherId?: string;
  onTeacherChange: (id: string) => void;
  weekStart: Date;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onToday: () => void;
  items: ScheduleItemView[];
  onSelectItem: (item: ScheduleItemView) => void;
  onOpenCourses: () => void;
  canAddItem: boolean;
  onAddItem: (dateStr: string) => void;
}

export default function ScheduleMobileTimeline({
  viewMode,
  onViewModeChange,
  canViewAllTeacher,
  classes,
  selectedClassId,
  onClassChange,
  teachers,
  selectedTeacherId,
  onTeacherChange,
  weekStart,
  onPrevWeek,
  onNextWeek,
  onToday,
  items,
  onSelectItem,
  onOpenCourses,
  canAddItem,
  onAddItem,
}: Props) {
  const days = getWeekDays(weekStart);
  const todayStr = formatYmd(new Date());
  const [activeDate, setActiveDate] = useState<string>(todayStr);

  useEffect(() => {
    if (!days.some((d) => d.date === activeDate)) {
      setActiveDate(days.some((d) => d.date === todayStr) ? todayStr : days[0].date);
    }
  }, [weekStart, days, activeDate, todayStr]);

  const dayItems = items.filter((item) => item.lessonDate === activeDate);

  const segmentOptions = [
    { label: '我的课表', value: 'MY' },
    { label: '按班级', value: 'CLASS' },
    ...(canViewAllTeacher ? [{ label: '按老师', value: 'TEACHER' }] : []),
  ];

  return (
    <div style={{ paddingBottom: 76, overflowX: 'hidden' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <Segmented
          size="small"
          value={viewMode}
          onChange={(v) => onViewModeChange(v as 'MY' | 'CLASS' | 'TEACHER')}
          options={segmentOptions}
        />
        <Button size="small" icon={<BookOutlined />} onClick={onOpenCourses}>
          课程库
        </Button>
      </div>

      {viewMode === 'CLASS' ? (
        <Select
          style={{ width: '100%', marginBottom: 8 }}
          showSearch
          optionFilterProp="label"
          placeholder="选择班级"
          value={selectedClassId}
          onChange={onClassChange}
          options={classes.map((c) => ({ value: c.id, label: c.name }))}
        />
      ) : null}

      {viewMode === 'TEACHER' ? (
        <Select
          style={{ width: '100%', marginBottom: 8 }}
          showSearch
          optionFilterProp="label"
          placeholder="选择授课老师"
          value={selectedTeacherId}
          onChange={onTeacherChange}
          options={teachers.map((t) => ({ value: t.id, label: t.name }))}
        />
      ) : null}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--xuri-bg-surface)',
          border: '1px solid var(--xuri-border-color)',
          borderRadius: 10,
          padding: '6px 8px',
          marginBottom: 8,
          gap: 4,
        }}
      >
        <Button
          size="small"
          type="text"
          icon={<LeftOutlined />}
          onClick={onPrevWeek}
          style={{ padding: '0 4px', flexShrink: 0 }}
        >
          上周
        </Button>
        <Button
          size="small"
          type="text"
          onClick={onToday}
          style={{
            fontWeight: 600,
            fontSize: 12,
            padding: '0 4px',
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {getWeekTitle(weekStart)} · 今天
        </Button>
        <Button
          size="small"
          type="text"
          onClick={onNextWeek}
          style={{ padding: '0 4px', flexShrink: 0 }}
        >
          下周 <RightOutlined />
        </Button>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 4,
          marginBottom: 12,
        }}
      >
        {days.map((d) => {
          const isSelected = d.date === activeDate;
          const hasLessons = items.some((it) => it.lessonDate === d.date);
          const isToday = d.date === todayStr;
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => setActiveDate(d.date)}
              style={{
                flex: 1,
                border: isToday && !isSelected ? '1px solid var(--xuri-color-primary)' : '1px solid transparent',
                background: isSelected ? 'var(--xuri-color-primary)' : 'var(--xuri-bg-surface)',
                color: isSelected ? 'var(--xuri-text-on-primary)' : 'var(--xuri-text-primary)',
                borderRadius: 10,
                padding: '6px 2px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 2,
                cursor: 'pointer',
              }}
            >
              <span style={{ fontSize: 11, opacity: isSelected ? 0.9 : 0.7 }}>{d.label.replace('周', '')}</span>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{d.dayNum}</span>
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: '50%',
                  background: hasLessons ? (isSelected ? 'var(--xuri-text-on-primary)' : 'var(--xuri-color-primary)') : 'transparent',
                }}
              />
            </button>
          );
        })}
      </div>

      {dayItems.length === 0 ? (
        <div
          style={{
            background: 'var(--xuri-bg-surface)',
            borderRadius: 10,
            padding: 28,
            textAlign: 'center',
          }}
        >
          <Empty description="当天暂无排课" />
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {dayItems.map((item) => {
            const cancelled = item.status === 'CANCELLED';
            return (
              <div
                key={item.id}
                onClick={() => onSelectItem(item)}
                style={{
                  borderRadius: 10,
                  background: 'var(--xuri-bg-surface)',
                  border: '1px solid var(--xuri-border-color)',
                  padding: 12,
                  display: 'flex',
                  gap: 12,
                  opacity: cancelled ? 0.7 : 1,
                }}
              >
                <div
                  style={{
                    minWidth: 54,
                    borderRight: '2px solid var(--xuri-color-primary)',
                    paddingRight: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    fontSize: 12,
                    color: 'var(--bp-text-soft)',
                  }}
                >
                  <div style={{ fontWeight: 600, color: 'var(--bp-text)' }}>{formatHm(item.startAt)}</div>
                  <div>{formatHm(item.endAt)}</div>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <div style={{ fontWeight: 600, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.courseName}
                    </div>
                    <Space size={4}>
                      <Tag color={cancelled ? 'default' : 'green'} style={{ marginInlineEnd: 0 }}>
                        {cancelled ? '已停课' : '正常'}
                      </Tag>
                      {item.scheduleStatus === 'DRAFT' ? (
                        <Tag color="orange" style={{ marginInlineEnd: 0 }}>
                          草稿
                        </Tag>
                      ) : null}
                    </Space>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginTop: 4 }}>
                    {item.className}
                    {item.teacherName ? ` · ${item.teacherName}` : ''}
                    {item.location ? ` · ${item.location}` : ''}
                  </div>
                  {item.lessonTitle ? (
                    <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginTop: 2 }}>{item.lessonTitle}</div>
                  ) : null}
                  <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                    <Button size="small" style={{ minHeight: 36 }}>
                      资料/配置
                    </Button>
                    {item.canDispatchExam ? (
                      <Button size="small" style={{ minHeight: 36 }}>
                        安排试卷{(item.examCount ?? 0) > 0 ? ` (${item.examCount})` : ''}
                      </Button>
                    ) : null}
                    {item.canEdit ? (
                      <Button size="small" style={{ minHeight: 36 }}>
                        调课/停课
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {canAddItem ? (
        <Button
          type="primary"
          shape="round"
          size="large"
          icon={<PlusOutlined />}
          onClick={() => onAddItem(activeDate)}
          style={{
            position: 'fixed',
            right: 16,
            bottom: 'calc(56px + env(safe-area-inset-bottom, 0px) + 72px + var(--sk-batch-bar-offset, 0px))',
            zIndex: 890,
            boxShadow: 'var(--xuri-shadow-float)',
          }}
        >
          排课
        </Button>
      ) : null}
    </div>
  );
}
