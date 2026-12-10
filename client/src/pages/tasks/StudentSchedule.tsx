// 学员端「我的课表」工作台（桌面 7 列周网格 + 手机端日时间轴卡片）。
import { useCallback, useEffect, useState } from 'react';
import { Button, Empty, Space, Spin, Tag } from 'antd';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { getStudentScheduleWeek, type StudentScheduleItemView } from '../../api/schedule';
import { useIsMobile } from '../../hooks/useIsMobile';
import { addDays, formatHm, formatYmd, getMondayOfWeek, getWeekDays, getWeekTitle } from '../teaching/schedule/dateUtils';
import StudentLessonDrawer from './StudentLessonDrawer';

export default function StudentSchedule() {
  const isMobile = useIsMobile();
  const [weekStart, setWeekStart] = useState<Date>(() => getMondayOfWeek(new Date()));
  const [items, setItems] = useState<StudentScheduleItemView[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeItemId, setActiveItemId] = useState<string>();

  const days = getWeekDays(weekStart);
  const todayStr = formatYmd(new Date());
  const [activeDate, setActiveDate] = useState<string>(todayStr);

  useEffect(() => {
    if (!days.some((d) => d.date === activeDate)) {
      setActiveDate(days.some((d) => d.date === todayStr) ? todayStr : days[0].date);
    }
  }, [weekStart, days, activeDate, todayStr]);

  const loadWeek = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getStudentScheduleWeek(formatYmd(weekStart), formatYmd(addDays(weekStart, 6)));
      setItems(data || []);
    } finally {
      setLoading(false);
    }
  }, [weekStart]);

  useEffect(() => {
    void loadWeek();
  }, [loadWeek]);

  const renderBadges = (item: StudentScheduleItemView) => {
    const hasOpenExam = item.exams?.some((e) => e.examStatus === 'OPEN');
    const hasPendingExam = item.exams?.some((e) => e.examStatus === 'NOT_STARTED');
    return (
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
        {item.status === 'CANCELLED' ? <Tag color="default">已停课</Tag> : null}
        {hasOpenExam ? <Tag color="red">有待考</Tag> : hasPendingExam ? <Tag color="orange">即将开考</Tag> : null}
        {(item.materialCount ?? 0) > 0 ? <Tag color="blue">课件 {item.materialCount} 份</Tag> : null}
      </div>
    );
  };

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--bp-surface)',
          border: '1px solid var(--bp-line, #e5e7eb)',
          borderRadius: 10,
          padding: '8px 12px',
          marginBottom: 12,
          gap: 4,
        }}
      >
        <Button
          size={isMobile ? 'small' : 'middle'}
          icon={<LeftOutlined />}
          onClick={() => setWeekStart(addDays(weekStart, -7))}
          style={isMobile ? { padding: '0 4px', flexShrink: 0 } : undefined}
        >
          {isMobile ? '上周' : ''}
        </Button>
        <Button
          size={isMobile ? 'small' : 'middle'}
          type="text"
          onClick={() => setWeekStart(getMondayOfWeek(new Date()))}
          style={{ fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}
        >
          {getWeekTitle(weekStart)} · 今天
        </Button>
        <Button
          size={isMobile ? 'small' : 'middle'}
          icon={<RightOutlined />}
          onClick={() => setWeekStart(addDays(weekStart, 7))}
          style={isMobile ? { padding: '0 4px', flexShrink: 0 } : undefined}
        >
          {isMobile ? '下周' : ''}
        </Button>
      </div>

      <Spin spinning={loading}>
        {isMobile ? (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4, marginBottom: 12 }}>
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
                      border: isToday && !isSelected ? '1px solid var(--bp-orange, #1677ff)' : '1px solid transparent',
                      background: isSelected ? 'var(--bp-orange, #1677ff)' : 'var(--bp-surface)',
                      color: isSelected ? '#fff' : 'var(--bp-text)',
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
                        background: hasLessons ? (isSelected ? '#fff' : 'var(--bp-orange, #1677ff)') : 'transparent',
                      }}
                    />
                  </button>
                );
              })}
            </div>

            {items.filter((it) => it.lessonDate === activeDate).length === 0 ? (
              <div style={{ background: 'var(--bp-surface)', borderRadius: 10, padding: 28, textAlign: 'center' }}>
                <Empty description="当天暂无课程安排" />
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {items
                  .filter((it) => it.lessonDate === activeDate)
                  .map((item) => (
                    <div
                      key={item.id}
                      onClick={() => setActiveItemId(item.id)}
                      style={{
                        borderRadius: 10,
                        background: 'var(--bp-surface)',
                        border: '1px solid var(--bp-line, #e5e7eb)',
                        padding: 12,
                        display: 'flex',
                        gap: 12,
                        opacity: item.status === 'CANCELLED' ? 0.65 : 1,
                      }}
                    >
                      <div
                        style={{
                          minWidth: 54,
                          borderRight: '2px solid var(--bp-orange, #1677ff)',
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
                        <Space size={4} wrap>
                          {item.className ? <Tag color="cyan">{item.className}</Tag> : null}
                          <span style={{ fontWeight: 600, fontSize: 15 }}>{item.courseName}</span>
                        </Space>
                        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginTop: 4 }}>
                          {item.teacherName ? `授课：${item.teacherName}` : ''}
                          {item.location ? ` · ${item.location}` : ''}
                        </div>
                        {renderBadges(item)}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
              gap: 10,
              alignItems: 'stretch',
            }}
          >
            {days.map((day) => {
              const dayItems = items.filter((item) => item.lessonDate === day.date);
              const isToday = day.date === todayStr;
              return (
                <div
                  key={day.date}
                  style={{
                    background: 'var(--bp-surface)',
                    border: isToday ? '1.5px solid var(--bp-orange, #1677ff)' : '1px solid var(--bp-line, #e5e7eb)',
                    borderRadius: 10,
                    padding: 10,
                    minHeight: 240,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ paddingBottom: 6, borderBottom: '1px solid var(--bp-line, #e5e7eb)' }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{day.label}</div>
                    <div style={{ fontSize: 11, color: isToday ? 'var(--bp-orange, #1677ff)' : 'var(--bp-text-soft)' }}>
                      {day.date.slice(5)}
                    </div>
                  </div>
                  {dayItems.length === 0 ? (
                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={false} />
                    </div>
                  ) : (
                    dayItems.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => setActiveItemId(item.id)}
                        style={{
                          padding: 8,
                          borderRadius: 8,
                          cursor: 'pointer',
                          background: item.status === 'CANCELLED' ? 'var(--bp-surface-2)' : 'rgba(22, 119, 255, 0.06)',
                          borderLeft: item.status === 'CANCELLED' ? '3px solid #999' : '3px solid var(--bp-orange, #1677ff)',
                          opacity: item.status === 'CANCELLED' ? 0.65 : 1,
                        }}
                      >
                        <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
                          {formatHm(item.startAt)} - {formatHm(item.endAt)}
                        </div>
                        <div style={{ fontWeight: 600, fontSize: 13, marginTop: 2 }}>{item.courseName}</div>
                        {item.className ? <Tag style={{ marginTop: 4 }}>{item.className}</Tag> : null}
                        {renderBadges(item)}
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Spin>

      <StudentLessonDrawer
        open={Boolean(activeItemId)}
        itemId={activeItemId}
        isMobile={isMobile}
        onClose={() => setActiveItemId(undefined)}
      />
    </div>
  );
}
