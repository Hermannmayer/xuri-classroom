/** 文件回收站抽屉：按进回收站时间筛选，列表与网格共用同一份选择，可单条或批量还原、彻底删除 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, DatePicker, Drawer, Empty, message, Pagination, Popconfirm, Space, Spin, Table, Tabs, Tag } from 'antd';
import type { Dayjs } from 'dayjs';
import LinkAction from '../../components/LinkAction';
import {
  GridCell,
  GridCellActions,
  GridCellMeta,
  GridCellTitle,
  ListGrid,
  MarqueeOverlay,
  useMarqueeSelection,
  useViewMode,
  ViewToggle,
} from '../../components/ListGrid';
import { useIsMobile } from '../../hooks/useIsMobile';
import {
  listFolderTrash,
  listTrashPage,
  purgeFile,
  purgeFiles,
  purgeFolder,
  restoreFile,
  restoreFiles,
  restoreFolder,
} from '../../api/file';
import type { FileFolderItem, FileItem, FolderTrashItem } from '../../api/file';
import { can, loadAuthorities } from '../../auth/permissions';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import { TABLE_COMPONENTS } from '../../components/DataTable';

const { RangePicker } = DatePicker;

const PAGE_SIZE = 20;

const RANGE_FORMAT = 'YYYY-MM-DD';

type DateRange = [Dayjs | null, Dayjs | null] | null;

function sizeText(bytes?: number | null): string {
  if (bytes === undefined || bytes === null || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

export default function TrashPanel({
  open,
  onClose,
  onChanged,
  folders,
}: {
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
  folders?: FileFolderItem[];
}) {
  const [rows, setRows] = useState<FileItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [actingId, setActingId] = useState<string>();
  const [batching, setBatching] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [range, setRange] = useState<DateRange>(null);
  const [tab, setTab] = useState<'file' | 'folder'>('file');
  const [folderRows, setFolderRows] = useState<FolderTrashItem[]>([]);
  const [folderLoading, setFolderLoading] = useState(false);
  const [folderActingId, setFolderActingId] = useState<string>();
  const [authorities, setAuthorities] = useState<string[]>([]);
  const [viewMode, setViewMode] = useViewMode('file-trash');
  const gridRef = useRef<HTMLDivElement | null>(null);
  const isMobile = useIsMobile();

  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
  }, []);

  const canRestore = can(authorities, PERMISSION_CODES.fileRestore);
  const canManage = can(authorities, PERMISSION_CODES.fileManage);
  const canFolder = can(authorities, PERMISSION_CODES.fileFolder);
  const showGrid = !isMobile && viewMode === 'grid';

  /** 原目录：回收站记录只有 folderId，用已加载的目录树换名字，查不到就显示「—」 */
  const folderNameOf = useCallback(
    (id?: string) => {
      if (!id || !folders) return '—';
      return folders.find((folder) => folder.id === id)?.name || '—';
    },
    [folders],
  );

  const toggleSelected = (id: string, checked: boolean) =>
    setSelected((prev) => (checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((item) => item !== id)));

  const marquee = useMarqueeSelection({
    containerRef: gridRef,
    enabled: showGrid && canRestore && rows.length > 0,
    onSelect: (ids, additive) => setSelected((prev) => (additive ? Array.from(new Set([...prev, ...ids])) : ids)),
  });

  const rangeQuery = useMemo(
    () => ({
      deletedFrom: range?.[0] ? range[0].format('YYYY-MM-DD 00:00:00') : undefined,
      deletedTo: range?.[1] ? range[1].format('YYYY-MM-DD 23:59:59') : undefined,
    }),
    [range],
  );

  const load = useCallback(
    async (target: number) => {
      setLoading(true);
      setSelected([]);
      try {
        const res = await listTrashPage({
          current: target,
          pageSize: PAGE_SIZE,
          ...rangeQuery,
          scope: canManage ? 'admin' : undefined,
        });
        setRows(Array.isArray(res?.list) ? res.list : []);
        setTotal(Number(res?.total ?? 0));
        setPage(target);
      } catch (e) {
        message.error((e as Error).message);
        setRows([]);
        setTotal(0);
      } finally {
        setLoading(false);
      }
    },
    [rangeQuery, canManage],
  );

  useEffect(() => {
    if (open) void load(1);
  }, [open, load]);

  const loadFoldersTrash = useCallback(async () => {
    setFolderLoading(true);
    try {
      const list = await listFolderTrash();
      setFolderRows(Array.isArray(list) ? list : []);
    } catch (e) {
      message.error((e as Error).message);
      setFolderRows([]);
    } finally {
      setFolderLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && canFolder && tab === 'folder') void loadFoldersTrash();
  }, [open, tab, canFolder, loadFoldersTrash]);

  const afterMutate = async (target: number, removed = 1) => {
    await load(removed >= rows.length && target > 1 ? target - 1 : target);
    onChanged?.();
  };

  const restore = async (row: FileItem) => {
    if (actingId) return;
    setActingId(row.id);
    try {
      await restoreFile(row.id);
      message.success('已还原');
      await afterMutate(page);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setActingId(undefined);
    }
  };

  const purge = async (row: FileItem) => {
    if (actingId) return;
    setActingId(row.id);
    try {
      await purgeFile(row.id);
      message.success('已彻底删除，无法恢复');
      await afterMutate(page);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setActingId(undefined);
    }
  };

  const batchRestore = async () => {
    if (batching || selected.length === 0) return;
    setBatching(true);
    try {
      const res = await restoreFiles(selected);
      if (res.failed > 0) {
        message.warning(`已还原 ${res.restored} 个，失败 ${res.failed} 个`);
      } else {
        message.success(`已还原 ${res.restored} 个`);
      }
      await afterMutate(page, res.restored);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBatching(false);
    }
  };

  const batchPurge = async () => {
    if (batching || selected.length === 0) return;
    setBatching(true);
    try {
      const res = await purgeFiles(selected);
      if (res.failed > 0) {
        message.warning(`已彻底删除 ${res.deleted} 个，失败 ${res.failed} 个（失败的还在回收站）`);
      } else {
        message.success(`已彻底删除 ${res.deleted} 个，无法恢复`);
      }
      await afterMutate(page, res.deleted);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBatching(false);
    }
  };

  const restoreFolderRow = async (row: FolderTrashItem) => {
    if (folderActingId) return;
    setFolderActingId(row.id);
    try {
      await restoreFolder(row.id);
      message.success('已还原目录');
      await Promise.all([loadFoldersTrash(), load(page)]);
      onChanged?.();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setFolderActingId(undefined);
    }
  };

  const purgeFolderRow = async (row: FolderTrashItem) => {
    if (folderActingId) return;
    setFolderActingId(row.id);
    try {
      await purgeFolder(row.id);
      message.success('已彻底删除目录，无法恢复');
      await Promise.all([loadFoldersTrash(), load(page)]);
      onChanged?.();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setFolderActingId(undefined);
    }
  };

  return (
    <Drawer title="回收站" open={open} onClose={onClose} size="min(720px, 96vw)" destroyOnHidden>
      <Tabs
        activeKey={tab}
        onChange={(key) => setTab(key === 'folder' ? 'folder' : 'file')}
        items={[
          { key: 'file', label: '文件' },
          ...(canFolder ? [{ key: 'folder', label: '目录' }] : []),
        ]}
      />
      {tab === 'file' && (
        <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <RangePicker
          allowClear
          allowEmpty={[true, true]}
          format={RANGE_FORMAT}
          placeholder={['删除起始日期', '删除截止日期']}
          style={{ width: 260 }}
          value={range}
          onChange={(dates) => setRange((dates ?? null) as DateRange)}
        />
        <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>按进回收站时间筛选，留空即全部</span>
        <div style={{ flex: 1 }} />
        {!isMobile && <ViewToggle value={viewMode} onChange={setViewMode} />}
      </div>

      {canRestore && selected.length > 0 && (
        <Space style={{ marginBottom: 12 }} wrap>
          <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>已选 {selected.length} 个</span>
          <Button size="small" loading={batching} onClick={() => void batchRestore()}>
            批量还原
          </Button>
          <Popconfirm
            title={`彻底删除选中的 ${selected.length} 个文件？`}
            description="彻底删除后不可恢复，磁盘上的文件与引用会一并清掉。"
            okText="彻底删除"
            okButtonProps={{ danger: true }}
            cancelText="取消"
            onConfirm={() => void batchPurge()}
          >
            <Button size="small" danger loading={batching}>
              批量彻底删除
            </Button>
          </Popconfirm>
          <LinkAction onClick={() => setSelected([])}>取消选择</LinkAction>
        </Space>
      )}

      {showGrid ? (
        <Spin spinning={loading}>
          {rows.length ? (
            <ListGrid containerRef={gridRef} minWidth={200}>
              <MarqueeOverlay rect={marquee.rect} />
              {rows.map((row) => (
                <GridCell
                  key={row.id}
                  title={row.originalName}
                  marqueeId={row.id}
                  selectable={canRestore}
                  selected={selected.includes(row.id)}
                  onSelectChange={(next) => toggleSelected(row.id, next)}
                >
                  <GridCellTitle title={row.originalName}>{row.originalName || '未命名'}</GridCellTitle>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    <Tag>{sizeText(row.fileSize)}</Tag>
                  </div>
                  <GridCellMeta
                    items={[
                      { label: '原目录', value: folderNameOf(row.folderId) },
                      { label: '删除时间', value: row.deletedAt || '—' },
                    ]}
                  />
                  {canRestore && (
                    <GridCellActions>
                      <span
                        style={{ display: 'flex', gap: 10, flexWrap: 'wrap', width: '100%', fontSize: 12 }}
                        onClick={(event) => event.stopPropagation()}
                        onKeyDown={(event) => event.stopPropagation()}
                      >
                        <LinkAction onClick={() => void restore(row)}>还原</LinkAction>
                        <Popconfirm
                          title="彻底删除后无法恢复，确认？"
                          okText="彻底删除"
                          okButtonProps={{ danger: true }}
                          cancelText="取消"
                          onConfirm={() => void purge(row)}
                        >
                          <LinkAction style={{ color: 'var(--bp-orange)' }}>彻底删除</LinkAction>
                        </Popconfirm>
                      </span>
                    </GridCellActions>
                  )}
                </GridCell>
              ))}
            </ListGrid>
          ) : (
            <Empty description="回收站是空的" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
            <Pagination
              current={page}
              pageSize={PAGE_SIZE}
              total={total}
              showSizeChanger={false}
              showTotal={(count) => `共 ${count} 个已删除文件`}
              onChange={(next) => void load(next)}
            />
          </div>
        </Spin>
      ) : (
      <Table<FileItem>
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={rows}
        components={TABLE_COMPONENTS}
        locale={{ emptyText: <Empty description="回收站是空的" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
        rowSelection={
          canRestore
            ? {
                selectedRowKeys: selected,
                onChange: (keys) => setSelected(keys as string[]),
              }
            : undefined
        }
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total,
          showSizeChanger: false,
          onChange: (p) => void load(p),
          showTotal: (t) => `共 ${t} 个已删除文件`,
        }}
        columns={[
          { title: '名称', dataIndex: 'originalName', render: (v: string) => v || '未命名' },
          { title: '大小', dataIndex: 'fileSize', width: 100, render: (v?: number | null) => sizeText(v) },
          {
            title: '原目录',
            key: 'folder',
            width: 140,
            ellipsis: true,
            render: (_: unknown, row: FileItem) => folderNameOf(row.folderId),
          },
          { title: '删除时间', dataIndex: 'deletedAt', width: 180, render: (v?: string) => v || '—' },
          ...(canRestore
            ? [
                {
                  title: '操作',
                  key: 'ops',
                  width: 150,
                  render: (_: unknown, row: FileItem) => (
                    <Space size={12} wrap={false} style={{ whiteSpace: 'nowrap' }}>
                      <LinkAction onClick={() => void restore(row)}>还原</LinkAction>
                      <Popconfirm
                        title="彻底删除后无法恢复，确认？"
                        okText="彻底删除"
                        okButtonProps={{ danger: true }}
                        cancelText="取消"
                        onConfirm={() => void purge(row)}
                      >
                        <LinkAction style={{ color: 'var(--bp-orange)' }}>彻底删除</LinkAction>
                      </Popconfirm>
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />
      )}
        </>
      )}
      {tab === 'folder' && canFolder && (
        <>
          <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 8 }}>
            目录删除时里面的文件同时进「文件」页；还原目录会连子目录一起恢复，文件需到「文件」页单独还原。
          </div>
          <Table<FolderTrashItem>
            rowKey="id"
            size="small"
            loading={folderLoading}
            dataSource={folderRows}
            components={TABLE_COMPONENTS}
            pagination={false}
            locale={{ emptyText: <Empty description="回收站里没有目录" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
            columns={[
              { title: '名称', dataIndex: 'name', render: (v?: string) => v || '未命名目录' },
              {
                title: '原位置',
                dataIndex: 'parentName',
                width: 140,
                ellipsis: true,
                render: (v?: string) => v || '根目录',
              },
              { title: '删除时间', dataIndex: 'deletedAt', width: 180, render: (v?: string) => v || '—' },
              {
                title: '文件数',
                dataIndex: 'fileCount',
                width: 90,
                render: (v?: number) => (Number(v) || 0) + ' 个',
              },
              {
                title: '操作',
                key: 'ops',
                width: 150,
                render: (_: unknown, row: FolderTrashItem) => (
                  <Space size={12} wrap={false} style={{ whiteSpace: 'nowrap' }}>
                    <LinkAction onClick={() => void restoreFolderRow(row)}>还原</LinkAction>
                    <Popconfirm
                      title={'彻底删除目录「' + (row.name || '未命名目录') + '」？'}
                      description="彻底删除后不可恢复，子目录及其中回收站内的文件会一并永久清掉。"
                      okText="彻底删除"
                      okButtonProps={{ danger: true }}
                      cancelText="取消"
                      onConfirm={() => void purgeFolderRow(row)}
                    >
                      <LinkAction style={{ color: 'var(--bp-orange)' }}>彻底删除</LinkAction>
                    </Popconfirm>
                  </Space>
                ),
              },
            ]}
          />
        </>
      )}
    </Drawer>
  );
}
