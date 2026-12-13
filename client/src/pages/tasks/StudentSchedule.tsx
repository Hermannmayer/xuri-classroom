// 学员端「我的课表」工作台（桌面二维周日历/月日历/日程卡片 + 手机端时间轴）。
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Empty, Popover, Segmented, Space, Spin, Tag } from 'antd';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { getStudentScheduleWeek, type StudentScheduleItemView } from '../../api/schedule';
import { useIsMobile } from '../../hooks/useIsMobile';
import {
  addDays,
  addMonths,
  formatHm,
  formatYmd,
  getCourseTone,
  getMondayOfWeek,
  getMonthGridDays,
  getMonthTitle,
  getWeekDays,
  getWeekTitle,
} from '../teaching/schedule/dateUtils';
import StudentLessonDrawer from './StudentLessonDrawer';

type DisplayMode = 'WEEK' | 'MONTH' | 'CARD';

const WEEK_HEADERS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export default function StudentSchedule() {
  const isMobile = useIsMobile();
  const [displayMode, setDisplayMode] = useState<DisplayMode>('WEEK');
  const [weekStart, setWeekStart] = useState<Date>(() => getMondayOfWeek(new Date()));
  const [monthBase, setMonthBase] = useState<Date>(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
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
    const monthCells = !isMobile && displayMode === 'MONTH' ? getMonthGridDays(monthBase) : undefined;
    const startDate = monthCells ? monthCells[0].date : formatYmd(weekStart);
    const endDate = monthCells ? monthCells[monthCells.length - 1].date : formatYmd(addDays(weekStart, 6));
    setLoading(true);
    try {
      const data = await getStudentScheduleWeek(startDate, endDate);
      setItems(data || []);
    } finally {
      setLoading(false);
    }
  }, [weekStart, monthBase, displayMode, isMobile]);

  useEffect(() => {
    void loadWeek();
  }, [loadWeek]);

  const timeSlots = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      set.add(`${formatHm(it.startAt)}-${formatHm(it.endAt)}`);
    }
    return Array.from(set).sort();
  }, [items]);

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
          flexWrap: 'wrap',
          background: 'var(--xuri-bg-surface)',
          border: '1px solid var(--xuri-border-color)',
          borderRadius: 10,
          padding: '8px 12px',
          marginBottom: 12,
          gap: 6,
        }}
      >
        <Space size={6}>
          <Button
            size={isMobile ? 'small' : 'middle'}
            icon={<LeftOutlined />}
            onClick={() =>
              !isMobile && displayMode === 'MONTH'
                ? setMonthBase(addMonths(monthBase, -1))
                : setWeekStart(addDays(weekStart, -7))
            }
            style={isMobile ? { padding: '0 4px', flexShrink: 0 } : undefined}
          >
            {isMobile ? '上周' : ''}
          </Button>
          <Button
            size={isMobile ? 'small' : 'middle'}
            type="text"
            onClick={() => {
              const now = new Date();
              setWeekStart(getMondayOfWeek(now));
              setMonthBase(new Date(now.getFullYear(), now.getMonth(), 1));
            }}
            style={{ fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {!isMobile && displayMode === 'MONTH' ? `${getMonthTitle(monthBase)} · 今月` : `${getWeekTitle(weekStart)} · 今天`}
          </Button>
          <Button
            size={isMobile ? 'small' : 'middle'}
            icon={<RightOutlined />}
            onClick={() =>
              !isMobile && displayMode === 'MONTH'
                ? setMonthBase(addMonths(monthBase, 1))
                : setWeekStart(addDays(weekStart, 7))
            }
            style={isMobile ? { padding: '0 4px', flexShrink: 0 } : undefined}
          >
            {isMobile ? '下周' : ''}
          </Button>
        </Space>

        {!isMobile ? (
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
        ) : null}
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

            {items.filter((it) => it.lessonDate === activeDate).length === 0 ? (
              <div style={{ background: 'var(--xuri-bg-surface)', borderRadius: 10, padding: 28, textAlign: 'center' }}>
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
                        background: 'var(--xuri-bg-surface)',
                        border: '1px solid var(--xuri-border-color)',
                        padding: 12,
                        display: 'flex',
                        gap: 12,
                        opacity: item.status === 'CANCELLED' ? 0.65 : 1,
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
        ) : displayMode === 'MONTH' ? (
          <div
            style={{
              background: 'var(--xuri-bg-surface)',
              border: '1px solid var(--xuri-border-color)',
              borderRadius: 10,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                background: 'var(--xuri-bg-surface-soft)',
                borderBottom: '1px solid var(--xuri-border-color)',
              }}
            >
              {WEEK_HEADERS.map((h, idx) => (
                <div
                  key={h}
                  style={{
                    padding: '8px 10px',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--bp-text-soft)',
                    borderRight: idx < 6 ? '1px solid var(--xuri-border-color)' : 'none',
                  }}
                >
                  {h}
                </div>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
              {getMonthGridDays(monthBase).map((cell, idx, arr) => {
                const dayItems = items.filter((it) => it.lessonDate === cell.date);
                const isToday = cell.date === todayStr;
                return (
                  <div
                    key={cell.date}
                    style={{
                      minHeight: 105,
                      padding: 6,
                      background: isToday
                        ? 'var(--xuri-color-primary-weak)'
                        : cell.inCurrentMonth
                          ? 'var(--xuri-bg-surface)'
                          : 'var(--xuri-bg-surface-soft)',
                      borderRight: idx % 7 < 6 ? '1px solid var(--xuri-border-color)' : 'none',
                      borderBottom: idx < arr.length - 7 ? '1px solid var(--xuri-border-color)' : 'none',
                      opacity: cell.inCurrentMonth ? 1 : 0.6,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const d = new Date(`${cell.date}T00:00:00`);
                        if (!Number.isNaN(d.getTime())) {
                          setWeekStart(getMondayOfWeek(d));
                          setDisplayMode('WEEK');
                        }
                      }}
                      style={{
                        alignSelf: 'flex-start',
                        border: 'none',
                        background: isToday ? 'var(--xuri-color-primary)' : 'transparent',
                        color: isToday ? 'var(--xuri-text-on-primary)' : 'var(--xuri-text-primary)',
                        fontWeight: 600,
                        fontSize: 12,
                        borderRadius: 6,
                        padding: '1px 6px',
                        cursor: 'pointer',
                      }}
                    >
                      {cell.dayNum}
                    </button>
                    {dayItems.slice(0, 3).map((it) => {
                      const tone = getCourseTone(it.courseId || it.courseName);
                      const cancelled = it.status === 'CANCELLED';
                      return (
                        <div
                          key={it.id}
                          onClick={() => setActiveItemId(it.id)}
                          style={{
                            padding: '2px 6px',
                            borderRadius: 4,
                            cursor: 'pointer',
                            background: cancelled ? 'var(--xuri-bg-surface-soft)' : tone.bg,
                            borderLeft: cancelled ? '2px solid var(--xuri-text-muted)' : `2px solid ${tone.border}`,
                            fontSize: 11,
                            color: cancelled ? 'var(--bp-text-soft)' : tone.text,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {formatHm(it.startAt)} {it.courseName}
                        </div>
                      );
                    })}
                    {dayItems.length > 3 ? (
                      <span style={{ fontSize: 11, color: 'var(--xuri-color-primary)', paddingLeft: 4 }}>
                        +{dayItems.length - 3} 节
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : displayMode === 'CARD' ? (
          items.length === 0 ? (
            <div style={{ background: 'var(--xuri-bg-surface)', borderRadius: 10, padding: 36, textAlign: 'center' }}>
              <Empty description="本周暂无课次安排" />
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
              {items.map((item) => {
                const tone = getCourseTone(item.courseId || item.courseName);
                const cancelled = item.status === 'CANCELLED';
                return (
                  <div
                    key={item.id}
                    onClick={() => setActiveItemId(item.id)}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      cursor: 'pointer',
                      background: 'var(--xuri-bg-surface)',
                      border: '1px solid var(--xuri-border-color)',
                      borderLeft: cancelled ? '4px solid var(--xuri-text-muted)' : `4px solid ${tone.border}`,
                      opacity: cancelled ? 0.65 : 1,
                    }}
                  >
                    <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 4 }}>
                      {item.lessonDate} · {formatHm(item.startAt)}-{formatHm(item.endAt)}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 14, color: tone.text }}>{item.courseName}</div>
                    <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginTop: 4 }}>
                      {[item.className, item.teacherName, item.location].filter(Boolean).join(' · ')}
                    </div>
                    {renderBadges(item)}
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div
            style={{
              background: 'var(--xuri-bg-surface)',
              border: '1px solid var(--xuri-border-color)',
              borderRadius: 10,
              overflowX: 'auto',
            }}
          >
            {timeSlots.length === 0 ? (
              <div style={{ padding: '48px 16px', textAlign: 'center' }}>
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="本周暂无课程安排" />
              </div>
            ) : (
            <div style={{ minWidth: 880, display: 'grid', gridTemplateColumns: '92px repeat(7, minmax(0, 1fr))' }}>
              <div
                style={{
                  padding: '10px 8px',
                  fontSize: 11,
                  fontWeight: 600,
                  color: 'var(--bp-text-soft)',
                  background: 'var(--xuri-bg-surface-soft)',
                  borderBottom: '1px solid var(--xuri-border-color)',
                  borderRight: '1px solid var(--xuri-border-color)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                时段
              </div>
              {days.map((day, idx) => {
                const isToday = day.date === todayStr;
                return (
                  <div
                    key={day.date}
                    style={{
                      padding: '8px 10px',
                      background: isToday ? 'var(--xuri-color-primary-tint)' : 'var(--xuri-bg-surface-soft)',
                      borderBottom: isToday
                        ? '2px solid var(--xuri-color-primary)'
                        : '1px solid var(--xuri-border-color)',
                      borderRight: idx < 6 ? '1px solid var(--xuri-border-color)' : 'none',
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: 13, color: isToday ? 'var(--xuri-color-primary)' : undefined }}>
                      {day.label}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{day.date.slice(5)}</div>
                  </div>
                );
              })}

              {timeSlots.map((slot, rowIdx) => (
                <Fragment key={slot}>
                  <div
                    style={{
                      padding: '8px 6px',
                      fontSize: 11,
                      fontWeight: 600,
                      color: 'var(--bp-text-soft)',
                      background: 'var(--xuri-bg-surface-soft)',
                      borderRight: '1px solid var(--xuri-border-color)',
                      borderBottom: rowIdx < timeSlots.length - 1 ? '1px solid var(--xuri-border-color)' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                    }}
                  >
                    {slot}
                  </div>
                  {days.map((day, dayIdx) => {
                    const cellItems = items.filter(
                      (it) => it.lessonDate === day.date && `${formatHm(it.startAt)}-${formatHm(it.endAt)}` === slot,
                    );
                    const isToday = day.date === todayStr;
                    return (
                      <div
                        key={`${slot}|${day.date}`}
                        style={{
                          minHeight: 72,
                          padding: 4,
                          background: isToday ? 'var(--xuri-color-primary-weak)' : 'var(--xuri-bg-surface)',
                          borderRight: dayIdx < 6 ? '1px solid var(--xuri-border-color)' : 'none',
                          borderBottom: rowIdx < timeSlots.length - 1 ? '1px solid var(--xuri-border-color)' : 'none',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        {cellItems.map((item) => {
                          const tone = getCourseTone(item.courseId || item.courseName);
                          const cancelled = item.status === 'CANCELLED';
                          return (
                            <Popover
                              key={item.id}
                              content={
                                <div style={{ maxWidth: 240, fontSize: 12 }}>
                                  <div style={{ fontWeight: 600 }}>{item.courseName}</div>
                                  {item.lessonTitle ? <div>主题：{item.lessonTitle}</div> : null}
                                  <div style={{ color: 'var(--bp-text-soft)' }}>
                                    {[item.className, item.teacherName, item.location].filter(Boolean).join(' · ')}
                                  </div>
                                  {renderBadges(item)}
                                </div>
                              }
                            >
                              <div
                                onClick={() => setActiveItemId(item.id)}
                                style={{
                                  padding: '5px 7px',
                                  borderRadius: 6,
                                  cursor: 'pointer',
                                  background: cancelled ? 'var(--xuri-bg-surface-soft)' : tone.bg,
                                  borderLeft: cancelled ? '3px solid var(--xuri-text-muted)' : `3px solid ${tone.border}`,
                                  opacity: cancelled ? 0.6 : 1,
                                }}
                              >
                                <div
                                  style={{
                                    fontWeight: 600,
                                    fontSize: 12,
                                    color: cancelled ? 'var(--bp-text-soft)' : tone.text,
                                    textDecoration: cancelled ? 'line-through' : 'none',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {item.courseName}
                                </div>
                                <div
                                  style={{
                                    fontSize: 11,
                                    color: 'var(--bp-text-soft)',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {[item.location, item.teacherName].filter(Boolean).join(' · ') || item.className}
                                </div>
                              </div>
                            </Popover>
                          );
                        })}
                      </div>
                    );
                  })}
                </Fragment>
              ))}
            </div>
            )}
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
