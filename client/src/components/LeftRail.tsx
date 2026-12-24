// 列表页左侧筛选栏：整栏统一底色、宽度随视口自适应且支持桌面端拖拽调宽记忆，长名称换行而不撑破栏目
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

/** 树节点名称：允许折行，层级再深也不会把栏目撑宽 */
export const RAIL_LABEL: CSSProperties = {
  display: 'block',
  minWidth: 0,
  whiteSpace: 'normal',
  wordBreak: 'break-word',
  lineHeight: 1.5,
};

/** 名称同行右侧的计数：不参与换行 */
export const RAIL_COUNT: CSSProperties = {
  flex: '0 0 auto',
  fontSize: 11,
  color: 'var(--bp-text-soft)',
};

/** 名称 + 计数的一行容器 */
export const RAIL_ROW: CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 6,
  minWidth: 0,
};

/** 窄栏里最多显示两行，超出省略：既不完全截断，也不会折成四五行把树撑散 */
export const RAIL_LABEL_TWO_LINES: CSSProperties = {
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  whiteSpace: 'normal',
  wordBreak: 'break-word',
  lineHeight: 1.45,
  minWidth: 0,
};

/** 树每层缩进：默认 24px 在窄栏里四层就吃掉 96px，收到 14px 给名字留位置 */
export const RAIL_TREE_INDENT = 14;

const STORAGE_PREFIX = 'sk-rail-width:';

function clampWidth(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function readStoredWidth(storageKey: string | undefined, min: number, max: number): number | undefined {
  if (!storageKey || typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + storageKey);
    if (!raw) return undefined;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampWidth(parsed, min, max) : undefined;
  } catch {
    return undefined;
  }
}

/** 左栏容器；默认宽度自适应视口，桌面端支持右边缘拖拽调宽与本地记忆（双击恢复默认） */
export default function LeftRail({
  children,
  width = 'clamp(264px, 21vw, 360px)',
  gap = 10,
  style,
  mobile = false,
  storageKey,
  resizable = true,
  minWidth = 220,
  maxWidth = 480,
}: {
  children: ReactNode;
  width?: string;
  gap?: number;
  style?: CSSProperties;
  mobile?: boolean;
  storageKey?: string;
  resizable?: boolean;
  minWidth?: number;
  maxWidth?: number;
}) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const [customWidth, setCustomWidth] = useState<number | undefined>(() =>
    readStoredWidth(storageKey, minWidth, maxWidth),
  );
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    setCustomWidth(readStoredWidth(storageKey, minWidth, maxWidth));
  }, [storageKey, minWidth, maxWidth]);

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (mobile || !resizable || !railRef.current) return;
    event.preventDefault();
    const startX = event.clientX;
    const startW = railRef.current.getBoundingClientRect().width;
    setDragging(true);
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    let latestW = clampWidth(startW, minWidth, maxWidth);

    const onMove = (moveEvent: PointerEvent) => {
      latestW = clampWidth(startW + (moveEvent.clientX - startX), minWidth, maxWidth);
      setCustomWidth(latestW);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.userSelect = prevUserSelect;
      setDragging(false);
      if (storageKey) {
        try {
          window.localStorage.setItem(STORAGE_PREFIX + storageKey, String(latestW));
        } catch {
          // ignore storage quota
        }
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const resetWidth = () => {
    setCustomWidth(undefined);
    if (storageKey) {
      try {
        window.localStorage.removeItem(STORAGE_PREFIX + storageKey);
      } catch {
        // ignore
      }
    }
  };

  const effectiveWidth = mobile ? '100%' : customWidth ? `${customWidth}px` : width;

  return (
    <div
      ref={railRef}
      className="sk-left-rail"
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: mobile ? '1 1 100%' : `0 0 ${effectiveWidth}`,
        width: effectiveWidth,
        minWidth: mobile ? 0 : `${minWidth}px`,
        maxWidth: '100%',
        alignSelf: 'stretch',
        position: mobile ? 'static' : 'sticky',
        top: 16,
        maxHeight: mobile ? undefined : 'calc(100vh - 96px)',
        padding: 0,
        background: 'var(--bp-panel-soft)',
        border: '1px solid var(--bp-line-soft)',
        ...style,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: '1 1 auto',
          minHeight: 0,
          minWidth: 0,
          overflowY: mobile ? 'visible' : 'auto',
          overflowX: 'hidden',
          padding: style?.padding ?? 10,
          gap,
        }}
      >
        {children}
      </div>
      {!mobile && resizable && (
        <div
          className={`sk-left-rail-resizer${dragging ? ' is-dragging' : ''}`}
          title="拖拽调整侧栏宽度（双击恢复默认）"
          onPointerDown={startResize}
          onDoubleClick={resetWidth}
        />
      )}
    </div>
  );
}

/** 左栏内的一个分区：标题行 + 分隔线 + 内容，不再各套一张带边框的 Card */
export function RailSection({
  title,
  action,
  children,
  maxHeight,
}: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  maxHeight?: number;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          paddingBottom: 6,
          borderBottom: '1px dashed var(--bp-line-soft)',
          minWidth: 0,
        }}
      >
        <span className="bp-title" style={{ fontSize: 13, minWidth: 0 }}>
          {title}
        </span>
        <div style={{ flex: 1 }} />
        {action}
      </div>
      <div style={{ maxHeight, overflowY: maxHeight ? 'auto' : undefined, minWidth: 0 }}>{children}</div>
    </div>
  );
}
