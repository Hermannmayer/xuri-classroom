// 桌面端 7 列周课表网格组件。
import { Empty, Tag } from 'antd';
import type { ScheduleItemView } from '../../../api/schedule';
import { formatHm, formatYmd, getWeekDays } from './dateUtils';

interface Props {
  weekStart: Date;
  items: ScheduleItemView[];
  onSelectItem: (item: ScheduleItemView) => void;
  onQuickAddDate?: (dateStr: string) => void;
  canQuickAdd?: boolean;
}

export default function ScheduleWeekGrid({ weekStart, items, onSelectItem, onQuickAddDate, canQuickAdd }: Props) {
  const days = getWeekDays(weekStart);
  const todayStr = formatYmd(new Date());

  return (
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
              minHeight: 260,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingBottom: 6,
                borderBottom: '1px solid var(--bp-line, #e5e7eb)',
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{day.label}</div>
                <div style={{ fontSize: 11, color: isToday ? 'var(--bp-orange, #1677ff)' : 'var(--bp-text-soft)' }}>
                  {day.date.slice(5)}
                </div>
              </div>
              {canQuickAdd && onQuickAddDate ? (
                    <button
                  type="button"
                  onClick={() => onQuickAddDate(day.date)}
                  style={{
                    border: 'none',
                    background: 'var(--bp-surface-2)',
                    color: 'var(--bp-orange, #1677ff)',
                    borderRadius: 6,
                    padding: '2px 7px',
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  +
                </button>
              ) : null}
            </div>

            {dayItems.length === 0 ? (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={false} />
              </div>
            ) : (
              dayItems.map((item) => {
                const cancelled = item.status === 'CANCELLED';
                return (
                  <div
                    key={item.id}
                    onClick={() => onSelectItem(item)}
                    style={{
                      padding: 8,
                      borderRadius: 8,
                      cursor: 'pointer',
                      background: cancelled ? 'var(--bp-surface-2)' : 'rgba(22, 119, 255, 0.06)',
                      borderLeft: cancelled ? '3px solid #999' : '3px solid var(--bp-orange, #1677ff)',
                      opacity: cancelled ? 0.65 : 1,
                    }}
                  >
                    <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 2 }}>
                      {formatHm(item.startAt)} - {formatHm(item.endAt)}
                    </div>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 13,
                        lineHeight: 1.35,
                        textDecoration: cancelled ? 'line-through' : 'none',
                      }}
                    >
                      {item.courseName || '未命名课程'}
                    </div>
                    {item.lessonTitle ? (
                      <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 2 }}>{item.lessonTitle}</div>
                    ) : null}
                    <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 4 }}>
                      {item.className}
                      {item.teacherName ? ` · ${item.teacherName}` : ''}
                    </div>
                    {item.location ? (
                      <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{item.location}</div>
                    ) : null}
                    <div style={{ marginTop: 5, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {cancelled ? <Tag color="default">已停课</Tag> : null}
                      {item.scheduleStatus === 'DRAFT' ? <Tag color="orange">草稿</Tag> : null}
                      {(item.pendingExamCount ?? 0) > 0 ? (
                        <Tag color="gold">待发卷 {item.pendingExamCount}</Tag>
                      ) : null}
                      {(item.examCount ?? 0) - (item.pendingExamCount ?? 0) > 0 ? (
                        <Tag color="green">已发卷 {(item.examCount ?? 0) - (item.pendingExamCount ?? 0)}</Tag>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        );
      })}
    </div>
  );
}
