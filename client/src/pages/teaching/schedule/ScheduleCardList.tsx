// 紧凑按天分组横向日程卡片视图组件。
import { Empty, Tag } from 'antd';
import type { ScheduleItemView } from '../../../api/schedule';
import { formatHm, formatYmd, getCourseTone } from '../../../utils/scheduleDateUtils';

interface Props {
  items: ScheduleItemView[];
  onSelectItem: (item: ScheduleItemView) => void;
}

const WEEKDAY_MAP = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export default function ScheduleCardList({ items, onSelectItem }: Props) {
  if (items.length === 0) {
    return (
      <div style={{ background: 'var(--xuri-bg-surface)', borderRadius: 10, padding: 40, textAlign: 'center' }}>
        <Empty description="当前时间范围内暂无课次安排" />
      </div>
    );
  }

  const todayStr = formatYmd(new Date());
  const groups = new Map<string, ScheduleItemView[]>();
  for (const item of items) {
    const arr = groups.get(item.lessonDate) || [];
    arr.push(item);
    groups.set(item.lessonDate, arr);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {Array.from(groups.entries()).map(([dateStr, dayItems]) => {
        const d = new Date(`${dateStr}T00:00:00`);
        const weekday = Number.isNaN(d.getTime()) ? '' : WEEKDAY_MAP[d.getDay()];
        const isToday = dateStr === todayStr;
        return (
          <div
            key={dateStr}
            style={{
              background: 'var(--xuri-bg-surface)',
              border: isToday ? '1px solid var(--xuri-color-primary)' : '1px solid var(--xuri-border-color)',
              borderRadius: 10,
              padding: '10px 14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span style={{ fontWeight: 600, fontSize: 13 }}>
                {dateStr} {weekday}
              </span>
              {isToday ? <Tag color="orange">今天</Tag> : null}
              <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>共 {dayItems.length} 节</span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                gap: 8,
              }}
            >
              {dayItems.map((item) => {
                const cancelled = item.status === 'CANCELLED';
                const tone = getCourseTone(item.courseId || item.courseName);
                const dispatched = Math.max(0, (item.examCount ?? 0) - (item.pendingExamCount ?? 0));
                return (
                  <div
                    key={item.id}
                    onClick={() => onSelectItem(item)}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      background: cancelled ? 'var(--xuri-bg-surface-soft)' : tone.bg,
                      borderLeft: cancelled ? '3px solid var(--xuri-text-muted)' : `3px solid ${tone.border}`,
                      opacity: cancelled ? 0.65 : 1,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span
                        style={{
                          fontWeight: 600,
                          fontSize: 13,
                          color: cancelled ? 'var(--bp-text-soft)' : tone.text,
                          textDecoration: cancelled ? 'line-through' : 'none',
                        }}
                      >
                        {item.courseName || '未命名课程'}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--bp-text-soft)', flexShrink: 0 }}>
                        {formatHm(item.startAt)}-{formatHm(item.endAt)}
                      </span>
                    </div>
                    {item.lessonTitle ? (
                      <div style={{ fontSize: 12, color: 'var(--bp-text)' }}>{item.lessonTitle}</div>
                    ) : null}
                    <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
                      {[item.className, item.teacherName, item.location].filter(Boolean).join(' · ')}
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 2 }}>
                      {cancelled ? <Tag color="default">已停课</Tag> : null}
                      {item.scheduleStatus === 'DRAFT' ? <Tag color="orange">草稿</Tag> : null}
                      {(item.pendingExamCount ?? 0) > 0 ? <Tag color="gold">待发卷 {item.pendingExamCount}</Tag> : null}
                      {dispatched > 0 ? <Tag color="green">已发卷 {dispatched}</Tag> : null}
                      {(item.config?.fileIds?.length ?? 0) > 0 ? (
                        <Tag color="blue">课件 {item.config?.fileIds?.length}</Tag>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
