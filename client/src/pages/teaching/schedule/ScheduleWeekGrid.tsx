// 桌面端高信息密度二维周日历课表组件（节次纵轴 + 周一至周日横轴）。
import { Fragment, useMemo, useState } from 'react';
import { Popover, Tag } from 'antd';
import type { ScheduleItemView, SchedulePeriodView } from '../../../api/schedule';
import { formatHm, formatYmd, getCourseTone, getWeekDays } from '../../../utils/scheduleDateUtils';

interface Props {
  weekStart: Date;
  periods: SchedulePeriodView[];
  items: ScheduleItemView[];
  onSelectItem: (item: ScheduleItemView) => void;
  onQuickAddDate?: (dateStr: string, periodNo?: number) => void;
  canQuickAdd?: boolean;
  showClassMeta?: boolean;
}

interface TimeRow {
  key: string;
  label: string;
  subLabel?: string;
  periodNo?: number;
}

function resolvePeriodNo(item: ScheduleItemView, periods: SchedulePeriodView[]): number | undefined {
  if (item.periodNo && periods.some((p) => p.periodNo === item.periodNo)) {
    return item.periodNo;
  }
  const startHm = formatHm(item.startAt);
  const matched = periods.find((p) => p.startTime === startHm);
  return matched?.periodNo;
}

