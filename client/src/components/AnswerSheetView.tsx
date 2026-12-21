import type { CSSProperties, ReactNode } from 'react';
import type { AnswerSheetGrouping, SheetViewMode } from '../utils/answerSheet';

interface AnswerSheetViewProps<T> {
  items: T[];
  grouping: AnswerSheetGrouping<T>;
  mode: SheetViewMode;
  onModeChange: (mode: SheetViewMode) => void;
  renderItem: (item: T, index: number) => ReactNode;
  gridClassName?: string;
  gridStyle?: CSSProperties;
  trailingGroup?: {
    label: string;
    countLabel: string;
    content: ReactNode;
  } | null;
  flatTrailing?: ReactNode;
}

/**
 * 答题卡分组视图：
 * - 多题型时默认按题型聚合（粉笔风格），组内保留原卷题号与点击跳转索引
 * - 单一题型自动退化为平铺，不显示多余分组头
 * - 检测到同题型不连续混排时，顶部显示极简「按题型 / 按顺序」切换
 */
export default function AnswerSheetView<T>({
  items,
  grouping,
  mode,
  onModeChange,
  renderItem,
  gridClassName = 'sk-sheet',
  gridStyle,
  trailingGroup,
  flatTrailing,
}: AnswerSheetViewProps<T>) {
  const showGrouped = grouping.hasMultipleGroups && mode === 'grouped';

  return (
    <div className="sk-sheet-wrap">
      {grouping.isInterleaved && (
        <div className="sk-sheet-mode-bar" role="group" aria-label="答题卡显示方式">
          <button
            type="button"
            className={`sk-sheet-mode-btn${mode === 'grouped' ? ' active' : ''}`}
            aria-pressed={mode === 'grouped'}
            onClick={() => onModeChange('grouped')}
          >
            按题型
          </button>
          <button
            type="button"
            className={`sk-sheet-mode-btn${mode === 'flat' ? ' active' : ''}`}
            aria-pressed={mode === 'flat'}
            onClick={() => onModeChange('flat')}
          >
            按顺序
          </button>
        </div>
      )}

      {showGrouped ? (
        <div className="sk-sheet-groups">
          {grouping.groups.map((group) => {
            const done = group.items.length > 0 && group.answeredCount === group.items.length;
            return (
              <section key={group.key} className="sk-sheet-group">
                <div className="sk-sheet-group-head">
                  <span className="sk-sheet-group-title">{group.label}</span>
                  <span className={`sk-sheet-group-count${done ? ' done' : ''}`}>
                    {group.answeredCount}/{group.items.length}
                  </span>
                </div>
                <div className={gridClassName} style={gridStyle}>
                  {group.items.map(({ item, index }) => renderItem(item, index))}
                </div>
              </section>
            );
          })}
          {trailingGroup && (
            <section className="sk-sheet-group">
              <div className="sk-sheet-group-head">
                <span className="sk-sheet-group-title">{trailingGroup.label}</span>
                <span className="sk-sheet-group-count">{trailingGroup.countLabel}</span>
              </div>
              <div className={gridClassName} style={gridStyle}>
                {trailingGroup.content}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className={gridClassName} style={gridStyle}>
          {items.map((item, index) => renderItem(item, index))}
          {flatTrailing}
        </div>
      )}
    </div>
  );
}
