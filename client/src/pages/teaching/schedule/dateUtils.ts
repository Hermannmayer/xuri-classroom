// 课表周区间与时间格式化共用工具。

const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export function formatYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${formatYmd(date)} ${hh}:${mm}:${ss}`;
}

export function formatHm(value?: string): string {
  if (!value) return '--:--';
  const d = new Date(value.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return value.slice(11, 16) || '--:--';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function getMondayOfWeek(base: Date): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function addDays(base: Date, days: number): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

export function getWeekDays(weekStart: Date): { date: string; dayNum: number; label: string; dayOfWeek: number }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(weekStart, i);
    return {
      date: formatYmd(d),
      dayNum: d.getDate(),
      label: WEEKDAY_NAMES[i],
      dayOfWeek: i + 1,
    };
  });
}

export function getWeekTitle(weekStart: Date): string {
  const end = addDays(weekStart, 6);
  const sMonth = weekStart.getMonth() + 1;
  const eMonth = end.getMonth() + 1;
  if (sMonth === eMonth) {
    return `${weekStart.getFullYear()}年${sMonth}月 ${weekStart.getDate()}-${end.getDate()}日`;
  }
  return `${weekStart.getFullYear()}年${sMonth}/${weekStart.getDate()} - ${eMonth}/${end.getDate()}`;
}
