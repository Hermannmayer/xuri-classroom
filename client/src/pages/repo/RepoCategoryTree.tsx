import { appMessage as message, appModal } from '../../utils/antdFeedback';
// 题库左侧分类树：分类文件夹树 + 右键新建子分类/重命名/移动/删除，桌面可拖动调整层级，长名称两行折行不撑破栏目
import { useCallback, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Button, ConfigProvider, Dropdown, Empty, Input, Modal, Spin, Tree, TreeSelect } from 'antd';
import type { MenuProps, ThemeConfig, TreeDataNode } from 'antd';
import { DragOutlined, FolderAddOutlined, MoreOutlined, PlusOutlined } from '@ant-design/icons';
import { post } from '../../api';
import { RAIL_COUNT, RAIL_LABEL_TWO_LINES, RAIL_ROW, RAIL_TREE_INDENT, RailSection } from '../../components/LeftRail';

export interface RepoCategory {
  id?: string | null;
  name?: string;
  parentId?: string | null;
  path?: string;
  parentPath?: string;
  count?: number;
}

const ALL_KEY = '__all_repo_categories__';
const UNCATEGORIZED_KEY = '__uncategorized__';
const UNCATEGORIZED_LABEL = '未分类';
const ROOT_TARGET_LABEL = '根目录';
const NAME_MAX_LENGTH = 64;
const SEPARATOR = '/';

interface MoveOption {
  value: string;
  title: string;
  disabled?: boolean;
  children?: MoveOption[];
}

const TREE_THEME: ThemeConfig = { components: { Tree: { indentSize: RAIL_TREE_INDENT } } };

const TITLE_STYLE: CSSProperties = {
  display: 'inline-flex',
  maxWidth: '100%',
  minWidth: 0,
  verticalAlign: 'top',
};

const MORE_BUTTON_STYLE: CSSProperties = {
  flex: '0 0 auto',
  width: 18,
  minWidth: 18,
  height: 18,
  padding: 0,
  color: 'var(--bp-text-soft)',
};

/** 分类路径规范化：去首尾空格、反斜杠当 /、合并重复斜杠并去掉首尾斜杠 */
export function normalizeCategoryPath(value?: string): string {
  return (value || '')
    .trim()
    .replace(/\\/g, SEPARATOR)
    .replace(/\/{2,}/g, SEPARATOR)
    .replace(/^\/+|\/+$/g, '');
}

/** 直接上级路径：顶级分类返回空串 */
function parentPathOf(path: string): string {
  const normalized = normalizeCategoryPath(path);
  return normalized.includes(SEPARATOR) ? normalized.slice(0, normalized.lastIndexOf(SEPARATOR)) : '';
}

/** 直接下级分类：父路径传空拿到全部顶级分类，传「A/B」只拿到 A/B 下面一层 */
export function childCategoriesOf(list: RepoCategory[], parentPath?: string): RepoCategory[] {
  const base = normalizeCategoryPath(parentPath);
  const prefix = base ? `${base}${SEPARATOR}` : '';
  const seen = new Set<string>();
  const children: RepoCategory[] = [];
  for (const item of list) {
    const path = normalizeCategoryPath(item.path ?? item.name);
    if (!path || !path.startsWith(prefix) || seen.has(path)) continue;
    const rest = path.slice(prefix.length);
    if (!rest || rest.includes(SEPARATOR)) continue;
    seen.add(path);
    children.push({ ...item, path, parentPath: base, name: (item.name || rest).trim() });
  }
  return children.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh-CN'));
}

/** 面包屑：把当前分类路径拆成逐级可回跳的段落，名称优先用接口返回的分类名 */
export function categoryCrumbs(list: RepoCategory[], path?: string): { name: string; path: string }[] {
  const normalized = normalizeCategoryPath(path);
  if (!normalized) return [];
  const names = new Map<string, string>();
  for (const item of list) {
    const itemPath = normalizeCategoryPath(item.path ?? item.name);
    if (itemPath) names.set(itemPath, (item.name || '').trim());
  }
  const segments = normalized.split(SEPARATOR);
  return segments.map((segment, index) => {
    const segmentPath = segments.slice(0, index + 1).join(SEPARATOR);
    return { name: names.get(segmentPath) || segment, path: segmentPath };
  });
}

