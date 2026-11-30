/** 文件回收站抽屉：按进回收站时间筛选，可单条或批量还原、彻底删除 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, DatePicker, Drawer, Empty, message, Popconfirm, Space, Table } from 'antd';
import type { Dayjs } from 'dayjs';
import LinkAction from '../../components/LinkAction';
import { listTrashPage, purgeFile, purgeFiles, restoreFile, restoreFiles } from '../../api/file';
import type { FileItem } from '../../api/file';
import { can, loadAuthorities } from '../../auth/permissions';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import { TABLE_COMPONENTS } from '../repo/table';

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
}: {
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const [rows, setRows] = useState<FileItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [actingId, setActingId] = useState<string>();
  const [batching, setBatching] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [range, setRange] = useState<DateRange>(null);
  const [authorities, setAuthorities] = useState<string[]>([]);

  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
  }, []);

  const canRestore = can(authorities, PERMISSION_CODES.fileRestore);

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
        const res = await listTrashPage({ current: target, pageSize: PAGE_SIZE, ...rangeQuery });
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
    [rangeQuery],
  );

  useEffect(() => {
    if (open) void load(1);
  }, [open, load]);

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

  return (
    <Drawer title="文件回收站" open={open} onClose={onClose} size="min(720px, 96vw)" destroyOnHidden>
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
    </Drawer>
  );
}
