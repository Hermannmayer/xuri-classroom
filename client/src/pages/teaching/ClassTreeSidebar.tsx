// 班级管理左侧树形侧栏（桌面端 Tree，移动端卡片列表）。
import { ConfigProvider, Empty, Input, Spin, Tree } from 'antd';
import type { TreeDataNode } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import LeftRail, { RAIL_TREE_INDENT, RailSection } from '../../components/LeftRail';
import type { ClassNode } from './classTreeHelpers';

export interface ClassTreeSidebarProps {
  isMobile: boolean;
  selectedId?: string;
  setSelectedId: (id: string) => void;
  keyword: string;
  setKeyword: (val: string) => void;
  treeLoading: boolean;
  treeLength: number;
  visibleTreeLength: number;
  mobileClassList: { node: ClassNode; depth: number }[];
  treeData: TreeDataNode[];
  expandedKeys: string[];
  setExpandedKeys: (keys: string[]) => void;
}

export function ClassTreeSidebar(props: ClassTreeSidebarProps) {
  const {
    isMobile,
    selectedId,
    setSelectedId,
    keyword,
    setKeyword,
    treeLoading,
    treeLength,
    visibleTreeLength,
    mobileClassList,
    treeData,
    expandedKeys,
    setExpandedKeys,
  } = props;

  return (
    <LeftRail
      mobile={isMobile}
      storageKey="teaching-classes"
      width="clamp(288px, 23vw, 360px)"
      minWidth={250}
      maxWidth={480}
      style={{
        display: isMobile && selectedId ? 'none' : 'flex',
      }}
    >
      <RailSection title="我的班级">
        <Input
          allowClear
          size="small"
          aria-label="搜索班级名称"
          placeholder="搜索班级名称"
          prefix={<SearchOutlined style={{ color: 'var(--bp-text-soft)' }} />}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          style={{ marginBottom: 8 }}
        />

        <div style={{ minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}>
          {treeLoading && treeLength === 0 ? (
            <div style={{ padding: '24px 0', textAlign: 'center' }}>
              <Spin />
            </div>
          ) : visibleTreeLength === 0 ? (
            <div style={{ padding: '16px 4px' }}>
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
                    {treeLength > 0 ? '没有匹配的班级' : '还没有可管理的班级，请联系管理员分配'}
                  </span>
                }
              />
            </div>
          ) : isMobile ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {mobileClassList.map(({ node, depth }) =>
                node.classKind === 'group' ? (
                  <div
                    key={node.id}
                    style={{
                      marginTop: depth ? 6 : 0,
                      paddingLeft: depth * 8,
                      fontSize: 11,
                      letterSpacing: '0.12em',
                      color: 'var(--bp-text-soft)',
                    }}
                  >
                    {node.name}
                  </div>
                ) : (
                  <button
                    key={node.id}
                    type="button"
                    className={`sk-class-card${selectedId === node.id ? ' is-active' : ''}`}
                    style={{ marginLeft: depth * 8, width: `calc(100% - ${depth * 8}px)` }}
                    onClick={() => {
                      if (node.accessible !== false) setSelectedId(node.id);
                    }}
                  >
                    <span
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        width: '100%',
                      }}
                    >
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 14,
                          fontWeight: 600,
                          textAlign: 'left',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {node.name}
                      </span>
                      <span style={{ color: 'var(--bp-text-soft)', flex: '0 0 auto' }}>›</span>
                    </span>
                    <span
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        fontSize: 11,
                        color: 'var(--bp-text-soft)',
                      }}
                    >
                      <span>{node.memberCount ?? 0} 人</span>
                      {node.allowRegister && (
                        <span style={{ color: 'var(--bp-orange)' }}>开放注册</span>
                      )}
                    </span>
                  </button>
                ),
              )}
            </div>
          ) : (
            <ConfigProvider theme={{ components: { Tree: { indentSize: RAIL_TREE_INDENT } } }}>
              <Tree
                blockNode
                style={{ background: 'transparent', fontSize: 13 }}
                treeData={treeData}
                expandedKeys={expandedKeys}
                onExpand={(keys) => setExpandedKeys(keys.map(String))}
                selectedKeys={selectedId ? [selectedId] : []}
                onSelect={(keys) => {
                  if (keys.length > 0) setSelectedId(String(keys[0]));
                }}
              />
            </ConfigProvider>
          )}
        </div>
      </RailSection>
    </LeftRail>
  );
}
