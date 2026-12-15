import { appMessage as message } from '../../utils/antdFeedback';
// 文件引用抽屉：列出文件被哪些考试 / 题库 / 答卷引用，并标出来源是否还在
import { useEffect, useState } from 'react';
import { Drawer, Empty, Table, Tag, Typography } from 'antd';
import { listFileRefs } from '../../api/file';
import type { FileRefItem } from '../../api/file';
import { TABLE_COMPONENTS } from '../../components/DataTable';

const OWNER_TAGS: Record<string, { text: string; color: string }> = {
  project: { text: '考试', color: 'blue' },
  repo: { text: '题库', color: 'geekblue' },
  answer: { text: '答卷', color: 'green' },
};

export default function RefDrawer({
  open,
  fileId,
  fileName,
  onClose,
}: {
  open: boolean;
  fileId?: string;
  fileName?: string;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<FileRefItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !fileId) {
      setRows([]);
      setLoading(false);
      return;
    }
    let alive = true;
    setRows([]);
    setLoading(true);
    listFileRefs(fileId)
      .then((res) => {
        if (alive) setRows(Array.isArray(res) ? res : []);
      })
      .catch((e) => {
        if (alive) message.error((e as Error).message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, fileId]);

  return (
    <Drawer title="被引用位置" open={open} onClose={onClose} size="min(720px, 96vw)" destroyOnHidden>
      <div style={{ marginBottom: 12 }}>
        {fileName ? (
          <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 2 }}>{fileName}</div>
        ) : null}
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          删除考试或答卷时，引用的文件会进回收站，不会被立刻物理删除。
        </Typography.Text>
      </div>
      <Table<FileRefItem>
        rowKey={(row) => row.ownerType + ':' + row.ownerId + ':' + (row.questionId ?? '')}
        size="small"
        loading={loading}
        dataSource={rows}
        components={TABLE_COMPONENTS}
        pagination={false}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="这个文件目前没有被任何考试、题库或答卷引用"
            />
          ),
        }}
        columns={[
          {
            title: '类型',
            dataIndex: 'ownerType',
            width: 90,
            render: (value: string) => {
              const tag = OWNER_TAGS[value];
              return tag ? <Tag color={tag.color}>{tag.text}</Tag> : <Tag>{value || '—'}</Tag>;
            },
          },
          {
            title: '名称',
            dataIndex: 'name',
            ellipsis: true,
            render: (value?: string) => value || '—',
          },
          {
            title: '题目',
            dataIndex: 'questionTitle',
            ellipsis: true,
            render: (value?: string) => value || '—',
          },
          {
            title: '状态',
            dataIndex: 'exists',
            width: 110,
            render: (value: boolean) => (
              <Tag color={value ? 'success' : 'error'}>{value ? '有效' : '来源已删除'}</Tag>
            ),
          },
        ]}
      />
    </Drawer>
  );
}
