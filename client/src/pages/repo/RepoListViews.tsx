// 题库列表的移动端卡片、桌面网格与桌面表格视图组件。
import { Button, Checkbox, Pagination, Popconfirm, Space, Spin, Table, Tag } from 'antd';
import { DatabaseOutlined } from '@ant-design/icons';
import type { Dispatch, SetStateAction, CSSProperties, ReactNode, RefObject } from 'react';
import LinkAction from '../../components/LinkAction';
import {
  GridCell,
  GridCellActions,
  GridCellMeta,
  GridCellTitle,
  ListGrid,
  MarqueeOverlay,
} from '../../components/ListGrid';
import TableScrollRegion from '../../components/TableScrollRegion';
import { pager, TABLE_COMPONENTS } from '../../components/DataTable';

export interface RepoListViewRow {
  id: string;
  name?: string;
  description?: string;
  mode?: string;
  tag?: string[];
  priority?: number;
  setting?: string;
  total?: number;
  repoQuestionTypes?: { questionType: string; total: number }[];
  shared?: boolean;
  category?: string;
  isPractice?: boolean;
  openStartAt?: string;
  openEndAt?: string;
  createByName?: string;
  createAt?: string;
  updateAt?: string;
}

const MODE_LABEL: Record<string, string> = {
  exam: '考试',
  survey: '问卷',
};

const NOWRAP: CSSProperties = { whiteSpace: 'nowrap' };

