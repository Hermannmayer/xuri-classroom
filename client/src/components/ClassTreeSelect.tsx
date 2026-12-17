import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Tag, TreeSelect } from 'antd';
import { get } from '../api';

export interface ClassTreeItem {
  id: string;
  name?: string;
  parentId?: string;
  classKind?: 'group' | 'teaching' | string;
  deptType?: string;
  memberCount?: number;
  status?: string | null;
  accessible?: boolean;
  children?: ClassTreeItem[];
}

interface TreeNodeOption {
  value: string;
  title: ReactNode;
  pathLabel: string;
  searchText: string;
  disabled?: boolean;
  selectable?: boolean;
  checkable?: boolean;
  children?: TreeNodeOption[];
}

export interface ClassTreeSelectProps {
  /** 外部已拉取的班级树；不传时组件自动请求 /api/teaching/classes/tree */
  nodes?: ClassTreeItem[];
  value?: string | string[];
  onChange?: (value: any) => void;
  multiple?: boolean;
  /** 默认 true：容器班仅用于展开，不可选中；设为 false 时允许勾选容器班 */
  onlyTeaching?: boolean;
  /** 排除指定班级 ID（例如调班时排除当前班） */
  excludeIds?: string[];
  /** 回退占位项：当当前值不在树里时仍显示名称 */
  fallbackOption?: { id: string; label: string };
  allowClear?: boolean;
  placeholder?: string;
  style?: CSSProperties;
  disabled?: boolean;
  loading?: boolean;
  size?: 'small' | 'middle' | 'large';
  maxTagCount?: number | 'responsive';
  ariaLabel?: string;
}

function normalizeClassTree(list: ClassTreeItem[]): ClassTreeItem[] {
  if (!list.length) return [];
  const hasNested = list.some((item) => (item.children?.length ?? 0) > 0);
  if (hasNested) return list;

  const map = new Map<string, ClassTreeItem>();
  list.forEach((item) => map.set(item.id, { ...item, children: [] }));
  const roots: ClassTreeItem[] = [];
  map.forEach((node) => {
    const parent = node.parentId ? map.get(node.parentId) : undefined;
    if (parent && parent.id !== node.id) {
      if (!parent.children) parent.children = [];
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  });
  return roots;
}

function isContainerNode(node: ClassTreeItem): boolean {
  if (node.classKind === 'group') return true;
  if (node.classKind === 'teaching') return false;
  return (node.children?.length ?? 0) > 0;
}

export default function ClassTreeSelect({
  nodes,
  value,
  onChange,
  multiple = false,
  onlyTeaching = true,
  excludeIds,
  fallbackOption,
  allowClear = true,
  placeholder = '选择班级',
  style,
  disabled = false,
  loading: externalLoading,
  size,
  maxTagCount = 'responsive',
  ariaLabel,
}: ClassTreeSelectProps) {
  const [internalNodes, setInternalNodes] = useState<ClassTreeItem[]>([]);
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    if (nodes !== undefined) return;
    let alive = true;
    setFetching(true);
    void get<ClassTreeItem[]>('/api/teaching/classes/tree')
      .then((res) => {
        if (alive) setInternalNodes(Array.isArray(res) ? res : []);
      })
      .catch(() => {
        if (alive) setInternalNodes([]);
      })
      .finally(() => {
        if (alive) setFetching(false);
      });
    return () => {
      alive = false;
    };
  }, [nodes]);

  const excludeSet = useMemo(() => new Set((excludeIds ?? []).filter(Boolean)), [excludeIds]);

  const treeData = useMemo<TreeNodeOption[]>(() => {
    const raw = normalizeClassTree(nodes ?? internalNodes);
    const seen = new Set<string>();

    const walk = (list: ClassTreeItem[], parentPath: string[]): TreeNodeOption[] => {
      const out: TreeNodeOption[] = [];
      for (const node of list) {
        if (!node.id || excludeSet.has(node.id)) continue;
        const name = (node.name || '').trim() || '(未命名班级)';
        const pathParts = [...parentPath, name];
        const pathLabel = pathParts.join(' / ');
        const children = walk(node.children ?? [], pathParts);
        const container = isContainerNode(node);
        const inaccessible = node.accessible === false;
        const statusTag =
          node.status === 'disabled'
            ? '已停用'
            : node.status === 'expired'
              ? '已过期'
              : node.status === 'upcoming'
                ? '未开始'
                : undefined;

        // 容器班下面没有任何可选子班时仍保留显示（或无子项时跳过空目录）
        const nodeDisabled = inaccessible || (onlyTeaching && container);
        if (onlyTeaching && container && children.length === 0) {
          continue;
        }
        seen.add(node.id);
        out.push({
          value: node.id,
          pathLabel,
          searchText: `${pathLabel} ${name}`.toLowerCase(),
          disabled: nodeDisabled,
          selectable: !nodeDisabled,
          checkable: !nodeDisabled,
          title: (
            <span
              title={pathLabel}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%', whiteSpace: 'nowrap' }}
            >
              <span
                style={{
                  fontWeight: container ? 500 : 400,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {name}
              </span>
              {container && (
                <Tag style={{ margin: 0, fontSize: 10, lineHeight: '16px', padding: '0 4px', flexShrink: 0 }}>目录</Tag>
              )}
              {!container && typeof node.memberCount === 'number' && (
                <span style={{ fontSize: 11, color: 'var(--bp-text-soft)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {node.memberCount}人
                </span>
              )}
              {statusTag && (
                <Tag color="default" style={{ margin: 0, fontSize: 10, lineHeight: '16px', padding: '0 4px', flexShrink: 0 }}>
                  {statusTag}
                </Tag>
              )}
            </span>
          ),
          children: children.length > 0 ? children : undefined,
        });
      }
      return out;
    };

    const result = walk(raw, []);
    if (fallbackOption?.id && !seen.has(fallbackOption.id)) {
      result.unshift({
        value: fallbackOption.id,
        pathLabel: fallbackOption.label,
        searchText: fallbackOption.label.toLowerCase(),
        title: fallbackOption.label,
      });
    }
    return result;
  }, [nodes, internalNodes, excludeSet, onlyTeaching, fallbackOption]);

  const isLoading = externalLoading ?? fetching;

  return (
    <TreeSelect
      style={{ width: '100%', ...style }}
      size={size}
      disabled={disabled}
      loading={isLoading}
      allowClear={allowClear}
      showSearch
      multiple={multiple}
      treeCheckable={multiple}
      showCheckedStrategy={TreeSelect.SHOW_CHILD}
      maxTagCount={multiple ? maxTagCount : undefined}
      treeDefaultExpandAll
      treeData={treeData}
      treeNodeLabelProp="pathLabel"
      treeNodeFilterProp="searchText"
      filterTreeNode={(input, node) => {
        const kw = input.trim().toLowerCase();
        if (!kw) return true;
        const text = String((node as unknown as TreeNodeOption).searchText ?? '');
        return text.includes(kw);
      }}
      value={value}
      onChange={onChange}
      placeholder={isLoading ? '班级加载中…' : placeholder}
      aria-label={ariaLabel}
      popupMatchSelectWidth={false}
      classNames={{ popup: { root: 'sk-class-tree-popup' } }}
      styles={{ popup: { root: { minWidth: 260, maxWidth: 'min(480px, calc(100vw - 24px))', maxHeight: 420, overflow: 'auto' } } }}
    />
  );
}
