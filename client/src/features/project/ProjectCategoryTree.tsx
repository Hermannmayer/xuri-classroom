import { appMessage as message } from '../../utils/antdFeedback';
// 考试/问卷左栏的「分类」分区：分类树筛选入口，节点名称最多两行不撑破栏目
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfigProvider, Empty, Spin, Tree } from 'antd';
import type { ThemeConfig, TreeDataNode } from 'antd';
import {
  RailSection,
  RAIL_COUNT,
  RAIL_LABEL_TWO_LINES,
  RAIL_ROW,
  RAIL_TREE_INDENT,
} from '../../components/LeftRail';
import { get } from '../../api';

interface CategoryCount {
  name?: string;
  count?: number;
}

const ALL_KEY = '__all_categories__';

const TREE_THEME: ThemeConfig = { components: { Tree: { indentSize: RAIL_TREE_INDENT } } };

export const UNCATEGORIZED = '__UNCATEGORIZED__';

/** 后端可能直接返回「未分类」/空串，统一归一成哨兵值，保证筛选参数正确 */
function categoryValue(name?: string): string {
  const raw = (name ?? '').trim();
  if (!raw || raw === UNCATEGORIZED || raw === '未分类') return UNCATEGORIZED;
  return raw;
}

function categoryLabel(value: string): string {
  return value === UNCATEGORIZED ? '未分类' : value;
}

/** 分类节点标题：名称最多两行，计数跟在名称右侧 */
function nodeTitle(name: string, count: number) {
  return (
    <span style={RAIL_ROW} title={name}>
      <span style={RAIL_LABEL_TWO_LINES}>{name}</span>
      <span style={RAIL_COUNT}>{count}</span>
    </span>
  );
}

/** 考试/问卷的「分类」树（和文件夹树是两个维度，互斥筛选） */
export default function ProjectCategoryTree({
  selectedCategory,
  onSelect,
  refreshToken = 0,
  mode,
}: {
  selectedCategory?: string;
  onSelect: (category?: string) => void;

  refreshToken?: number;

  mode?: 'exam' | 'survey';
}) {
  const [rows, setRows] = useState<CategoryCount[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const list = await get<CategoryCount[]>('/api/project/categories', mode ? { mode } : undefined);
      setRows(Array.isArray(list) ? list : []);
    } catch (e) {
      if (!silent) {
        message.error((e as Error).message || '读取分类失败');
        setRows([]);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const lastRefreshRef = useRef(0);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastRefreshRef.current < 1000) return;
      lastRefreshRef.current = now;
      void load(true);
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load]);

  const treeData = useMemo<TreeDataNode[]>(
    () => [
      { key: ALL_KEY, title: '全部分类' },
      ...rows.map((item) => {
        const value = categoryValue(item.name);
        return {
          key: value,
          title: nodeTitle(categoryLabel(value), item.count ?? 0),
        };
      }),
    ],
    [rows],
  );

  const handleSelect = (keys: React.Key[]) => {
    if (keys.length === 0) return;
    const key = String(keys[0]);
    if (key === ALL_KEY) {
      onSelect(undefined);
      return;
    }
    onSelect(key);
  };

  return (
    <RailSection title="分类">
      {loading ? (
        <div style={{ padding: '20px 0', textAlign: 'center' }}>
          <Spin />
        </div>
      ) : (
        <>
          <div style={{ maxHeight: 220, overflowY: 'auto' }}>
            <ConfigProvider theme={TREE_THEME}>
              <Tree
                key={refreshToken}
                className="sk-flat-tree"
                blockNode
                defaultExpandAll
                treeData={treeData}
                selectedKeys={[selectedCategory ?? ALL_KEY]}
                onSelect={handleSelect}
                style={{ background: 'transparent', fontSize: 13 }}
              />
            </ConfigProvider>
          </div>
          {rows.length === 0 && (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={<span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>还没有分类</span>}
              style={{ margin: '8px 0' }}
            />
          )}
        </>
      )}
    </RailSection>
  );
}
