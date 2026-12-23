// 文件目录树：按「我的文件 / 教学资料库 / 系统托管资源」三区展示目录节点，支持选中与右键管理
import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, Key } from 'react';
import { ConfigProvider, Dropdown, Empty, Spin, Tooltip, Tree } from 'antd';
import type { MenuProps, ThemeConfig, TreeDataNode } from 'antd';
import { FolderOutlined } from '@ant-design/icons';
import type { FileFolderItem } from '../api/file';
import { naturalCompareZh } from '../utils/naturalSort';
import { RAIL_COUNT, RAIL_LABEL_TWO_LINES, RAIL_ROW, RAIL_TREE_INDENT } from './LeftRail';

export const GROUP_PERSONAL_KEY = '__group_personal__';
export const GROUP_BUSINESS_KEY = '__group_business__';
export const GROUP_MANAGED_KEY = '__group_managed__';

const BUSINESS_DRAWER_ORDER = ['课程资料', '班级资料', '试卷与题库'];
const BUSINESS_DRAWER_SET = new Set(BUSINESS_DRAWER_ORDER);

const MANAGED_LABEL_MAP: Record<string, string> = {
  考试附件: '考卷作答附件',
  题目图片: '题目配图',
  系统资源: '站点与封面资源',
  其它: '未归类文件',
};

const SHORT_CODE_SUFFIX = /（([A-Za-z0-9_-]{2,32})）\s*$/;
const DRAWER_MAX_DEPTH = 2;

const TITLE_STYLE: CSSProperties = {
  display: 'inline-flex',
  maxWidth: '100%',
  minWidth: 0,
  verticalAlign: 'top',
};

const ROOT_LABEL_STYLE: CSSProperties = {
  ...TITLE_STYLE,
  fontWeight: 600,
  color: 'var(--bp-text)',
};

const FOLDER_ICON_STYLE: CSSProperties = {
  color: 'var(--bp-blue)',
  fontSize: 12,
  alignSelf: 'flex-start',
  marginTop: 4,
  flex: '0 0 auto',
};

const LABEL_NAME_STYLE: CSSProperties = {
  flex: '0 1 auto',
  minWidth: 0,
};

const LABEL_CODE_STYLE: CSSProperties = {
  flex: '0 0 auto',
  maxWidth: '55%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontFamily: 'var(--xuri-font-mono)',
};

const UNNAMED_FOLDER = '(未命名目录)';
const TREE_THEME: ThemeConfig = { components: { Tree: { indentSize: RAIL_TREE_INDENT } } };

function splitFolderName(folderName?: string): { name: string; code: string } {
  const full = (folderName ?? '').trim();
  const matched = SHORT_CODE_SUFFIX.exec(full);
  if (!matched) {
    return { name: full, code: '' };
  }
  const name = full.slice(0, matched.index).trim();
  return name ? { name, code: matched[1].trim() } : { name: full, code: '' };
}

function isFolderNode(folder: FileFolderItem | null | undefined): folder is FileFolderItem {
  if (!folder || typeof folder.id !== 'string' || folder.id.length === 0) return false;
  return !('originalName' in folder);
}

function resolveDisplayName(folder: FileFolderItem): string {
  const raw = (folder.name || UNNAMED_FOLDER).trim();
  if (folder.ownerType === 'system' && MANAGED_LABEL_MAP[raw]) {
    return MANAGED_LABEL_MAP[raw];
  }
  return raw;
}

function FolderLabel({
  folderName,
  displayName,
  depth,
  archived = false,
  menu,
}: {
  folderName: string;
  displayName?: string;
  depth: number;
  archived?: boolean;
  menu?: MenuProps;
}) {
  const { name, code } = splitFolderName(displayName ?? folderName);
  const drawerLevel = depth <= DRAWER_MAX_DEPTH;
  const content = (
    <span style={TITLE_STYLE}>
      <Tooltip title={folderName} placement="topLeft" mouseEnterDelay={0.4}>
        <span style={RAIL_ROW}>
          <FolderOutlined style={FOLDER_ICON_STYLE} />
          <span
            style={{
              ...RAIL_LABEL_TWO_LINES,
              ...LABEL_NAME_STYLE,
              fontSize: 13,
              fontWeight: drawerLevel ? 600 : 400,
              color: archived
                ? 'var(--bp-text-faint, var(--bp-text-soft))'
                : drawerLevel
                  ? 'var(--bp-text)'
                  : 'var(--bp-text-soft)',
              opacity: archived ? 0.6 : 1,
            }}
          >
            {name || UNNAMED_FOLDER}
          </span>
          {code && <span style={{ ...RAIL_COUNT, ...LABEL_CODE_STYLE }}>{code}</span>}
        </span>
      </Tooltip>
    </span>
  );
  return menu ? (
    <Dropdown menu={menu} trigger={['contextMenu']}>
      {content}
    </Dropdown>
  ) : (
    content
  );
}

