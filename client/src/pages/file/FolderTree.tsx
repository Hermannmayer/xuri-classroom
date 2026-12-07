// 文件目录树：把扁平的目录列表转成 antd Tree，只渲染目录节点，支持选中与右键新建子目录 / 重命名 / 删除
import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import { ConfigProvider, Dropdown, Empty, Spin, Tooltip, Tree } from 'antd';
import type { MenuProps, ThemeConfig, TreeDataNode } from 'antd';
import { FolderOutlined } from '@ant-design/icons';
import type { FileFolderItem } from '../../api/file';
import { RAIL_COUNT, RAIL_LABEL_TWO_LINES, RAIL_ROW, RAIL_TREE_INDENT } from '../../components/LeftRail';

const ROOT_KEY = '__folder_root__';

/** 考试目录末尾的短码：「考试名（V1rVWT）」，与后端 FileCatalogService 的命名格式一致；只认字母数字，别把正常的中文括号当短码 */
const SHORT_CODE_SUFFIX = /（([A-Za-z0-9_-]{2,32})）\s*$/;

/** 层级上限：第 1 层（系统分类）与第 2 层（考试附件等抽屉）加粗，更深的考试目录与自建目录降一档 */
const DRAWER_MAX_DEPTH = 2;

/** 节点标题容器：行内 flex，跟文件夹图标同一行，同时给折行的名称留出可用宽度 */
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

/** 名称块：栏窄时先压缩名称，名称最多两行 */
const LABEL_NAME_STYLE: CSSProperties = {
  flex: '0 1 auto',
  minWidth: 0,
};

/** 短码：跟在名称后同一行，自身不参与压缩，只有超过半行宽才自己省略 */
const LABEL_CODE_STYLE: CSSProperties = {
  flex: '0 0 auto',
  maxWidth: '55%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontFamily: 'ui-monospace, monospace',
};

const UNNAMED_FOLDER = '(未命名目录)';

/** 每层缩进走主题 token：antd 6 的 Tree 不再接受 indentSize prop，默认 24px 在 232px 栏里四层就没有名字空间 */
const TREE_THEME: ThemeConfig = { components: { Tree: { indentSize: RAIL_TREE_INDENT } } };

/**
 * 拆开目录名里的短码：主名照常显示，末尾「（短码）」降级成小号灰字。
 * 参数 folderName 是接口返回的完整目录名；返回 主名与短码（没有后缀时短码为空串）。
 */
function splitFolderName(folderName?: string): { name: string; code: string } {
  const full = (folderName ?? '').trim();
  const matched = SHORT_CODE_SUFFIX.exec(full);
  if (!matched) {
    return { name: full, code: '' };
  }
  const name = full.slice(0, matched.index).trim();
  return name ? { name, code: matched[1].trim() } : { name: full, code: '' };
}

/** 树只收目录节点：缺 id 或带文件字段的条目直接丢掉，目录层级里不会出现文件行 */
function isFolderNode(folder: FileFolderItem | null | undefined): folder is FileFolderItem {
  if (!folder || typeof folder.id !== 'string' || folder.id.length === 0) return false;
  return !('originalName' in folder);
}

/**
 * 目录节点名称：主名最多两行，末尾短码跟在同一行的小号灰字，完整名放悬停提示。
 * 参数 folderName 是完整目录名，depth 是树里的层级（抽屉层略重、考试目录略轻），menu 为空时不挂右键菜单。
 */
function FolderLabel({
  folderName,
  depth,
  archived = false,
  menu,
}: {
  folderName: string;
  depth: number;
  /** 业务对象已归档：整行降灰，提示只读 */
  archived?: boolean;
  menu?: MenuProps;
}) {
  const { name, code } = splitFolderName(folderName);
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
              color: archived ? 'var(--bp-text-faint, var(--bp-text-soft))' : drawerLevel ? 'var(--bp-text)' : 'var(--bp-text-soft)',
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
  onSelect,
  canManage = false,
  loading = false,
  rootTitle = '根目录',
  maxHeight,
  onCreateChild,
  onRename,
  onDelete,
  onGroupSelect,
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
  /** 点分组标题（我的文件 / 系统分类）时触发，用来切到该组的总览视图 */
  onGroupSelect?: (groupKey: string) => void;
}) {
  const folderNodes = useMemo(() => folders.filter(isFolderNode), [folders]);

  const treeKey = folderNodes.map((folder) => folder.id).join('|');

  const treeData = useMemo<TreeDataNode[]>(() => {
    const ids = new Set(folderNodes.map((folder) => folder.id));
    const children = new Map<string, FileFolderItem[]>();
    const sorted = [...folderNodes].sort(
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

    /** 业务归档/系统目录默认不给手动增删改；孤儿目录（业务对象已删）对管理员放行，后端二次校验 */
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

    // 两组并列，不再套「根目录 / 系统分类」两层空容器。
    // 关键：父目录在返回集里时要真的挂成子节点，否则子目录会被压平到组根上。
    const all = folderNodes;
    const personal = all.filter((folder) => folder.ownerType === 'user');
    const catalog = all.filter((folder) => folder.ownerType !== 'user');

    /** 在给定集合内递归成树：父不在集合里的当作本组顶层节点 */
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
        (childrenOf.get(key) ?? []).map((folder) => {
          const childNodes = walk(folder.id, level + 1);
          return {
            key: folder.id,
            title: (
              <FolderLabel
                folderName={folder.name || UNNAMED_FOLDER}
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

    /** 分组标题：可点击（进入该组的总览视图），右键可新建 */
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
      groupNode('__group_personal__', '我的文件', personal, canManage),
      groupNode('__group_catalog__', '系统分类', catalog, false),
    ].filter((node): node is TreeDataNode => node !== null);
  }, [folderNodes, canManage, rootTitle, onCreateChild, onRename, onDelete]);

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
            key={treeKey}
            blockNode
            defaultExpandAll
            treeData={treeData}
            selectedKeys={selectedId ? [selectedId] : []}
            onSelect={(keys) => {
              if (keys.length === 0) return;
              const key = String(keys[0]);
              // 点分组标题 = 看该组的「总览」：清空目录筛选，回到根级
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
