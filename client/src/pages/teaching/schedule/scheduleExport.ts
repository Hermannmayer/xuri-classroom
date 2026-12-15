// 课表前端导出（Canvas PNG 周课表图）与班级公告通知联动工具。
import { post } from '../../../api';
import type { ScheduleItemView, SchedulePeriodView } from '../../../api/schedule';
import { formatHm, formatYmd, getCourseTone, getWeekDays, getWeekTitle } from '../../../utils/scheduleDateUtils';

export interface ClassNoticePayload {
  classId: string;
  title: string;
  content: string;
}

/** 复用现有 /api/notice/create 与 /api/notice/publish 接口，向指定班级学员发布公告。 */
export async function publishClassScheduleNotice(payload: ClassNoticePayload): Promise<boolean> {
  const created = await post<{ id?: string } | string | null>('/api/notice/create', {
    title: payload.title.trim(),
    content: payload.content.trim(),
    type: 'notice',
    audience: 'student',
    scopeType: 'class',
    scopeId: payload.classId,
    pinned: false,
    requireAck: false,
    expireAt: null,
  });
  const id = typeof created === 'string' ? created : created?.id;
  if (!id) return false;
  await post('/api/notice/publish', { id });
  return true;
}

interface ExportRow {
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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (!text) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let end = text.length;
  while (end > 1 && ctx.measureText(`${text.slice(0, end)}…`).width > maxWidth) {
    end -= 1;
  }
  return `${text.slice(0, end)}…`;
}

export interface ExportWeekPngOptions {
  title: string;
  weekStart: Date;
  periods: SchedulePeriodView[];
  items: ScheduleItemView[];
  showClassMeta?: boolean;
}

