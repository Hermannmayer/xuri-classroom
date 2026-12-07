// 列表页的网格视图：卡片网格、与列表完全一致的多选状态、列表/网格切换与视图记忆
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { Checkbox, Segmented, Tooltip } from 'antd';
import { AppstoreOutlined, UnorderedListOutlined } from '@ant-design/icons';

export type ViewMode = 'table' | 'grid';

const STORAGE_PREFIX = 'sk-view-mode:';

/** 视图偏好按页面 key 记在本地，刷新后保持用户上次的选择 */
export function useViewMode(key: string, fallback: ViewMode = 'table'): [ViewMode, (mode: ViewMode) => void] {
  const [mode, setMode] = useState<ViewMode>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_PREFIX + key);
      return saved === 'grid' || saved === 'table' ? saved : fallback;
    } catch {
      return fallback;
    }
  });

  const change = useCallback(
    (next: ViewMode) => {
      setMode(next);
      try {
        window.localStorage.setItem(STORAGE_PREFIX + key, next);
      } catch {
        // 本地存储不可用时只影响记忆，不影响本次切换
      }
    },
    [key],
  );

  return [mode, change];
}

export function ViewToggle({ value, onChange }: { value: ViewMode; onChange: (mode: ViewMode) => void }) {
  return (
    <Segmented<ViewMode>
      size="small"
      value={value}
      onChange={onChange}
      options={[
        { value: 'table', icon: <UnorderedListOutlined />, label: '列表' },
        { value: 'grid', icon: <AppstoreOutlined />, label: '网格' },
      ]}
    />
  );
}

