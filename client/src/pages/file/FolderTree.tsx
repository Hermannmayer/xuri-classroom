// 文件目录树：把扁平的目录列表转成 antd Tree，支持选中与右键新建子目录 / 重命名 / 删除
import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import { Dropdown, Empty, Spin, Tree } from 'antd';
import type { MenuProps, TreeDataNode } from 'antd';
import type { FileFolderItem } from '../../api/file';

const ROOT_KEY = '__folder_root__';

const LABEL_STYLE: CSSProperties = {
  display: 'block',
  maxWidth: '100%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

export default function FolderTree({
  folders,
  selectedId,
  onSelect,
  canManage = false,
  loading = false,
  rootTitle = '根目录',
  maxHeight = 520,
  onCreateChild,
  onRename,
  onDelete,
}: {
  folders: FileFolderItem[];
  selectedId?: string;
  onSelect: (folderId?: string) => void;
  canManage?: boolean;
  loading?: boolean;
  rootTitle?: string;
  maxHeight?: number;
  onCreateChild?: (parentId?: string) => void;
  onRename?: (folder: FileFolderItem) => void;
  onDelete?: (folder: FileFolderItem) => void;
}) {
  const treeKey = folders.map((folder) => folder.id).join('|');

  const treeData = useMemo<TreeDataNode[]>(() => {
    const ids = new Set(folders.map((folder) => folder.id));
    const children = new Map<string, FileFolderItem[]>();
    const sorted = [...folders].sort(
      (a, b) =>
        (a.depth || 0) - (b.depth || 0) ||
        (a.sortCode || 0) - (b.sortCode || 0) ||
        (a.name || '').localeCompare(b.name || '', 'zh-Hans-CN'),
    );
    sorted.forEach((folder) => {
      const parentKey = folder.parentId && ids.has(folder.parentId) ? folder.parentId : ROOT_KEY;
      const siblings = children.get(parentKey);
      if (siblings) siblings.push(folder);
      else children.set(parentKey, [folder]);
    });

    const menuOf = (folder: FileFolderItem): MenuProps => ({
      items: [
        { key: 'create', label: '新建子目录' },
        { key: 'rename', label: '重命名' },
        { key: 'delete', label: '删除', danger: true },
      ],
      onClick: ({ key, domEvent }) => {
        domEvent.stopPropagation();
        if (key === 'create') onCreateChild?.(folder.id);
        else if (key === 'rename') onRename?.(folder);
        else if (key === 'delete') onDelete?.(folder);
      },
    });

    const build = (parentKey: string): TreeDataNode[] =>
      (children.get(parentKey) ?? []).map((folder) => {
        const label = folder.name || '(未命名目录)';
        const childNodes = build(folder.id);
        return {
          key: folder.id,
          title: canManage ? (
            <Dropdown menu={menuOf(folder)} trigger={['contextMenu']}>
              <span style={LABEL_STYLE}>{label}</span>
            </Dropdown>
          ) : (
            <span style={LABEL_STYLE}>{label}</span>
          ),
          children: childNodes.length > 0 ? childNodes : undefined,
        };
      });

    const rootChildren = build(ROOT_KEY);
    const rootLabel = <span style={{ ...LABEL_STYLE, fontWeight: 600 }}>{rootTitle}</span>;
    return [
      {
        key: ROOT_KEY,
        title: canManage ? (
          <Dropdown
            menu={{
              items: [{ key: 'create', label: '新建子目录' }],
              onClick: ({ domEvent }) => {
                domEvent.stopPropagation();
                onCreateChild?.(undefined);
              },
            }}
            trigger={['contextMenu']}
          >
            {rootLabel}
          </Dropdown>
        ) : (
          rootLabel
        ),
        children: rootChildren.length > 0 ? rootChildren : undefined,
      },
    ];
  }, [folders, canManage, rootTitle, onCreateChild, onRename, onDelete]);

  if (loading) {
    return (
      <div style={{ padding: '24px 0', textAlign: 'center' }}>
        <Spin />
      </div>
    );
  }

  return (
    <div>
      <div style={{ maxHeight, overflowY: 'auto' }}>
        <Tree
          key={treeKey}
          blockNode
          defaultExpandAll
          treeData={treeData}
          selectedKeys={[selectedId ?? ROOT_KEY]}
          onSelect={(keys) => {
            if (keys.length === 0) return;
            const key = String(keys[0]);
            onSelect(key === ROOT_KEY ? undefined : key);
          }}
          style={{ background: 'transparent', fontSize: 13 }}
        />
      </div>
      {folders.length === 0 && (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
              {canManage ? '还没有目录，右键根目录可新建' : '还没有目录'}
            </span>
          }
          style={{ margin: '8px 0' }}
        />
      )}
    </div>
  );
}
