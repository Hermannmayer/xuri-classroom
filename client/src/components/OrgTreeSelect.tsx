import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { TreeSelect } from 'antd';
import { get } from '../api';

export interface OrgDeptItem {
  id: string;
  name?: string;
  parentId?: string;
  deptType?: string;
  children?: OrgDeptItem[];
}

interface OrgTreeOption {
  value: string;
  title: string;
  pathLabel: string;
  searchText: string;
  children?: OrgTreeOption[];
}

export interface OrgTreeSelectProps {
  /** 外部已拉取的组织树；不传时组件自动请求 /api/system/dept/list?deptType=org */
  nodes?: OrgDeptItem[];
  value?: string | string[];
  onChange?: (value: any) => void;
  multiple?: boolean;
  /** 排除指定节点及其所有子孙（编辑用户组选上级时防止循环） */
  excludeId?: string;
  excludeIds?: string[];
  allowClear?: boolean;
  placeholder?: string;
  style?: CSSProperties;
  disabled?: boolean;
  loading?: boolean;
  size?: 'small' | 'middle' | 'large';
  maxTagCount?: number | 'responsive';
}

function normalizeOrgTree(list: OrgDeptItem[]): OrgDeptItem[] {
  if (!list.length) return [];
  const hasNested = list.some((item) => (item.children?.length ?? 0) > 0);
  if (hasNested) return list;

  const map = new Map<string, OrgDeptItem>();
  list.forEach((item) => map.set(item.id, { ...item, children: [] }));
  const roots: OrgDeptItem[] = [];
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

export default function OrgTreeSelect({
  nodes,
  value,
  onChange,
  multiple = false,
  excludeId,
  excludeIds,
  allowClear = true,
  placeholder = '选择教研组 / 部门',
  style,
  disabled = false,
  loading: externalLoading,
  size,
  maxTagCount = 'responsive',
}: OrgTreeSelectProps) {
  const [internalNodes, setInternalNodes] = useState<OrgDeptItem[]>([]);
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    if (nodes !== undefined) return;
    let alive = true;
    setFetching(true);
    void get<OrgDeptItem[]>('/api/system/dept/list', { deptType: 'org' })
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

  const excludeSet = useMemo(() => {
    const set = new Set((excludeIds ?? []).filter(Boolean));
    if (excludeId) set.add(excludeId);
    return set;
  }, [excludeId, excludeIds]);

  const treeData = useMemo<OrgTreeOption[]>(() => {
    const raw = normalizeOrgTree(nodes ?? internalNodes);
    const walk = (list: OrgDeptItem[], parentPath: string[]): OrgTreeOption[] => {
      const out: OrgTreeOption[] = [];
      for (const node of list) {
        if (!node.id || excludeSet.has(node.id)) continue;
        const name = (node.name || '').trim() || node.id;
        const pathParts = [...parentPath, name];
        const pathLabel = pathParts.join(' / ');
        const children = walk(node.children ?? [], pathParts);
        out.push({
          value: node.id,
          title: name,
          pathLabel,
          searchText: `${pathLabel} ${name}`.toLowerCase(),
          children: children.length > 0 ? children : undefined,
        });
      }
      return out;
    };
    return walk(raw, []);
  }, [nodes, internalNodes, excludeSet]);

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
      maxTagCount={multiple ? maxTagCount : undefined}
      treeDefaultExpandAll
      treeData={treeData}
      treeNodeLabelProp="pathLabel"
      treeNodeFilterProp="searchText"
      filterTreeNode={(input, node) => {
        const kw = input.trim().toLowerCase();
        if (!kw) return true;
        return String((node as unknown as OrgTreeOption).searchText ?? '').includes(kw);
      }}
      value={value}
      onChange={onChange}
      placeholder={isLoading ? '加载中…' : placeholder}
      styles={{ popup: { root: { maxHeight: 420, overflow: 'auto' } } }}
    />
  );
}