export default function ScheduleWeekGrid({
  weekStart,
  periods,
  items,
  onSelectItem,
  onQuickAddDate,
  canQuickAdd,
  showClassMeta = true,
}: Props) {
  const days = getWeekDays(weekStart);
  const todayStr = formatYmd(new Date());
  const [hoverCell, setHoverCell] = useState<string>();

  const rows = useMemo<TimeRow[]>(() => {
    const sorted = [...periods].sort((a, b) => (a.sortCode ?? a.periodNo) - (b.sortCode ?? b.periodNo));
    const list: TimeRow[] = sorted.map((p) => ({
      key: `p-${p.periodNo}`,
      label: p.name || `第${p.periodNo}节`,
      subLabel: `${p.startTime}-${p.endTime}`,
      periodNo: p.periodNo,
    }));
    const hasUnmatched = items.some((it) => resolvePeriodNo(it, sorted) === undefined);
    if (list.length === 0 || hasUnmatched) {
      list.push({
        key: 'other',
        label: list.length === 0 ? '全天时段' : '其他时段',
        subLabel: '自定义时间',
      });
    }
    return list;
  }, [periods, items]);

  const cellMap = useMemo(() => {
    const map = new Map<string, ScheduleItemView[]>();
    for (const item of items) {
      const pNo = resolvePeriodNo(item, periods);
      const rowKey = pNo !== undefined ? `p-${pNo}` : 'other';
      const k = `${rowKey}|${item.lessonDate}`;
      const arr = map.get(k) || [];
      arr.push(item);
      map.set(k, arr);
    }
    return map;
  }, [items, periods]);

  const renderPopoverContent = (item: ScheduleItemView) => {
    const dispatched = Math.max(0, (item.examCount ?? 0) - (item.pendingExamCount ?? 0));
    return (
      <div style={{ maxWidth: 260, fontSize: 12, lineHeight: 1.6 }}>
        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{item.courseName || '未命名课程'}</div>
        {item.lessonTitle ? <div style={{ color: 'var(--bp-text)' }}>主题：{item.lessonTitle}</div> : null}
        <div style={{ color: 'var(--bp-text-soft)' }}>
          时间：{item.lessonDate} {formatHm(item.startAt)}-{formatHm(item.endAt)}
        </div>
        {item.className ? <div style={{ color: 'var(--bp-text-soft)' }}>班级：{item.className}</div> : null}
        {item.teacherName ? <div style={{ color: 'var(--bp-text-soft)' }}>教师：{item.teacherName}</div> : null}
        {item.location ? <div style={{ color: 'var(--bp-text-soft)' }}>教室：{item.location}</div> : null}
        <div style={{ marginTop: 6, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {item.status === 'CANCELLED' ? <Tag color="default">已停课</Tag> : null}
          {item.scheduleStatus === 'DRAFT' ? <Tag color="orange">草稿</Tag> : null}
          {(item.pendingExamCount ?? 0) > 0 ? <Tag color="gold">待发卷 {item.pendingExamCount}</Tag> : null}
          {dispatched > 0 ? <Tag color="green">已发卷 {dispatched}</Tag> : null}
          {(item.config?.fileIds?.length ?? 0) > 0 ? (
            <Tag color="blue">课件 {item.config?.fileIds?.length}</Tag>
          ) : null}
          {(item.config?.repoIds?.length ?? 0) > 0 ? (
            <Tag color="purple">题库 {item.config?.repoIds?.length}</Tag>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <div
      style={{
        background: 'var(--xuri-bg-surface)',
        border: '1px solid var(--xuri-border-color)',
        borderRadius: 10,
        overflowX: 'auto',
      }}
    >
      <div
        style={{
          minWidth: 920,
          display: 'grid',
          gridTemplateColumns: '92px repeat(7, minmax(0, 1fr))',
        }}
      >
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
          节次 / 时段
        </div>
        {days.map((day, idx) => {
          const isToday = day.date === todayStr;
          const dayCount = items.filter((it) => it.lessonDate === day.date && it.status !== 'CANCELLED').length;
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
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: 13,
                    color: isToday ? 'var(--xuri-color-primary)' : 'var(--bp-text)',
                  }}
                >
                  {day.label}
                  {isToday ? (
                    <span
                      style={{
                        marginLeft: 4,
                        fontSize: 10,
                        padding: '1px 5px',
                        borderRadius: 4,
                        background: 'var(--xuri-color-primary)',
                        color: 'var(--xuri-text-on-primary)',
                      }}
                    >
                      今
                    </span>
                  ) : null}
                </div>
                <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{day.date.slice(5)}</div>
              </div>
              {dayCount > 0 ? (
                <span
                  style={{
                    fontSize: 11,
                    color: 'var(--bp-text-soft)',
                    background: 'var(--xuri-bg-surface)',
                    border: '1px solid var(--xuri-border-color)',
                    borderRadius: 10,
                    padding: '0 6px',
                  }}
                >
                  {dayCount}节
                </span>
              ) : null}
            </div>
          );
        })}

        {rows.map((row, rowIdx) => (
          <Fragment key={row.key}>
            <div
              style={{
                padding: '8px 6px',
                borderRight: '1px solid var(--xuri-border-color)',
                borderBottom: rowIdx < rows.length - 1 ? '1px solid var(--xuri-border-color)' : 'none',
                background: 'var(--xuri-bg-surface-soft)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                textAlign: 'center',
              }}
            >
              <div style={{ fontWeight: 600, fontSize: 12, color: 'var(--bp-text)' }}>{row.label}</div>
              {row.subLabel ? (
                <div style={{ fontSize: 10, color: 'var(--bp-text-soft)', marginTop: 2 }}>{row.subLabel}</div>
              ) : null}
            </div>

            {days.map((day, dayIdx) => {
              const cellKey = `${row.key}|${day.date}`;
              const cellItems = cellMap.get(cellKey) || [];
              const isToday = day.date === todayStr;
              const isHovered = hoverCell === cellKey;
              return (
                <div
                  key={cellKey}
                  onMouseEnter={() => setHoverCell(cellKey)}
                  onMouseLeave={() => setHoverCell(undefined)}
                  style={{
                    minHeight: 74,
                    padding: 4,
                    position: 'relative',
                    background: isToday ? 'var(--xuri-color-primary-weak)' : 'var(--xuri-bg-surface)',
                    borderRight: dayIdx < 6 ? '1px solid var(--xuri-border-color)' : 'none',
                    borderBottom: rowIdx < rows.length - 1 ? '1px solid var(--xuri-border-color)' : 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  {cellItems.map((item) => {
                    const cancelled = item.status === 'CANCELLED';
                    const isDraft = item.scheduleStatus === 'DRAFT';
                    const tone = getCourseTone(item.courseId || item.courseName);
                    const hasExam = (item.examCount ?? 0) > 0;
                    const hasFiles = (item.config?.fileIds?.length ?? 0) > 0;
                    const hasRepos = (item.config?.repoIds?.length ?? 0) > 0;
                    return (
                      <Popover key={item.id} content={renderPopoverContent(item)} placement="rightTop" mouseEnterDelay={0.25}>
                        <div
                          onClick={() => onSelectItem(item)}
                          style={{
                            padding: '5px 7px',
                            borderRadius: 6,
                            cursor: 'pointer',
                            background: cancelled ? 'var(--xuri-bg-surface-soft)' : tone.bg,
                            border: isDraft ? `1px dashed ${tone.border}` : '1px solid transparent',
                            borderLeft: cancelled ? '3px solid var(--xuri-text-muted)' : `3px solid ${tone.border}`,
                            opacity: cancelled ? 0.6 : 1,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                            <span
                              style={{
                                fontWeight: 600,
                                fontSize: 12,
                                lineHeight: 1.3,
                                color: cancelled ? 'var(--bp-text-soft)' : tone.text,
                                textDecoration: cancelled ? 'line-through' : 'none',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {item.courseName || '未命名课程'}
                            </span>
                            <span style={{ display: 'inline-flex', gap: 2, flexShrink: 0 }}>
                              {hasExam ? (
                                <span
                                  style={{
                                    fontSize: 10,
                                    lineHeight: '14px',
                                    padding: '0 3px',
                                    borderRadius: 3,
                                    background: (item.pendingExamCount ?? 0) > 0 ? '#fef3c7' : '#dcfce7',
                                    color: (item.pendingExamCount ?? 0) > 0 ? '#b45309' : '#15803d',
                                  }}
                                >
                                  考
                                </span>
                              ) : null}
                              {hasFiles ? (
                                <span
                                  style={{
                                    fontSize: 10,
                                    lineHeight: '14px',
                                    padding: '0 3px',
                                    borderRadius: 3,
                                    background: '#dbeafe',
                                    color: '#1d4ed8',
                                  }}
                                >
                                  件
                                </span>
                              ) : null}
                              {hasRepos ? (
                                <span
                                  style={{
                                    fontSize: 10,
                                    lineHeight: '14px',
                                    padding: '0 3px',
                                    borderRadius: 3,
                                    background: '#f3e8ff',
                                    color: '#7e22ce',
                                  }}
                                >
                                  练
                                </span>
                              ) : null}
                            </span>
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              color: 'var(--bp-text-soft)',
                              marginTop: 2,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {row.periodNo === undefined ? `${formatHm(item.startAt)}-${formatHm(item.endAt)} ` : ''}
                            {item.location || item.lessonTitle || '待定地点'}
                          </div>
                          {showClassMeta && (item.className || item.teacherName) ? (
                            <div
                              style={{
                                fontSize: 10,
                                color: 'var(--bp-text-soft)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {[item.className, item.teacherName].filter(Boolean).join(' · ')}
                            </div>
                          ) : null}
                        </div>
                      </Popover>
                    );
                  })}

                  {canQuickAdd && onQuickAddDate && isHovered ? (
                    <button
                      type="button"
                      onClick={() => onQuickAddDate(day.date, row.periodNo)}
                      style={{
                        alignSelf: 'flex-end',
                        marginTop: 'auto',
                        border: '1px dashed var(--xuri-border-color)',
                        background: 'var(--xuri-bg-surface-soft)',
                        color: 'var(--xuri-color-primary)',
                        borderRadius: 4,
                        padding: '0 6px',
                        fontSize: 11,
                        lineHeight: '18px',
                        cursor: 'pointer',
                      }}
                    >
                      + 排课
                    </button>
                  ) : null}
                </div>
              );
            })}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