export default function FolderTree({
  folders,
  selectedId,
  selectedGroupKey,
  onSelect,
  canManage = false,
  showManagedFolders = false,
  loading = false,
  maxHeight,
  onCreateChild,
  onRename,
  onDelete,
  onGroupSelect,
}: {
  folders: FileFolderItem[];
  selectedId?: string;
  selectedGroupKey?: string;
  onSelect: (folderId?: string) => void;
  canManage?: boolean;
  showManagedFolders?: boolean;
  loading?: boolean;
  rootTitle?: string;
  maxHeight?: number;
  onCreateChild?: (parentId?: string) => void;
  onRename?: (folder: FileFolderItem) => void;
  onDelete?: (folder: FileFolderItem) => void;
  onGroupSelect?: (groupKey: string) => void;
}) {
  const folderNodes = useMemo(() => folders.filter(isFolderNode), [folders]);

  const partition = useMemo(() => {
    const byId = new Map(folderNodes.map((f) => [f.id, f]));
    const isCatalogRoot = (f: FileFolderItem) =>
      f.ownerType === 'system' && f.name === '系统分类' && (!f.parentId || f.parentId === '0');

    const rootCatalogIds = new Set(folderNodes.filter(isCatalogRoot).map((f) => f.id));
    const resolveTopDrawer = (folder: FileFolderItem): FileFolderItem => {
      let cur = folder;
      const seen = new Set<string>();
      while (cur.parentId && !seen.has(cur.id)) {
        seen.add(cur.id);
        if (rootCatalogIds.has(cur.parentId)) return cur;
        const parent = byId.get(cur.parentId);
        if (!parent || isCatalogRoot(parent)) return cur;
        cur = parent;
      }
      return cur;
    };

    const personal: FileFolderItem[] = [];
    const business: FileFolderItem[] = [];
    const managed: FileFolderItem[] = [];

    for (const folder of folderNodes) {
      if (isCatalogRoot(folder)) continue;
      if (folder.ownerType === 'user') {
        personal.push(folder);
        continue;
      }
      const top = resolveTopDrawer(folder);
      const topName = (top.name || '').trim();
      if (BUSINESS_DRAWER_SET.has(topName)) {
        business.push(folder);
      } else {
        managed.push(folder);
      }
    }

    const sortBusiness = (a: FileFolderItem, b: FileFolderItem) => {
      const ia = BUSINESS_DRAWER_ORDER.indexOf((a.name || '').trim());
      const ib = BUSINESS_DRAWER_ORDER.indexOf((b.name || '').trim());
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return (
        (a.depth || 0) - (b.depth || 0) ||
        (a.sortCode || 0) - (b.sortCode || 0) ||
        naturalCompareZh(a.name || '', b.name || '')
      );
    };

    business.sort(sortBusiness);
    return { personal, business, managed, byId, rootCatalogIds };
  }, [folderNodes]);

  const [expandedKeys, setExpandedKeys] = useState<Key[]>([GROUP_PERSONAL_KEY, GROUP_BUSINESS_KEY]);
  const [initializedExpansion, setInitializedExpansion] = useState(false);

  useEffect(() => {
    if (initializedExpansion || folderNodes.length === 0) return;
    const defaults: Key[] = [GROUP_PERSONAL_KEY, GROUP_BUSINESS_KEY];
    for (const f of partition.business) {
      if (!f.parentId || f.parentId === '0' || partition.rootCatalogIds.has(f.parentId)) {
        defaults.push(f.id);
      }
    }
    setExpandedKeys(defaults);
    setInitializedExpansion(true);
  }, [folderNodes.length, initializedExpansion, partition]);

  useEffect(() => {
    if (!selectedId) return;
    const node = partition.byId.get(selectedId);
    if (!node) return;
    const ancestors: Key[] = [];
    let cur: FileFolderItem | undefined = node;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (cur.parentId && partition.byId.has(cur.parentId)) {
        ancestors.push(cur.parentId);
      }
      cur = cur.parentId ? partition.byId.get(cur.parentId) : undefined;
    }
    if (partition.managed.some((f) => f.id === selectedId)) {
      ancestors.push(GROUP_MANAGED_KEY);
    } else if (partition.business.some((f) => f.id === selectedId)) {
      ancestors.push(GROUP_BUSINESS_KEY);
    } else if (partition.personal.some((f) => f.id === selectedId)) {
      ancestors.push(GROUP_PERSONAL_KEY);
    }
    if (ancestors.length > 0) {
      setExpandedKeys((prev) => Array.from(new Set([...prev, ...ancestors])));
    }
  }, [selectedId, partition]);

  const treeData = useMemo<TreeDataNode[]>(() => {
    const editable = (folder: FileFolderItem) => {
      if (canManage && folder.ownerType !== 'biz' && folder.ownerType !== 'system') return true;
      if (!canManage) return false;
      if (folder.ownerType === 'biz') return Boolean(folder.bizId);
      return /（[A-Za-z0-9_-]{2,32}）\s*$/.test(folder.name || '');
    };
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

    const buildNodes = (items: FileFolderItem[], parentKey: string, depth: number): TreeDataNode[] => {
      const inGroup = new Set(items.map((folder) => folder.id));
      const childrenOf = new Map<string, FileFolderItem[]>();
      items.forEach((folder) => {
        const key = folder.parentId && inGroup.has(folder.parentId) ? folder.parentId : parentKey;
        const list = childrenOf.get(key);
        if (list) list.push(folder);
        else childrenOf.set(key, [folder]);
      });
      const walk = (key: string, level: number): TreeDataNode[] =>
        (childrenOf.get(key) ?? [])
          .slice()
          .sort((a, b) => naturalCompareZh(a.name || '', b.name || ''))
          .map((folder) => {
          const childNodes = walk(folder.id, level + 1);
          const rawName = folder.name || UNNAMED_FOLDER;
          return {
            key: folder.id,
            title: (
              <FolderLabel
                folderName={rawName}
                displayName={resolveDisplayName(folder)}
                depth={level}
                archived={Boolean(folder.archivedAt)}
                menu={editable(folder) ? menuOf(folder) : undefined}
              />
            ),
            children: childNodes.length > 0 ? childNodes : undefined,
          };
        });
      return walk(parentKey, depth);
    };

    const groupNode = (
      key: string,
      label: string,
      items: FileFolderItem[],
      allowCreate: boolean,
    ): TreeDataNode | null => {
      if (items.length === 0 && !allowCreate) return null;
      const labelNode = (
        <span style={ROOT_LABEL_STYLE}>
          <FolderOutlined style={FOLDER_ICON_STYLE} />
          {label}
        </span>
      );
      return {
        key,
        title:
          canManage && allowCreate ? (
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
              {labelNode}
            </Dropdown>
          ) : (
            labelNode
          ),
        children: buildNodes(items, '__group_root_' + key, 2),
      };
    };

    return [
      groupNode(GROUP_PERSONAL_KEY, '我的文件', partition.personal, canManage),
      groupNode(GROUP_BUSINESS_KEY, '教学资料库', partition.business, false),
      showManagedFolders
        ? groupNode(GROUP_MANAGED_KEY, '系统托管资源', partition.managed, false)
        : null,
    ].filter((node): node is TreeDataNode => node !== null);
  }, [partition, canManage, showManagedFolders, onCreateChild, onRename, onDelete]);

  if (loading) {
    return (
      <div style={{ padding: '24px 0', textAlign: 'center' }}>
        <Spin />
      </div>
    );
  }

  return (
    <div>
      <div style={{ maxHeight, overflowY: maxHeight ? 'auto' : undefined, minWidth: 0 }}>
        <ConfigProvider theme={TREE_THEME}>
          <Tree
            blockNode
            expandedKeys={expandedKeys}
            onExpand={(keys) => setExpandedKeys(keys)}
            treeData={treeData}
            selectedKeys={selectedId ? [selectedId] : selectedGroupKey ? [selectedGroupKey] : []}
            onSelect={(keys) => {
              if (keys.length === 0) return;
              const key = String(keys[0]);
              if (key === GROUP_PERSONAL_KEY) {
                const personalRoot = partition.personal.find((f) => !f.parentId || f.parentId === '0');
                if (personalRoot) {
                  onSelect(personalRoot.id);
                  return;
                }
              }
              if (key.startsWith('__group_')) {
                onGroupSelect?.(key);
                return;
              }
              onSelect(key);
            }}
            style={{ background: 'transparent', fontSize: 13 }}
          />
        </ConfigProvider>
      </div>
      {folderNodes.length === 0 && (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
              {canManage ? '还没有目录，右键分组可新建' : '还没有目录'}
            </span>
          }
          style={{ margin: '8px 0' }}
        />
      )}
    </div>
  );
}
