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

export function addMonths(base: Date, delta: number): Date {
  return new Date(base.getFullYear(), base.getMonth() + delta, 1);
}

export function getMonthTitle(base: Date): string {
  return `${base.getFullYear()}年${base.getMonth() + 1}月`;
}

export interface MonthGridDay {
  date: string;
  dayNum: number;
  inCurrentMonth: boolean;
  label: string;
}

export function getMonthGridDays(base: Date): MonthGridDay[] {
  const firstOfMonth = new Date(base.getFullYear(), base.getMonth(), 1);
  const start = getMondayOfWeek(firstOfMonth);
  const lastOfMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  const lastSunday = addDays(getMondayOfWeek(lastOfMonth), 6);
  const totalDays = Math.round((lastSunday.getTime() - start.getTime()) / 86400000) + 1;
  return Array.from({ length: totalDays }, (_, i) => {
    const d = addDays(start, i);
    const dow = d.getDay() === 0 ? 6 : d.getDay() - 1;
    return {
      date: formatYmd(d),
      dayNum: d.getDate(),
      inCurrentMonth: d.getMonth() === base.getMonth(),
      label: WEEKDAY_NAMES[dow],
    };
  });
}

export interface CourseTone {
  bg: string;
  border: string;
  text: string;
  dot: string;
}

const COURSE_TONES: CourseTone[] = [
  { bg: 'rgba(22, 119, 255, 0.08)', border: '#1677ff', text: '#0958d9', dot: '#1677ff' },
  { bg: 'rgba(234, 88, 12, 0.09)', border: '#ea580c', text: '#c2410c', dot: '#ea580c' },
  { bg: 'rgba(13, 148, 136, 0.09)', border: '#0d9488', text: '#0f766e', dot: '#0d9488' },
  { bg: 'rgba(124, 58, 237, 0.08)', border: '#7c3aed', text: '#6d28d9', dot: '#7c3aed' },
  { bg: 'rgba(202, 138, 4, 0.10)', border: '#ca8a04', text: '#a16207', dot: '#ca8a04' },
  { bg: 'rgba(219, 39, 119, 0.08)', border: '#db2777', text: '#be185d', dot: '#db2777' },
];

export function getCourseTone(key?: string): CourseTone {
  if (!key) return COURSE_TONES[0];
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return COURSE_TONES[hash % COURSE_TONES.length];
}
