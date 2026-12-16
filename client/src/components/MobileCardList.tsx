import type { Key, ReactNode } from 'react';
import { Empty, Spin } from 'antd';

export interface MobileCardListProps<T> {
  items: T[];
  rowKey: (item: T, index: number) => Key;
  loading?: boolean;
  emptyText?: ReactNode;
  renderCard: (item: T, index: number) => ReactNode;
  gap?: number;
}

/**
 * 通用移动端卡片列表：在窄屏下替代横向溢出的表格，保持与蓝图/现代主题一致的边框与留白。
 */
export default function MobileCardList<T>({
  items,
  rowKey,
  loading = false,
  emptyText = '暂无数据',
  renderCard,
  gap = 10,
}: MobileCardListProps<T>) {
  if (loading && items.length === 0) {
    return (
      <div style={{ padding: '24px 0', textAlign: 'center' }}>
        <Spin size="small" />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div style={{ padding: '16px 0' }}>
        {typeof emptyText === 'string' ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText} />
        ) : (
          emptyText
        )}
      </div>
    );
  }

  return (
    <Spin spinning={loading}>
      <div style={{ display: 'flex', flexDirection: 'column', gap }}>
        {items.map((item, index) => (
          <div
            key={rowKey(item, index)}
            style={{
              border: '1px solid var(--bp-line-soft)',
              borderRadius: 'var(--xuri-radius-sm, 0px)',
              background: 'var(--bp-panel-soft)',
              padding: '12px 14px',
              minWidth: 0,
              wordBreak: 'break-word',
            }}
          >
            {renderCard(item, index)}
          </div>
        ))}
      </div>
    </Spin>
  );
}