/** 纯前端 HTML5 Canvas 绘制高清周课表图片并触发 PNG 下载（零第三方依赖）。 */
export function exportScheduleWeekPng({
  title,
  weekStart,
  periods,
  items,
  showClassMeta = true,
}: ExportWeekPngOptions): void {
  const days = getWeekDays(weekStart);
  const sortedPeriods = [...periods].sort((a, b) => (a.sortCode ?? a.periodNo) - (b.sortCode ?? b.periodNo));
  const rows: ExportRow[] = sortedPeriods.map((p) => ({
    key: `p-${p.periodNo}`,
    label: p.name || `第${p.periodNo}节`,
    subLabel: `${p.startTime}-${p.endTime}`,
    periodNo: p.periodNo,
  }));
  const hasUnmatched = items.some((it) => resolvePeriodNo(it, sortedPeriods) === undefined);
  if (rows.length === 0 || hasUnmatched) {
    rows.push({
      key: 'other',
      label: rows.length === 0 ? '全天时段' : '其他时段',
      subLabel: '自定义时间',
    });
  }

  const cellMap = new Map<string, ScheduleItemView[]>();
  for (const item of items) {
    const pNo = resolvePeriodNo(item, sortedPeriods);
    const rowKey = pNo !== undefined ? `p-${pNo}` : 'other';
    const key = `${rowKey}|${item.lessonDate}`;
    const arr = cellMap.get(key) || [];
    arr.push(item);
    cellMap.set(key, arr);
  }

  const padding = 28;
  const headerH = 68;
  const tableHeaderH = 50;
  const timeColW = 112;
  const dayColW = 166;
  const tableW = timeColW + dayColW * 7;
  const totalW = tableW + padding * 2;
  const cardH = 62;
  const cardGap = 6;
  const cellPad = 8;

  const rowHeights = rows.map((row) => {
    let maxCards = 1;
    for (const day of days) {
      const count = (cellMap.get(`${row.key}|${day.date}`) || []).length;
      if (count > maxCards) maxCards = count;
    }
    return Math.max(88, cellPad * 2 + maxCards * cardH + (maxCards - 1) * cardGap);
  });

  const tableH = tableHeaderH + rowHeights.reduce((sum, h) => sum + h, 0);
  const footerH = 28;
  const totalH = padding * 2 + headerH + tableH + footerH;

  const dpr = Math.min(window.devicePixelRatio || 2, 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(totalW * dpr);
  canvas.height = Math.round(totalH * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('当前浏览器不支持 Canvas 导出');
  }
  ctx.scale(dpr, dpr);

  const fontSans = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';

  // 背景
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, totalW, totalH);

  // 顶部标题区
  const activeCount = items.filter((it) => it.status !== 'CANCELLED').length;
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 22px ${fontSans}`;
  ctx.fillText(fitText(ctx, title, tableW - 220), padding, padding + 26);

  ctx.fillStyle = '#64748b';
  ctx.font = `400 13px ${fontSans}`;
  ctx.fillText(`${getWeekTitle(weekStart)}  ·  本周有效排课 ${activeCount} 节`, padding, padding + 50);

  const exportDateStr = `导出于 ${formatYmd(new Date())}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#94a3b8';
  ctx.font = `400 12px ${fontSans}`;
  ctx.fillText(exportDateStr, padding + tableW, padding + 50);
  ctx.textAlign = 'left';

  // 表格外框
  const tableTop = padding + headerH;
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, padding, tableTop, tableW, tableH, 10);
  ctx.stroke();

  // 表头底色
  ctx.save();
  drawRoundedRect(ctx, padding, tableTop, tableW, tableH, 10);
  ctx.clip();
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(padding, tableTop, tableW, tableHeaderH);

  // 表头：左列
  ctx.fillStyle = '#475569';
  ctx.font = `600 12px ${fontSans}`;
  ctx.textAlign = 'center';
  ctx.fillText('节次 / 时段', padding + timeColW / 2, tableTop + 30);

  // 表头：周一至周日
  const todayStr = formatYmd(new Date());
  days.forEach((day, idx) => {
    const x = padding + timeColW + idx * dayColW;
    const isToday = day.date === todayStr;
    if (isToday) {
      ctx.fillStyle = '#eff6ff';
      ctx.fillRect(x, tableTop, dayColW, tableHeaderH);
    }
    ctx.strokeStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(x, tableTop);
    ctx.lineTo(x, tableTop + tableH);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = isToday ? '#1d4ed8' : '#0f172a';
    ctx.font = `600 14px ${fontSans}`;
    ctx.fillText(isToday ? `${day.label} (今)` : day.label, x + 10, tableTop + 23);

    ctx.fillStyle = '#64748b';
    ctx.font = `400 11px ${fontSans}`;
    ctx.fillText(day.date.slice(5), x + 10, tableTop + 40);
  });

  // 表头底线
  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(padding, tableTop + tableHeaderH);
  ctx.lineTo(padding + tableW, tableTop + tableHeaderH);
  ctx.stroke();

  // 行内容
  let currentY = tableTop + tableHeaderH;
  rows.forEach((row, rowIdx) => {
    const rowH = rowHeights[rowIdx];

    // 左侧节次列
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(padding, currentY, timeColW, rowH);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#1e293b';
    ctx.font = `600 12px ${fontSans}`;
    ctx.fillText(fitText(ctx, row.label, timeColW - 12), padding + timeColW / 2, currentY + rowH / 2 - 2);
    if (row.subLabel) {
      ctx.fillStyle = '#64748b';
      ctx.font = `400 10px ${fontSans}`;
      ctx.fillText(row.subLabel, padding + timeColW / 2, currentY + rowH / 2 + 14);
    }

    // 7 天单元格
    days.forEach((day, dayIdx) => {
      const cellX = padding + timeColW + dayIdx * dayColW;
      const cellItems = cellMap.get(`${row.key}|${day.date}`) || [];
      let cardY = currentY + cellPad;

      for (const item of cellItems) {
        const cancelled = item.status === 'CANCELLED';
        const tone = getCourseTone(item.courseId || item.courseName);
        const cx = cellX + cellPad;
        const cw = dayColW - cellPad * 2;

        // 卡片背景
        drawRoundedRect(ctx, cx, cardY, cw, cardH, 6);
        ctx.fillStyle = cancelled ? '#f1f5f9' : tone.bg;
        ctx.fill();

        // 左侧色条
        ctx.fillStyle = cancelled ? '#94a3b8' : tone.border;
        ctx.fillRect(cx, cardY + 2, 3, cardH - 4);

        // 课程名
        ctx.textAlign = 'left';
        ctx.fillStyle = cancelled ? '#64748b' : tone.text;
        ctx.font = `600 12px ${fontSans}`;
        const badges: string[] = [];
        if (cancelled) badges.push('停');
        if ((item.examCount ?? 0) > 0) badges.push('考');
        if ((item.config?.fileIds?.length ?? 0) > 0) badges.push('件');
        if ((item.config?.repoIds?.length ?? 0) > 0) badges.push('练');
        const badgeReserve = badges.length > 0 ? badges.length * 16 + 4 : 0;
        const courseText = fitText(ctx, item.courseName || '未命名课程', cw - 14 - badgeReserve);
        ctx.fillText(courseText, cx + 8, cardY + 18);

        // 右上角小标
        if (badges.length > 0) {
          let bx = cx + cw - 6;
          ctx.font = `600 10px ${fontSans}`;
          for (let i = badges.length - 1; i >= 0; i -= 1) {
            const b = badges[i];
            bx -= 14;
            ctx.fillStyle =
              b === '停' ? '#e2e8f0' : b === '考' ? '#fef3c7' : b === '件' ? '#dbeafe' : '#f3e8ff';
            drawRoundedRect(ctx, bx, cardY + 7, 14, 14, 3);
            ctx.fill();
            ctx.fillStyle =
              b === '停' ? '#475569' : b === '考' ? '#b45309' : b === '件' ? '#1d4ed8' : '#7e22ce';
            ctx.textAlign = 'center';
            ctx.fillText(b, bx + 7, cardY + 17.5);
            bx -= 2;
          }
          ctx.textAlign = 'left';
        }

        // 时间 / 地点
        const line2 =
          row.periodNo === undefined
            ? `${formatHm(item.startAt)}-${formatHm(item.endAt)} ${item.location || item.lessonTitle || ''}`.trim()
            : item.location || item.lessonTitle || `${formatHm(item.startAt)}-${formatHm(item.endAt)}`;
        ctx.fillStyle = '#475569';
        ctx.font = `400 11px ${fontSans}`;
        ctx.fillText(fitText(ctx, line2 || '待定地点', cw - 14), cx + 8, cardY + 36);

        // 老师 / 班级
        const metaParts = showClassMeta
          ? [item.className, item.teacherName].filter(Boolean)
          : [item.teacherName, item.lessonTitle && item.location ? item.lessonTitle : undefined].filter(Boolean);
        if (metaParts.length > 0) {
          ctx.fillStyle = '#64748b';
          ctx.font = `400 10px ${fontSans}`;
          ctx.fillText(fitText(ctx, metaParts.join(' · '), cw - 14), cx + 8, cardY + 52);
        }

        cardY += cardH + cardGap;
      }
    });

    // 行分隔线
    currentY += rowH;
    if (rowIdx < rows.length - 1) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(padding, currentY);
      ctx.lineTo(padding + tableW, currentY);
      ctx.stroke();
    }
  });

  ctx.restore();

  // 页脚图例
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = `400 11px ${fontSans}`;
  ctx.fillText('图例：考 = 关联试卷  ·  件 = 关联课件  ·  练 = 配套题库  ·  停 = 已停课', padding, tableTop + tableH + 20);

  const safeName = title.replace(/[\\/:*?"<>|]/g, '_').trim() || '课程表';
  const link = document.createElement('a');
  link.download = `${safeName}_${formatYmd(weekStart)}.png`;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
