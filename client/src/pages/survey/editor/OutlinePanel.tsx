/**
 * 试卷/问卷编辑器大纲面板与题型统计辅助函数。
 */
import { useMemo, useState } from 'react';
import { Popconfirm } from 'antd';
import { DeleteOutlined, DownOutlined, UpOutlined } from '@ant-design/icons';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { QuestionType, SurveySchema } from '../../../schema/types';
import { QUESTION_META } from '../../../designer/defaults';
import { flattenOutline, type OutlineItem } from '../../../designer/tree';

export const SCORE_TYPE_LABEL: Record<string, string> = {
  Radio: '单选',
  Checkbox: '多选',
  Judge: '判断',
  FillBlank: '填空',
  MultipleBlank: '多填空',
  Textarea: '简答',
  Select: '下拉',
  HorzBlank: '横向填空',
  Nps: 'NPS',
  MatrixRadio: '矩阵单选',
  MatrixCheckbox: '矩阵多选',
};

export interface ScoreGroup {
  type: string;
  label: string;
  count: number;
  scores: Set<number>;
}

export function collectScoreGroups(root?: SurveySchema): ScoreGroup[] {
  const groups = new Map<string, ScoreGroup>();
  const walk = (nodes?: SurveySchema[]) => {
    for (const node of nodes ?? []) {
      const label = SCORE_TYPE_LABEL[node.type];
      if (label) {
        const group = groups.get(node.type) ?? { type: node.type, label, count: 0, scores: new Set<number>() };
        group.count += 1;
        if (typeof node.attribute?.examScore === 'number') group.scores.add(node.attribute.examScore);
        groups.set(node.type, group);
      }
      walk(node.children);
    }
  };
  walk(root?.children);
  return Array.from(groups.values());
}

export const PALETTE_TYPES = new Set<QuestionType>(QUESTION_META.map((m) => m.type));

export const TYPE_LABEL: Partial<Record<QuestionType, string>> = {
  SplitLine: '分割线',
  QuestionSet: '题组',
  Pagination: '分页',
  Survey: '问卷',
  Remark: '说明',
  File: '文件资料',
};

function OutlineRow({
  item,
  selectedId,
  collapsed,
  hasChildren,
  onToggle,
  onSelect,
  onRemove,
  onMove,
}: {
  item: OutlineItem;
  selectedId?: string;
  collapsed: boolean;
  hasChildren: boolean;
  onToggle: () => void;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const label = item.node.title || TYPE_LABEL[item.node.type] || item.node.type;
  const selected = selectedId === item.id;

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => onSelect(item.id)}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '4px 8px',
        paddingLeft: 8 + item.depth * 14,
        cursor: 'grab',
        fontSize: 12,
        borderLeft: selected ? '2px solid var(--bp-orange)' : '2px solid transparent',
        background: selected ? 'var(--bp-selected-bg)' : 'transparent',
        color: 'var(--bp-selected-text)',
      }}
    >
      <span
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          if (hasChildren) onToggle();
        }}
        style={{ width: 16, fontSize: 11, cursor: hasChildren ? 'pointer' : 'default', color: 'var(--bp-text-soft)' }}
      >
        {hasChildren ? (collapsed ? '▸' : '▾') : ''}
      </span>
      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      <span
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        style={{ display: 'inline-flex', gap: 2, cursor: 'pointer', alignItems: 'center' }}
      >
        <UpOutlined style={{ fontSize: 11, padding: '4px 5px' }} onClick={() => onMove(item.id, -1)} />
        <DownOutlined style={{ fontSize: 11, padding: '4px 5px' }} onClick={() => onMove(item.id, 1)} />
        <Popconfirm title="确认删除该节点？" okText="删除" cancelText="取消" onConfirm={() => onRemove(item.id)}>
          <DeleteOutlined style={{ fontSize: 11, padding: '4px 5px' }} />
        </Popconfirm>
      </span>
    </div>
  );
}

/** 大纲：扁平列表 + dnd-kit 同级排序 */
export function OutlineList({
  root,
  selectedId,
  onSelect,
  onRemove,
  onMove,
  onReorder,
}: {
  root: SurveySchema;
  selectedId?: string;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onReorder: (parentId: string | undefined, from: number, to: number) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const allItems = useMemo(() => flattenOutline(root), [root]);
  const items = useMemo(() => flattenOutline(root, collapsed), [root, collapsed]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const toggle = (nodeId: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = allItems.find((i) => i.id === active.id);
    const to = allItems.find((i) => i.id === over.id);
    if (!from || !to || from.parentId !== to.parentId) return;
    const siblings = allItems.filter((i) => i.parentId === from.parentId);
    const fromIndex = siblings.findIndex((i) => i.id === active.id);
    const toIndex = siblings.findIndex((i) => i.id === over.id);
    if (fromIndex < 0 || toIndex < 0) return;
    onReorder(from.parentId, fromIndex, toIndex);
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        {items.map((item) => (
          <OutlineRow
            key={item.id}
            item={item}
            selectedId={selectedId}
            collapsed={collapsed.has(item.id)}
            hasChildren={Boolean(item.node.children?.length)}
            onToggle={() => toggle(item.id)}
            onSelect={onSelect}
            onRemove={onRemove}
            onMove={onMove}
          />
        ))}
      </SortableContext>
    </DndContext>
  );
}
