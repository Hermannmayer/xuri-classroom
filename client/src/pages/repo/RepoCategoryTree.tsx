// 题库左侧分类树：分类文件夹树 + 右键新建子分类/重命名/删除，长名称两行折行不撑破栏目
import { useCallback, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Button, ConfigProvider, Dropdown, Empty, Input, Modal, Spin, Tree, message } from 'antd';
import type { MenuProps, ThemeConfig, TreeDataNode } from 'antd';
import { FolderAddOutlined, MoreOutlined, PlusOutlined } from '@ant-design/icons';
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
const NAME_MAX_LENGTH = 64;
const SEPARATOR = '/';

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
      Modal.confirm({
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
        { key: 'delete', label: '删除', danger: true },
      ],
      onClick: ({ key, domEvent }) => {
        domEvent.stopPropagation();
        if (key === 'create') startCreate(category);
        else if (key === 'rename') startRename(category);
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
  }, [categories, canCreate, showActions, startCreate, startRename, confirmDelete]);

  const parentOf = (path: string) => (path.includes(SEPARATOR) ? path.slice(0, path.lastIndexOf(SEPARATOR)) : '');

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
        const parentPath = parentOf(path);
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
          <ConfigProvider theme={TREE_THEME}>
            <Tree
              key={built.treeKey}
              blockNode
              defaultExpandAll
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
          上级：{dialog?.mode === 'rename' ? parentOf(dialog.path) || '根目录' : dialog?.path || '根目录'}
        </div>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例如：安全生产"
          maxLength={NAME_MAX_LENGTH}
          onPressEnter={() => void submitDialog()}
        />
      </Modal>
    </RailSection>
  );
}