/** 自适应列数的卡片网格：容器多宽就放几列，最小 260px，窄屏自然退成一列；传 containerRef 才能用框选 */
export function ListGrid({
  children,
  minWidth = 260,
  gap = 12,
  containerRef,
}: {
  children: ReactNode;
  minWidth?: number;
  gap?: number;
  containerRef?: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={containerRef}
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${minWidth}px), 1fr))`,
        gap,
        position: 'relative',
      }}
    >
      {children}
    </div>
  );
}

export interface MarqueeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 网格框选：在容器里按住拖动出选框，命中带 data-marquee-id 的卡片；Ctrl/Cmd/Shift 追加，拖动结束后抑制那次点击 */
export function useMarqueeSelection({
  containerRef,
  onSelect,
  enabled = true,
}: {
  containerRef: RefObject<HTMLElement | null>;
  onSelect: (ids: string[], additive: boolean) => void;
  enabled?: boolean;
}): { rect: MarqueeRect | null } {
  const [rect, setRect] = useState<MarqueeRect | null>(null);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  useEffect(() => {
    if (!enabled) return;

    let startX = 0;
    let startY = 0;
    let additive = false;
    let dragging = false;
    let dragged = false;
    let lastKey = '';

    const isControl = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      if (!element || typeof element.closest !== 'function') return false;
      return Boolean(
        element.closest(
          'button, a, input, textarea, select, .ant-checkbox-wrapper, .ant-popconfirm, .ant-dropdown, .ant-modal-root, .ant-tooltip',
        ),
      );
    };

    const hits = (container: HTMLElement, box: DOMRect) => {
      const ids: string[] = [];
      container.querySelectorAll<HTMLElement>('[data-marquee-id]').forEach((node) => {
        const card = node.getBoundingClientRect();
        const overlapX = Math.min(card.right, box.right) - Math.max(card.left, box.left);
        const overlapY = Math.min(card.bottom, box.bottom) - Math.max(card.top, box.top);
        if (overlapX > 0 && overlapY > 0) {
          const id = node.dataset.marqueeId;
          if (id) ids.push(id);
        }
      });
      return ids;
    };

    const onMove = (event: PointerEvent) => {
      if (!dragging) return;
      const container = containerRef.current;
      if (!container) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (!dragged && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      dragged = true;
      document.body.style.userSelect = 'none';

      const anchor = container.getBoundingClientRect();
      const box = new DOMRect(Math.min(startX, event.clientX), Math.min(startY, event.clientY), Math.abs(dx), Math.abs(dy));
      setRect({ left: box.left - anchor.left, top: box.top - anchor.top, width: box.width, height: box.height });

      const ids = hits(container, box);
      const key = ids.join('|');
      if (key !== lastKey) {
        lastKey = key;
        selectRef.current(ids, additive);
      }
    };

    let clickGuard = 0;

    const releaseClickGuard = () => {
      window.clearTimeout(clickGuard);
      document.removeEventListener('click', blockClick, true);
    };

    const blockClick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      releaseClickGuard();
    };

    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      dragging = false;
      setRect(null);
      document.body.style.userSelect = '';
      if (dragged) {
        document.addEventListener('click', blockClick, true);
        clickGuard = window.setTimeout(releaseClickGuard, 400);
      }
      dragged = false;
      lastKey = '';
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || isControl(event.target)) return;
      const container = containerRef.current;
      const target = event.target as Node | null;
      if (!container || !target || !(target === container || container.contains(target))) return;
      startX = event.clientX;
      startY = event.clientY;
      additive = event.ctrlKey || event.metaKey || event.shiftKey;
      dragging = true;
      dragged = false;
      lastKey = '';
      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp, { once: true });
    };

    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      releaseClickGuard();
      document.body.style.userSelect = '';
    };
  }, [containerRef, enabled]);

  return { rect };
}

/** 框选选框：挂在 ListGrid 内部（容器已 position: relative） */
export function MarqueeOverlay({ rect }: { rect: MarqueeRect | null }) {
  if (!rect) return null;
  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        border: '1px dashed var(--bp-blue)',
        background: 'var(--bp-blue-weak)',
        pointerEvents: 'none',
        zIndex: 5,
      }}
    />
  );
}

/** 网格里的单张卡片：左上角复选、选中高亮、整卡可点；marqueeId 用于框选命中 */
export function GridCell({
  children,
  selected = false,
  selectable = false,
  onSelectChange,
  onClick,
  title,
  style,
  marqueeId,
  compact = false,
}: {
  children: ReactNode;
  selected?: boolean;
  selectable?: boolean;
  onSelectChange?: (next: boolean) => void;
  onClick?: () => void;
  title?: string;
  style?: CSSProperties;
  marqueeId?: string;
  /** 紧凑卡片：内边距与行距各减 2px，文件页这类要高密度的页面用 */
  compact?: boolean;
}) {
  const highlight = selected
    ? { borderColor: 'var(--bp-blue-strong)', background: 'var(--bp-selected-bg)' }
    : undefined;

  return (
    <div
      className="bp-card bp-corners"
      data-marquee-id={marqueeId}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 6 : 8,
        padding: compact ? 10 : 12,
        minWidth: 0,
        cursor: onClick ? 'pointer' : 'default',
        ...highlight,
        ...style,
      }}
    >
      {selectable && (
        // 点击区域比复选框本身大一圈：此前只有精确点中 16px 方框才会勾上，很难点
        <span
          role="presentation"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            zIndex: 2,
            padding: '6px 8px 14px 18px',
            cursor: 'pointer',
            lineHeight: 0,
          }}
          onClick={(event) => {
            event.stopPropagation();
            onSelectChange?.(!selected);
          }}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <Checkbox checked={selected} aria-label={title ? `选择 ${title}` : '选择'} />
        </span>
      )}
      {children}
    </div>
  );
}

/** 网格卡片的标题行：名称过长折两行，右侧留给复选与标签 */
export function GridCellTitle({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <Tooltip title={title}>
      <div
        style={{
          fontSize: 14,
          lineHeight: 1.5,
          paddingRight: 28,
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
          wordBreak: 'break-word',
        }}
      >
        {children}
      </div>
    </Tooltip>
  );
}

/** 网格卡片的元信息行：小号灰字，键值成对出现；inline 时并成一行，窄卡片用它省高度 */
export function GridCellMeta({ items, inline = false }: { items: { label: string; value?: ReactNode }[]; inline?: boolean }) {
  return (
    <div
      style={
        inline
          ? { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10, rowGap: 2, fontSize: 12, color: 'var(--bp-text-soft)', minWidth: 0 }
          : { display: 'flex', flexDirection: 'column', gap: 4 }
      }
    >
      {items.map((item, index) => (
        <div
          key={item.label || index}
          style={
            inline
              ? { display: 'flex', gap: 4, fontSize: 12, color: 'var(--bp-text-soft)', minWidth: 0 }
              : { display: 'flex', gap: 8, fontSize: 12, color: 'var(--bp-text-soft)', minWidth: 0 }
          }
        >
          {item.label && <span style={{ flex: '0 0 auto', opacity: 0.85 }}>{item.label}</span>}
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--bp-text)' }}>
            {item.value ?? '—'}
          </span>
        </div>
      ))}
    </div>
  );
}

/** 网格卡片的操作区：紧跟内容，按钮等宽排列；不再用 marginTop:auto 撑到底部，避免同行矮卡片留大片空白 */
export function GridCellActions({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
      {children}
    </div>
  );
}
