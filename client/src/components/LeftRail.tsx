// 列表页左侧筛选栏：整栏统一底色、宽度随视口自适应、内容独立滚动，长名称换行而不撑破栏目
import type { CSSProperties, ReactNode } from 'react';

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

/** 树每层缩进：默认 24px 在 232px 栏里四层就吃掉 96px，收到 14px 给名字留位置 */
export const RAIL_TREE_INDENT = 14;

/** 左栏容器；宽度用 clamp 跟视口走，移动端由页面自己决定是否折叠 */
export default function LeftRail({
  children,
  width = 'clamp(232px, 18vw, 320px)',
  gap = 10,
  style,
  mobile = false,
}: {
  children: ReactNode;
  width?: string;
  gap?: number;
  style?: CSSProperties;
  mobile?: boolean;
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: mobile ? '1 1 100%' : `0 0 ${width}`,
        width: mobile ? '100%' : width,
        minWidth: 0,
        maxWidth: '100%',
        alignSelf: 'stretch',
        position: mobile ? 'static' : 'sticky',
        top: 16,
        maxHeight: mobile ? undefined : 'calc(100vh - 96px)',
        overflowY: mobile ? 'visible' : 'auto',
        padding: 10,
        gap,
        background: 'var(--bp-panel-soft)',
        border: '1px solid var(--bp-line-soft)',
        ...style,
      }}
    >
      {children}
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
