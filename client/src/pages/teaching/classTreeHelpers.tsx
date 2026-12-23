/**
 * 班级树构建、过滤、状态判定与标签辅助组件。
 */
import { Tag } from 'antd';
import type { TreeDataNode } from 'antd';

export interface ClassNode {
  id: string;
  name: string;
  parentId?: string;
  managerId?: string;
  managerName?: string;
  memberCount?: number;
  classKind?: 'group' | 'teaching';
  status?: string | null;
  allowRegister?: boolean;
  validFrom?: string;
  validTo?: string;
  accessible?: boolean;
  manageable?: boolean;
  children?: ClassNode[];
}

export function normalizeTree(list: ClassNode[]): ClassNode[] {
  const nested = list.some((node) => (node.children?.length ?? 0) > 0);
  if (nested) return list;

  const map = new Map<string, ClassNode>();
  list.forEach((node) => map.set(node.id, { ...node, children: [] }));
  const roots: ClassNode[] = [];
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

export function findNode(nodes: ClassNode[], id: string): ClassNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const hit = node.children ? findNode(node.children, id) : undefined;
    if (hit) return hit;
  }
  return undefined;
}

export function firstSelectable(nodes: ClassNode[]): ClassNode | undefined {
  for (const node of nodes) {
    const leaf = !node.children || node.children.length === 0;
    if (leaf && node.accessible !== false) return node;
    const hit = firstSelectable(node.children ?? []);
    if (hit) return hit;
  }
  return undefined;
}

export function collectIds(nodes: ClassNode[]): string[] {
  return nodes.flatMap((node) => [node.id, ...collectIds(node.children ?? [])]);
}

export function filterTree(nodes: ClassNode[], keyword: string): ClassNode[] {
  const kw = keyword.trim().toLowerCase();
  if (!kw) return nodes;

  const walk = (list: ClassNode[]): ClassNode[] =>
    list.flatMap((node) => {
      if ((node.name || '').toLowerCase().includes(kw)) return [node];
      const children = walk(node.children ?? []);
      return children.length > 0 ? [{ ...node, children }] : [];
    });

  return walk(nodes);
}

export function toTreeData(nodes: ClassNode[]): TreeDataNode[] {
  return nodes.map((node) => ({
    key: node.id,
    selectable: node.accessible !== false,
    title: (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          width: '100%',
          minWidth: 0,
          padding: '2px 0',
          color: node.accessible === false ? 'var(--bp-text-soft)' : undefined,
        }}
      >
        <span
          style={{
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            whiteSpace: 'normal',
            wordBreak: 'break-word',
            lineHeight: 1.4,
            fontSize: 13,
            fontWeight: node.classKind === 'group' ? 600 : 500,
          }}
          title={node.name || '(未命名班级)'}
        >
          {node.name || '(未命名班级)'}
        </span>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 4,
            minWidth: 0,
          }}
        >
          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)', whiteSpace: 'nowrap' }}>
            {node.accessible === false ? '上级' : `${node.memberCount ?? 0} 人`}
          </span>
          {node.classKind === 'group' ? (
            <Tag color="default" style={{ marginInlineEnd: 0, fontSize: 10, lineHeight: '15px', paddingInline: 5 }}>
              容器
            </Tag>
          ) : (
            <Tag color="blue" style={{ marginInlineEnd: 0, fontSize: 10, lineHeight: '15px', paddingInline: 5 }}>
              教学班
            </Tag>
          )}
          {node.allowRegister && node.classKind !== 'group' && (
            <Tag color="green" style={{ marginInlineEnd: 0, fontSize: 10, lineHeight: '15px', paddingInline: 5 }}>
              开放注册
            </Tag>
          )}
        </div>
      </div>
    ),
    children: node.children && node.children.length > 0 ? toTreeData(node.children) : undefined,
  }));
}

export function isClassDisabled(node?: { status?: string | null } | null): boolean {
  return String(node?.status ?? '').trim().toLowerCase() === 'disabled';
}

export function MemberStatus({ status }: { status?: number | null }) {
  if (status === 1) return <Tag color="success">正常</Tag>;
  if (status === 2) return <Tag color="default">已停用</Tag>;
  if (status === 0) return <Tag color="warning">待审核</Tag>;
  return <span style={{ color: 'var(--bp-text-soft)' }}>—</span>;
}
