// 列表页的网格视图：卡片网格、与列表完全一致的多选状态、列表/网格切换与视图记忆
import { useCallback, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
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

/** 自适应列数的卡片网格：容器多宽就放几列，最小 260px，窄屏自然退成一列 */
export function ListGrid({ children, minWidth = 260, gap = 12 }: { children: ReactNode; minWidth?: number; gap?: number }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${minWidth}px), 1fr))`,
        gap,
      }}
    >
      {children}
    </div>
  );
}

/** 网格里的单张卡片：左上角复选、选中高亮、整卡可点 */
export function GridCell({
  children,
  selected = false,
  selectable = false,
  onSelectChange,
  onClick,
  title,
  style,
}: {
  children: ReactNode;
  selected?: boolean;
  selectable?: boolean;
  onSelectChange?: (next: boolean) => void;
  onClick?: () => void;
  title?: string;
  style?: CSSProperties;
}) {
  const highlight = selected
    ? { borderColor: 'var(--bp-blue-strong)', background: 'var(--bp-selected-bg)' }
    : undefined;

  return (
    <div
      className="bp-card bp-corners"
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
        gap: 8,
        padding: 12,
        minWidth: 0,
        cursor: onClick ? 'pointer' : 'default',
        ...highlight,
        ...style,
      }}
    >
      {selectable && (
        <span
          style={{ position: 'absolute', top: 8, right: 8, zIndex: 1 }}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <Checkbox
            checked={selected}
            aria-label={title ? `选择 ${title}` : '选择'}
            onChange={(event) => onSelectChange?.(event.target.checked)}
          />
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

/** 网格卡片的元信息行：小号灰字，键值成对出现 */
export function GridCellMeta({ items }: { items: { label: string; value?: ReactNode }[] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {items.map((item) => (
        <div key={item.label} style={{ display: 'flex', gap: 8, fontSize: 12, color: 'var(--bp-text-soft)', minWidth: 0 }}>
          <span style={{ flex: '0 0 auto', opacity: 0.85 }}>{item.label}</span>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--bp-text)' }}>
            {item.value ?? '—'}
          </span>
        </div>
      ))}
    </div>
  );
}

/** 网格卡片的操作区：贴卡片底部，按钮等宽排列 */
export function GridCellActions({ children }: { children: ReactNode }) {
  return (
    <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      {children}
    </div>
  );
}
