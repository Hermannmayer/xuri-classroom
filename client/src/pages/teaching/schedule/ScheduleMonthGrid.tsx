// 桌面端月日历视图组件（7 列自然月网格，高密度单行课条与溢出浮层）。
import { Popover, Tag } from 'antd';
import type { ScheduleItemView } from '../../../api/schedule';
import { formatHm, formatYmd, getCourseTone, getMonthGridDays } from '../../../utils/scheduleDateUtils';

interface Props {
  monthBase: Date;
  items: ScheduleItemView[];
  onSelectItem: (item: ScheduleItemView) => void;
  onDrillDownDate?: (dateStr: string) => void;
  onQuickAddDate?: (dateStr: string) => void;
  canQuickAdd?: boolean;
}

const WEEK_HEADERS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export default function ScheduleMonthGrid({
  monthBase,
  items,
  onSelectItem,
  onDrillDownDate,
  onQuickAddDate,
  canQuickAdd,
}: Props) {
  const cells = getMonthGridDays(monthBase);
  const todayStr = formatYmd(new Date());

  return (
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
        {cells.map((cell, idx) => {
          const dayItems = items.filter((it) => it.lessonDate === cell.date);
          const isToday = cell.date === todayStr;
          const visibleItems = dayItems.slice(0, 3);
          const overflowCount = dayItems.length - visibleItems.length;
          return (
            <div
              key={cell.date}
              style={{
                minHeight: 112,
                padding: 6,
                background: isToday
                  ? 'var(--xuri-color-primary-weak)'
                  : cell.inCurrentMonth
                    ? 'var(--xuri-bg-surface)'
                    : 'var(--xuri-bg-surface-soft)',
                borderRight: idx % 7 < 6 ? '1px solid var(--xuri-border-color)' : 'none',
                borderBottom: idx < cells.length - 7 ? '1px solid var(--xuri-border-color)' : 'none',
                opacity: cell.inCurrentMonth ? 1 : 0.6,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => onDrillDownDate?.(cell.date)}
                  style={{
                    border: 'none',
                    background: isToday ? 'var(--xuri-color-primary)' : 'transparent',
                    color: isToday ? 'var(--xuri-text-on-primary)' : 'var(--xuri-text-primary)',
                    fontWeight: isToday ? 700 : 600,
                    fontSize: 12,
                    borderRadius: 6,
                    padding: '1px 6px',
                    cursor: onDrillDownDate ? 'pointer' : 'default',
                  }}
                >
                  {cell.dayNum}
                </button>
                {canQuickAdd && onQuickAddDate ? (
                  <button
                    type="button"
                    onClick={() => onQuickAddDate(cell.date)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--xuri-color-primary)',
                      fontSize: 13,
                      lineHeight: 1,
                      cursor: 'pointer',
                      padding: '0 4px',
                    }}
                  >
                    +
                  </button>
                ) : null}
              </div>

              {visibleItems.map((item) => {
                const cancelled = item.status === 'CANCELLED';
                const tone = getCourseTone(item.courseId || item.courseName);
                return (
                  <div
                    key={item.id}
                    onClick={() => onSelectItem(item)}
                    title={`${formatHm(item.startAt)} ${item.courseName || ''} ${item.className || ''}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '2px 6px',
                      borderRadius: 4,
                      cursor: 'pointer',
                      background: cancelled ? 'var(--xuri-bg-surface-soft)' : tone.bg,
                      borderLeft: cancelled ? '2px solid var(--xuri-text-muted)' : `2px solid ${tone.border}`,
                      fontSize: 11,
                      lineHeight: '17px',
                      opacity: cancelled ? 0.6 : 1,
                    }}
                  >
                    <span style={{ color: 'var(--bp-text-soft)', flexShrink: 0 }}>{formatHm(item.startAt)}</span>
                    <span
                      style={{
                        color: cancelled ? 'var(--bp-text-soft)' : tone.text,
                        fontWeight: 500,
                        textDecoration: cancelled ? 'line-through' : 'none',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.courseName}
                    </span>
                  </div>
                );
              })}

              {overflowCount > 0 ? (
                <Popover
                  trigger="click"
                  content={
                    <div style={{ width: 240, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ fontWeight: 600, fontSize: 12 }}>
                        {cell.date} 全部课次（{dayItems.length}）
                      </div>
                      {dayItems.map((item) => {
                        const tone = getCourseTone(item.courseId || item.courseName);
                        return (
                          <div
                            key={item.id}
                            onClick={() => onSelectItem(item)}
                            style={{
                              padding: '5px 8px',
                              borderRadius: 6,
                              cursor: 'pointer',
                              background: tone.bg,
                              borderLeft: `3px solid ${tone.border}`,
                              fontSize: 12,
                            }}
                          >
                            <div style={{ fontWeight: 600 }}>{item.courseName}</div>
                            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
                              {formatHm(item.startAt)}-{formatHm(item.endAt)}
                              {item.className ? ` · ${item.className}` : ''}
                            </div>
                            {item.status === 'CANCELLED' ? <Tag color="default">已停课</Tag> : null}
                          </div>
                        );
                      })}
                    </div>
                  }
                >
                  <button
                    type="button"
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--xuri-color-primary)',
                      fontSize: 11,
                      textAlign: 'left',
                      padding: '0 4px',
                      cursor: 'pointer',
                    }}
                  >
                    +{overflowCount} 节
                  </button>
                </Popover>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
