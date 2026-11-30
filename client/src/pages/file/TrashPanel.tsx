/** 文件回收站抽屉：列出已删除文件，可还原或彻底删除 */
import { useCallback, useEffect, useState } from 'react';
import { Drawer, Empty, message, Popconfirm, Space, Table } from 'antd';
import LinkAction from '../../components/LinkAction';
import { listTrashPage, purgeFile, restoreFile } from '../../api/file';
import type { FileItem } from '../../api/file';
import { can, loadAuthorities } from '../../auth/permissions';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import { TABLE_COMPONENTS } from '../repo/table';

const PAGE_SIZE = 20;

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
  const [authorities, setAuthorities] = useState<string[]>([]);

  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
  }, []);

  const canRestore = can(authorities, PERMISSION_CODES.fileRestore);

  const load = useCallback(async (target: number) => {
    setLoading(true);
    try {
      const res = await listTrashPage({ current: target, pageSize: PAGE_SIZE });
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
  }, []);

  useEffect(() => {
    if (open) void load(1);
  }, [open, load]);

  const afterMutate = async (target: number) => {
    await load(rows.length === 1 && target > 1 ? target - 1 : target);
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

  return (
    <Drawer title="文件回收站" open={open} onClose={onClose} size="min(720px, 96vw)" destroyOnHidden>
      <Table<FileItem>
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={rows}
        components={TABLE_COMPONENTS}
        locale={{ emptyText: <Empty description="回收站是空的" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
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