interface CategoryDialog {
  mode: 'create' | 'rename';
  path: string;
  parentId?: string;
}

/** 分类节点标题：名称最多两行，计数跟在右侧，触屏下额外给一个「更多」入口 */
function CategoryNodeTitle({ name, count, actions }: { name: string; count: number; actions?: ReactNode }) {
  return (
    <span style={TITLE_STYLE}>
      <span style={RAIL_ROW}>
        <span style={{ ...RAIL_LABEL_TWO_LINES, flex: '1 1 auto', fontSize: 13 }} title={name}>
          {name}
        </span>
        <span style={RAIL_COUNT}>{count}</span>
        {actions}
      </span>
    </span>
  );
}

/** 题库左侧分类树：分类列表由页面统一拉取，建/改名/删在这里调接口并通知页面刷新 */
export default function RepoCategoryTree({
  categories,
  loading = false,
  selectedPath,
  onSelect,
  onChanged,
  canCreate = false,
  showActions = false,
}: {
  categories: RepoCategory[];
  loading?: boolean;
  selectedPath?: string;
  onSelect: (path?: string) => void;
  onChanged?: () => void;
  canCreate?: boolean;
  showActions?: boolean;
}) {
  const [dialog, setDialog] = useState<CategoryDialog | null>(null);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [moveTarget, setMoveTarget] = useState<RepoCategory | null>(null);
  const [moveParent, setMoveParent] = useState('');
  const [moving, setMoving] = useState(false);
  const [rootDragOver, setRootDragOver] = useState(false);
  const draggingRef = useRef('');

  const selected = normalizeCategoryPath(selectedPath);

  const startCreate = useCallback((parent?: RepoCategory) => {
    const parentPath = normalizeCategoryPath(parent?.path ?? parent?.name);
    setDialog({ mode: 'create', path: parentPath, parentId: parent?.id ?? undefined });
    setName('');
  }, []);

  const startRename = useCallback((category: RepoCategory) => {
    const path = normalizeCategoryPath(category.path ?? category.name);
    const current = (category.name || '').trim();
    setDialog({ mode: 'rename', path });
    setName(current);
  }, []);

  const confirmDelete = useCallback(
    (category: RepoCategory) => {
      const path = normalizeCategoryPath(category.path ?? category.name);
      if (!path) return;
      appModal.confirm({
        title: `删除分类「${category.name || path}」？`,
        content: '子分类会一起删除；分类或子分类下还有题库时会被拒绝，请先移走题库。',
        okText: '删除',
        okButtonProps: { danger: true },
        cancelText: '取消',
        onOk: async () => {
          try {
            await post<void>('/api/repo/categories/delete', { path });
            message.success('已删除分类');
            if (selected === path || selected.startsWith(`${path}${SEPARATOR}`)) onSelect(undefined);
            onChanged?.();
          } catch (e) {
            message.error((e as Error).message);
          }
        },
      });
    },
    [selected, onSelect, onChanged],
  );

  const moveCategory = useCallback(
    async (path: string, newParentPath: string): Promise<boolean> => {
      const from = normalizeCategoryPath(path);
      if (!from) return false;
      const parentPath = normalizeCategoryPath(newParentPath);
      const name = from.split(SEPARATOR).pop() || '';
      const nextPath = parentPath ? `${parentPath}${SEPARATOR}${name}` : name;
      if (nextPath === from) return true;
      try {
        await post<void>('/api/repo/categories/move', { path: from, newParentPath: parentPath });
        message.success(`已移动到「${parentPath || ROOT_TARGET_LABEL}」`);
        if (selected === from) onSelect(nextPath);
        else if (selected.startsWith(`${from}${SEPARATOR}`)) onSelect(`${nextPath}${selected.slice(from.length)}`);
        onChanged?.();
        return true;
      } catch (e) {
        message.error((e as Error).message);
        return false;
      }
    },
    [selected, onSelect, onChanged],
  );

  const startMove = useCallback((category: RepoCategory) => {
    const path = normalizeCategoryPath(category.path ?? category.name);
    if (!path) return;
    setMoveParent(parentPathOf(path));
    setMoveTarget({ ...category, path });
  }, []);

  const allowDrop = useCallback(({ dragNode, dropNode }: { dragNode: { key: unknown }; dropNode: { key: unknown } }) => {
    const from = normalizeCategoryPath(String(dragNode?.key ?? ''));
    if (!from || from === ALL_KEY || from === UNCATEGORIZED_KEY) return false;
    const to = String(dropNode?.key ?? '');
    if (!to || to === UNCATEGORIZED_KEY) return false;
    if (to === ALL_KEY) return true;
    if (to === from) return false;
    return !to.startsWith(`${from}${SEPARATOR}`);
  }, []);

  const handleDrop = useCallback(
    (info: { node: { key: unknown }; dragNode: { key: unknown }; dropToGap: boolean }) => {
      const from = normalizeCategoryPath(String(info.dragNode?.key ?? ''));
      if (!from || from === ALL_KEY || from === UNCATEGORIZED_KEY) return;
      const key = String(info.node?.key ?? '');
      if (!key || key === UNCATEGORIZED_KEY) return;
      const target = key === ALL_KEY ? '' : info.dropToGap ? parentPathOf(key) : normalizeCategoryPath(key);
      if (target === parentPathOf(from)) return;
      void moveCategory(from, target);
    },
    [moveCategory],
  );

  const submitMove = async () => {
    const path = normalizeCategoryPath(moveTarget?.path ?? moveTarget?.name);
    if (!path || moving) return;
    if (parentPathOf(path) === normalizeCategoryPath(moveParent)) {
      message.info('已经在该分类下');
      return;
    }
    setMoving(true);
    try {
      if (await moveCategory(path, moveParent)) setMoveTarget(null);
    } finally {
      setMoving(false);
    }
  };

  const moveOptions = useMemo<MoveOption[]>(() => {
    const movedPath = normalizeCategoryPath(moveTarget?.path ?? moveTarget?.name);
    const build = (parentPath: string): MoveOption[] =>
      childCategoriesOf(categories, parentPath).map((child) => {
        const path = normalizeCategoryPath(child.path);
        if (movedPath && (path === movedPath || path.startsWith(`${movedPath}${SEPARATOR}`))) {
          return { value: path, title: `${child.name || path}（含自身，不可选）`, disabled: true };
        }
        const nested = build(path);
        return { value: path, title: child.name || path, children: nested.length > 0 ? nested : undefined };
      });
    return build('');
  }, [categories, moveTarget]);

  const built = useMemo(() => {
    const meta = new Map<string, RepoCategory>();
    const children = new Map<string, RepoCategory[]>();
    let uncategorizedCount = 0;

    for (const item of categories) {
      const path = normalizeCategoryPath(item.path ?? item.name);
      if (!path) {
        uncategorizedCount = item.count ?? 0;
        continue;
      }
      const lastSegment = path.split(SEPARATOR).pop() || '';
      const nodeName = (item.name || lastSegment).trim();
      const parentPath = normalizeCategoryPath(
        item.parentPath ?? (path.includes(SEPARATOR) ? path.slice(0, path.lastIndexOf(SEPARATOR)) : ''),
      );
      const node: RepoCategory = { ...item, name: nodeName, path, parentPath };
      meta.set(path, node);
      const bucket = children.get(parentPath) ?? [];
      if (!bucket.some((existing) => normalizeCategoryPath(existing.path) === path)) bucket.push(node);
      children.set(parentPath, bucket);
    }
    children.forEach((bucket) =>
      bucket.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh-CN')),
    );

    const menuOf = (category: RepoCategory): MenuProps => ({
      items: [
        { key: 'create', icon: <FolderAddOutlined />, label: '新建子分类' },
        { key: 'rename', label: '重命名' },
        { key: 'move', icon: <DragOutlined />, label: '移动到…' },
        { key: 'delete', label: '删除', danger: true },
      ],
      onClick: ({ key, domEvent }) => {
        domEvent.stopPropagation();
        if (key === 'create') startCreate(category);
        else if (key === 'rename') startRename(category);
        else if (key === 'move') startMove(category);
        else if (key === 'delete') confirmDelete(category);
      },
    });

    const build = (parentPath: string): TreeDataNode[] =>
      (children.get(parentPath) ?? []).map((category) => {
        const path = normalizeCategoryPath(category.path);
        const nested = children.get(path) ?? [];
        const menu = canCreate ? menuOf(category) : undefined;
        const label = (
          <CategoryNodeTitle
            name={category.name || '(未命名分类)'}
            count={category.count ?? 0}
            actions={
              menu && showActions ? (
                <Dropdown menu={menu} trigger={['click']} placement="bottomLeft">
                  <Button
                    type="text"
                    size="small"
                    icon={<MoreOutlined />}
                    title="分类操作"
                    aria-label={`分类操作：${category.name || path}`}
                    style={MORE_BUTTON_STYLE}
                    onClick={(event) => event.stopPropagation()}
                  />
                </Dropdown>
              ) : undefined
            }
          />
        );
        return {
          key: path,
          title: menu ? (
            <Dropdown menu={menu} trigger={['contextMenu']}>
              {label}
            </Dropdown>
          ) : (
            label
          ),
          children: nested.length > 0 ? build(path) : undefined,
        };
      });

    const roots = children.get('') ?? [];
    const totalCount = roots.reduce((sum, item) => sum + (item.count ?? 0), 0) + uncategorizedCount;
    const data = build('');
    if (uncategorizedCount > 0) {
      data.push({
        key: UNCATEGORIZED_KEY,
        selectable: false,
        title: <CategoryNodeTitle name={UNCATEGORIZED_LABEL} count={uncategorizedCount} />,
      });
    }
    const treeKey = categories.map((item) => normalizeCategoryPath(item.path ?? item.name)).join('|');
    return { data, meta, totalCount, treeKey };
  }, [categories, canCreate, showActions, startCreate, startRename, startMove, confirmDelete]);

  const submitDialog = async () => {
    if (!dialog || saving) return;
    const value = name.trim();
    if (!value) {
      message.warning('请填写分类名称');
      return;
    }
    if (value.includes(SEPARATOR)) {
      message.warning('分类名不能包含 /');
      return;
    }
    if (value.length > NAME_MAX_LENGTH) {
      message.warning(`分类名最多 ${NAME_MAX_LENGTH} 个字符`);
      return;
    }
    setSaving(true);
    try {
      if (dialog.mode === 'rename') {
        const path = normalizeCategoryPath(dialog.path);
        const parentPath = parentPathOf(path);
        const nextPath = parentPath ? `${parentPath}${SEPARATOR}${value}` : value;
        if (nextPath !== path) {
          await post<void>('/api/repo/categories/rename', { path, name: value });
          message.success('已重命名分类');
          if (selected === path) onSelect(nextPath);
          else if (selected.startsWith(`${path}${SEPARATOR}`))
            onSelect(`${nextPath}${selected.slice(path.length)}`);
          onChanged?.();
        }
      } else {
        const parentPath = normalizeCategoryPath(dialog.path);
        const nextPath = parentPath ? `${parentPath}${SEPARATOR}${value}` : value;
        if (categories.some((item) => normalizeCategoryPath(item.path ?? item.name) === nextPath)) {
          message.error('同一位置已有同名分类');
          return;
        }
        await post<void>('/api/repo/categories/create', {
          name: value,
          ...(dialog.parentId ? { parentId: dialog.parentId } : parentPath ? { parentPath } : {}),
        });
        message.success('已创建分类');
        onSelect(nextPath);
        onChanged?.();
      }
      setDialog(null);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <RailSection
      title="分类"
      action={
        canCreate && (
          <Button
            size="small"
            type="text"
            icon={<PlusOutlined />}
            onClick={() => startCreate(built.meta.get(selected))}
            title="新建文件夹"
            aria-label="新建文件夹"
          />
        )
      }
    >
      {loading ? (
        <div style={{ padding: '12px 0', textAlign: 'center' }}>
          <Spin />
        </div>
      ) : (
        <>
          {canCreate && !showActions && built.data.length > 0 && (
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 6 }}>
              拖动分类可调整层级，拖到空白处变成顶级分类
            </div>
          )}
          <div
            style={{
              minHeight: canCreate ? 56 : undefined,
              padding: 2,
              borderRadius: 4,
              border: rootDragOver ? '1px dashed var(--bp-blue)' : '1px dashed transparent',
            }}
            onDragOver={(event) => {
              if (!canCreate || !draggingRef.current) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              if (!rootDragOver) setRootDragOver(true);
            }}
            onDragLeave={() => setRootDragOver(false)}
            onDrop={(event) => {
              setRootDragOver(false);
              const from = draggingRef.current;
              draggingRef.current = '';
              if (!canCreate || !from) return;
              event.preventDefault();
              if (!parentPathOf(from)) return;
              void moveCategory(from, '');
            }}
          >
            <ConfigProvider theme={TREE_THEME}>
              <Tree
                key={built.treeKey}
                blockNode
                defaultExpandAll
                draggable={
                  canCreate
                    ? (node: TreeDataNode) => node.key !== ALL_KEY && node.key !== UNCATEGORIZED_KEY
                    : false
                }
                allowDrop={allowDrop}
                onDragStart={(info) => {
                  draggingRef.current = normalizeCategoryPath(String(info.node?.key ?? ''));
                }}
                onDragEnd={() => {
                  draggingRef.current = '';
                  setRootDragOver(false);
                }}
                onDrop={(info) => handleDrop(info)}
                treeData={[
                  { key: ALL_KEY, title: <CategoryNodeTitle name="全部分类" count={built.totalCount} /> },
                  ...built.data,
                ]}
                selectedKeys={[selected || ALL_KEY]}
                onSelect={(keys) => {
                  if (keys.length === 0) return;
                  const key = String(keys[0]);
                  if (key === ALL_KEY) {
                    onSelect(undefined);
                    return;
                  }
                  if (key === UNCATEGORIZED_KEY) return;
                  onSelect(key);
                }}
                style={{ background: 'transparent', fontSize: 13 }}
              />
            </ConfigProvider>
          </div>
          {built.data.length === 0 && (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
                  {canCreate ? '还没有分类，点右上角 + 新建' : '还没有分类'}
                </span>
              }
              style={{ margin: '8px 0' }}
            />
          )}
        </>
      )}

      <Modal
        title={dialog?.mode === 'rename' ? '重命名分类' : '新建分类文件夹'}
        open={Boolean(dialog)}
        onCancel={() => setDialog(null)}
        onOk={() => void submitDialog()}
        confirmLoading={saving}
        okText={dialog?.mode === 'rename' ? '保存' : '创建'}
        cancelText="取消"
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 8 }}>
          上级：{dialog?.mode === 'rename' ? parentPathOf(dialog.path) || '根目录' : dialog?.path || '根目录'}
        </div>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例如：安全生产"
          maxLength={NAME_MAX_LENGTH}
          onPressEnter={() => void submitDialog()}
        />
      </Modal>

      <Modal
        title={`移动分类「${moveTarget?.name ?? moveTarget?.path ?? ''}」`}
        open={Boolean(moveTarget)}
        onCancel={() => setMoveTarget(null)}
        onOk={() => void submitMove()}
        confirmLoading={moving}
        okText="移动"
        cancelText="取消"
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 10 }}>
          当前上级：
          {parentPathOf(normalizeCategoryPath(moveTarget?.path ?? moveTarget?.name)) || ROOT_TARGET_LABEL}
          ；选中的分类会成为它的上级，留空则变成顶级分类。
        </div>
        <TreeSelect
          style={{ width: '100%' }}
          value={moveParent || undefined}
          onChange={(value) => setMoveParent((value as string) || '')}
          treeData={moveOptions}
          placeholder={`${ROOT_TARGET_LABEL}（顶级分类）`}
          showSearch
          treeNodeFilterProp="title"
          treeDefaultExpandAll
          allowClear
          styles={{ popup: { root: { maxHeight: 320, overflow: 'auto' } } }}
        />
      </Modal>
    </RailSection>
  );
}