export function RepoListViews(props: {
  isMobile: boolean;
  viewMode: 'table' | 'grid';
  loading: boolean;
  rows: RepoListViewRow[];
  displayRows: RepoListViewRow[];
  emptyNode: ReactNode;
  selectable: boolean;
  pageAllSelected: boolean;
  selectedIds: string[];
  setSelectedIds: (ids: string[]) => void;
  togglePageSelection: () => void;
  toggleRowSelection: (id: string, next: boolean) => void;
  gridRef: RefObject<HTMLDivElement | null>;
  marqueeRect: Parameters<typeof MarqueeOverlay>[0]['rect'];
  canOpen: boolean;
  canReport: boolean;
  canExport: boolean;
  canPractice: boolean;
  canGrant: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  openRepo: (row: RepoListViewRow) => void;
  navigate: (to: string) => void;
  setExportTarget: (target: { id: string; name?: string; total?: number }) => void;
  openRandom: (row: RepoListViewRow) => void;
  hasPracticeProgress: (id: string) => boolean;
  startPractice: (row: RepoListViewRow, mode: 'full' | 'resume') => void;
  setGranting: (row: RepoListViewRow) => void;
  openRename: (row: RepoListViewRow) => void;
  remove: (row: RepoListViewRow) => Promise<void> | void;
  openStateOf: (row: RepoListViewRow) => string;
  formatAt: (value?: string) => string | undefined;
  page: number;
  pageSize: number;
  total: number;
  setPage: Dispatch<SetStateAction<number>>;
  setPageSize: Dispatch<SetStateAction<number>>;
  scrollX: number;
  actionWidth: number;
  sortOrderOf: (key: string) => 'ascend' | 'descend' | null;
  setSortKey: (key?: string) => void;
  setSortDesc: (desc: boolean) => void;
}) {
  const {
    isMobile,
    viewMode,
    loading,
    rows,
    displayRows,
    emptyNode,
    selectable,
    pageAllSelected,
    selectedIds,
    setSelectedIds,
    togglePageSelection,
    toggleRowSelection,
    gridRef,
    marqueeRect,
    canOpen,
    canReport,
    canExport,
    canPractice,
    canGrant,
    canUpdate,
    canDelete,
    openRepo,
    navigate,
    setExportTarget,
    openRandom,
    hasPracticeProgress,
    startPractice,
    setGranting,
    openRename,
    remove,
    openStateOf,
    formatAt,
    page,
    pageSize,
    total,
    setPage,
    setPageSize,
    scrollX,
    actionWidth,
    sortOrderOf,
    setSortKey,
    setSortDesc,
  } = props;

  if (isMobile) {
    return (
      <>
        <Spin spinning={loading}>
          {rows.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {rows.map((row) => (
                <div
                  key={row.id}
                  className="bp-card"
                  style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {selectable && (
                      <Checkbox
                        checked={selectedIds.includes(row.id)}
                        onChange={(e) => toggleRowSelection(row.id, e.target.checked)}
                      />
                    )}
                    {canOpen ? (
                      <LinkAction
                        style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14 }}
                        onClick={() => openRepo(row)}
                      >
                        {row.name || '(未命名题库)'}
                      </LinkAction>
                    ) : (
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14 }}>
                        {row.name || '(未命名题库)'}
                      </span>
                    )}
                    <Tag color={row.mode === 'exam' ? 'orange' : 'blue'}>
                      {row.mode ? MODE_LABEL[row.mode] ?? row.mode : '—'}
                    </Tag>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12, color: 'var(--bp-text-soft)' }}>
                    <span>{row.total ?? 0} 题</span>
                    <span>{row.category || '未分类'}</span>
                    <span>{openStateOf(row)}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {canOpen && (
                      <Button style={{ flex: 1, minWidth: 96, height: 38, paddingInline: 0, whiteSpace: 'nowrap' }} onClick={() => openRepo(row)}>
                        题目
                      </Button>
                    )}
                    {canReport && (
                      <Button style={{ flex: 1, minWidth: 96, height: 38, paddingInline: 0, whiteSpace: 'nowrap' }} onClick={() => navigate('/repo/' + row.id + '/report')}>
                        统计
                      </Button>
                    )}
                    {canExport && (
                      <Button
                        style={{ flex: 1, minWidth: 96, height: 38, paddingInline: 0, whiteSpace: 'nowrap' }}
                        onClick={() => setExportTarget({ id: row.id, name: row.name, total: row.total })}
                      >
                        导出
                      </Button>
                    )}
                    {canGrant && (
                      <Button style={{ flex: 1, minWidth: 96, height: 38, paddingInline: 0, whiteSpace: 'nowrap' }} onClick={() => setGranting(row)}>
                        授权
                      </Button>
                    )}
                    {canUpdate && (
                      <Button style={{ flex: 1, minWidth: 96, height: 38, paddingInline: 0, whiteSpace: 'nowrap' }} onClick={() => openRename(row)}>
                        编辑
                      </Button>
                    )}
                    {canDelete && (
                      <Popconfirm
                        title={`删除「${row.name || '未命名题库'}」？`}
                        description="题库里的题目会一起删除，且不可恢复。"
                        okText="删除"
                        cancelText="取消"
                        onConfirm={() => remove(row)}
                      >
                        <Button danger style={{ flex: 1, minWidth: 96, height: 38, paddingInline: 0, whiteSpace: 'nowrap' }}>
                          删除
                        </Button>
                      </Popconfirm>
                    )}
                  </div>
                  {canPractice && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Button
                        type="primary"
                        style={{ flex: '1 1 100px', height: 38, paddingInline: 0, whiteSpace: 'nowrap' }}
                        onClick={() => navigate('/repo/' + row.id + '/practice')}
                      >
                        开始练习
                      </Button>
                      <Button
                        style={{ flex: '1 1 100px', height: 38, paddingInline: 0, whiteSpace: 'nowrap' }}
                        onClick={() => openRandom(row)}
                      >
                        随机练习
                      </Button>
                      {hasPracticeProgress(row.id) && (
                        <Button
                          style={{ flex: '1 1 100px', height: 38, paddingInline: 0, whiteSpace: 'nowrap' }}
                          onClick={() => startPractice(row, 'resume')}
                        >
                          继续练习
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            emptyNode
          )}
        </Spin>
        {rows.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12 }}>
            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>共 {total} 个题库</span>
            {total > pageSize && (
              <Pagination
                simple
                current={page}
                pageSize={pageSize}
                total={total}
                onChange={(p, s) => {
                  setPage(p);
                  setPageSize(s);
                }}
              />
            )}
          </div>
        )}
      </>
    );
  }

  if (viewMode === 'grid') {
    return (
      <Spin spinning={loading}>
        {rows.length ? (
          <>
            {selectable && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <Checkbox
                  checked={pageAllSelected}
                  indeterminate={!pageAllSelected && selectedIds.length > 0}
                  onChange={() => togglePageSelection()}
                >
                  {pageAllSelected ? '取消全选' : '全选本页'}
                </Checkbox>
                <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
                  已选 {selectedIds.length} / 本页 {rows.length}
                </span>
              </div>
            )}
            <ListGrid containerRef={gridRef}>
              {displayRows.map((row) => (
                <GridCell
                  key={row.id}
                  marqueeId={row.id}
                  title={row.name}
                  selected={selectedIds.includes(row.id)}
                  selectable={selectable}
                  onSelectChange={(next) => toggleRowSelection(row.id, next)}
                  onClick={canOpen ? () => openRepo(row) : undefined}
                >
                  <GridCellTitle title={row.name}>{row.name || '(未命名题库)'}</GridCellTitle>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    <Tag color={row.mode === 'exam' ? 'orange' : 'blue'}>
                      {row.mode ? MODE_LABEL[row.mode] ?? row.mode : '—'}
                    </Tag>
                    {row.isPractice && <Tag>练习库</Tag>}
                    {row.shared && <Tag>共享</Tag>}
                  </div>
                  <GridCellMeta
                    items={[
                      { label: '题量', value: `${row.total ?? 0} 题` },
                      { label: '分类', value: row.category || '未分类' },
                      { label: '归属', value: row.createByName || '—' },
                      { label: '状态', value: openStateOf(row) },
                      { label: '更新时间', value: formatAt(row.updateAt || row.createAt) },
                    ]}
                  />
                  <GridCellActions>
                    <span
                      style={{ display: 'flex', flexWrap: 'wrap', gap: 10, width: '100%', fontSize: 12 }}
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      {canOpen && <LinkAction style={NOWRAP} onClick={() => openRepo(row)}>题目</LinkAction>}
                      {canReport && <LinkAction style={NOWRAP} onClick={() => navigate('/repo/' + row.id + '/report')}>统计</LinkAction>}
                      {canExport && (
                        <LinkAction style={NOWRAP} onClick={() => setExportTarget({ id: row.id, name: row.name, total: row.total })}>
                          导出
                        </LinkAction>
                      )}
                      {canPractice && <LinkAction style={NOWRAP} onClick={() => navigate('/repo/' + row.id + '/practice')}>开始练习</LinkAction>}
                      {canPractice && <LinkAction style={NOWRAP} onClick={() => openRandom(row)}>随机练习</LinkAction>}
                      {canPractice && hasPracticeProgress(row.id) && (
                        <LinkAction style={NOWRAP} onClick={() => startPractice(row, 'resume')}>继续练习</LinkAction>
                      )}
                      {canGrant && <LinkAction style={NOWRAP} onClick={() => setGranting(row)}>授权</LinkAction>}
                      {canUpdate && <LinkAction style={NOWRAP} onClick={() => openRename(row)}>编辑</LinkAction>}
                      {canDelete && (
                        <Popconfirm
                          title={`删除「${row.name || '未命名题库'}」？`}
                          description="题库里的题目会一起删除，且不可恢复。"
                          okText="删除"
                          cancelText="取消"
                          onConfirm={() => remove(row)}
                        >
                          <LinkAction style={{ ...NOWRAP, color: 'var(--bp-orange)' }}>删除</LinkAction>
                        </Popconfirm>
                      )}
                    </span>
                  </GridCellActions>
                </GridCell>
              ))}
              <MarqueeOverlay rect={marqueeRect} />
            </ListGrid>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12 }}>
              <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>共 {total} 个题库</span>
              <Pagination
                simple
                current={page}
                pageSize={pageSize}
                total={total}
                onChange={(p, s) => {
                  setPage(p);
                  setPageSize(s);
                }}
              />
            </div>
          </>
        ) : (
          emptyNode
        )}
      </Spin>
    );
  }

  return (
    <TableScrollRegion label="题库列表（可横向滚动）">
      <Table<RepoListViewRow>
        rowKey="id"
        rowSelection={
          canGrant || canUpdate
            ? { selectedRowKeys: selectedIds, onChange: (keys) => setSelectedIds(keys as string[]) }
            : undefined
        }
        onChange={(_pagination, _filters, sorter, extra) => {
          if (extra?.action !== 'sort') return;
          const single = Array.isArray(sorter) ? sorter[0] : sorter;
          const key = single && (single.field || single.columnKey) ? String(single.field ?? single.columnKey) : '';
          if (!single || !single.order || !key) {
            setSortKey(undefined);
            setSortDesc(false);
          } else {
            setSortKey(key);
            setSortDesc(single.order === 'descend');
          }
          setPage(1);
        }}
        size="middle"
        components={TABLE_COMPONENTS}
        loading={loading}
        dataSource={rows}
        scroll={{ x: scrollX }}
        locale={{ emptyText: emptyNode }}
        pagination={pager(page, pageSize, total, setPage, setPageSize, (n) => `共 ${n} 个题库`)}
        columns={[
          {
            title: '名称',
            dataIndex: 'name',
            sorter: true,
            sortOrder: sortOrderOf('name'),
            render: (_: unknown, row) => (
              <div>
                <Space size={6}>
                  <DatabaseOutlined style={{ color: 'var(--bp-text-soft)' }} />
                  {canOpen ? (
                    <LinkAction onClick={() => openRepo(row)}>{row.name || '(未命名题库)'}</LinkAction>
                  ) : (
                    <span>{row.name || '(未命名题库)'}</span>
                  )}
                </Space>
                {row.description && (
                  <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 2 }}>{row.description}</div>
                )}
              </div>
            ),
          },
          {
            title: '分类',
            dataIndex: 'category',
            width: 140,
            sorter: true,
            sortOrder: sortOrderOf('category'),
            render: (v) => v || '—',
          },
          {
            title: '类型',
            dataIndex: 'mode',
            width: 170,
            sorter: true,
            sortOrder: sortOrderOf('mode'),
            render: (mode, row) => (
              <Space size={4} wrap>
                <Tag color={mode === 'exam' ? 'orange' : 'blue'}>{mode ? MODE_LABEL[mode] ?? mode : '—'}</Tag>
                {row.isPractice && <Tag>练习库</Tag>}
                {row.shared && <Tag>共享</Tag>}
              </Space>
            ),
          },
          {
            title: '题量',
            dataIndex: 'total',
            width: 90,
            sorter: true,
            sortOrder: sortOrderOf('total'),
            render: (v) => `${v ?? 0} 题`,
          },
          {
            title: '标签',
            dataIndex: 'tag',
            width: 180,
            sorter: true,
            sortOrder: sortOrderOf('tag'),
            render: (_: unknown, row) =>
              row.tag?.length ? (
                <Space size={4} wrap>
                  {row.tag.map((t) => (
                    <Tag key={t}>{t}</Tag>
                  ))}
                </Space>
              ) : (
                '—'
              ),
          },
          ...(canOpen || canPractice || canExport || canGrant || canUpdate || canDelete
            ? [
                {
                  title: '操作',
                  width: actionWidth,
                  render: (_: unknown, row: RepoListViewRow) => (
                    <Space size={4}>
                      {canOpen && <LinkAction style={NOWRAP} onClick={() => openRepo(row)}>题目</LinkAction>}
                      {canReport && <LinkAction style={NOWRAP} onClick={() => navigate('/repo/' + row.id + '/report')}>统计</LinkAction>}
                      {canExport && (
                        <LinkAction style={NOWRAP} onClick={() => setExportTarget({ id: row.id, name: row.name, total: row.total })}>
                          导出
                        </LinkAction>
                      )}
                      {canPractice && <LinkAction style={NOWRAP} onClick={() => navigate('/repo/' + row.id + '/practice')}>开始练习</LinkAction>}
                      {canPractice && <LinkAction style={NOWRAP} onClick={() => openRandom(row)}>随机练习</LinkAction>}
                      {canPractice && hasPracticeProgress(row.id) && (
                        <LinkAction style={NOWRAP} onClick={() => startPractice(row, 'resume')}>继续练习</LinkAction>
                      )}
                      {canGrant && <LinkAction style={NOWRAP} onClick={() => setGranting(row)}>授权</LinkAction>}
                      {canUpdate && <LinkAction style={NOWRAP} onClick={() => openRename(row)}>编辑</LinkAction>}
                      {canDelete && (
                        <Popconfirm
                          title={`删除「${row.name || '未命名题库'}」？`}
                          description="题库里的题目会一起删除，且不可恢复。"
                          okText="删除"
                          cancelText="取消"
                          onConfirm={() => remove(row)}
                        >
                          <LinkAction style={{ ...NOWRAP, color: 'var(--bp-orange)' }}>删除</LinkAction>
                        </Popconfirm>
                      )}
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />
    </TableScrollRegion>
  );
}
