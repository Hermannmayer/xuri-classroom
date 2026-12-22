// 统一资源选择器弹窗（支持题库、考试、问卷，带分类筛选、搜索、状态标签与分页，避免 200 条截断）。
import { useCallback, useEffect, useState } from 'react';
import { Button, Input, Modal, Select, Space, Table, Tag } from 'antd';
import { getWithPagination } from '../api';

export type ResourcePickerKind = 'repo' | 'exam' | 'survey';

export interface PickedResourceItem {
  id: string;
  name: string;
  category?: string;
  status?: number;
  mode?: string;
}

export interface ResourcePickerModalProps {
  open: boolean;
  kind: ResourcePickerKind;
  title?: string;
  multiple?: boolean;
  selectedIds?: string[];
  onCancel: () => void;
  onConfirm: (ids: string[], items: PickedResourceItem[]) => void;
}

export default function ResourcePickerModal({
  open,
  kind,
  title,
  multiple = false,
  selectedIds = [],
  onCancel,
  onConfirm,
}: ResourcePickerModalProps) {
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<PickedResourceItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState<string | undefined>(undefined);
  const [checkedIds, setCheckedIds] = useState<string[]>(selectedIds);
  const [itemMap, setItemMap] = useState<Record<string, PickedResourceItem>>({});

  useEffect(() => {
    if (open) {
      setCheckedIds(selectedIds);
      setPage(1);
    }
  }, [open, selectedIds]);

  const loadData = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    try {
      const url = kind === 'repo' ? '/api/repo/list' : '/api/project/list';
      const params: Record<string, unknown> = {
        current: page,
        pageSize,
        flat: true,
      };
      if (keyword.trim()) params.name = keyword.trim();
      if (category) params.category = category;
      if (kind === 'exam') params.mode = 'exam';
      if (kind === 'survey') params.mode = 'survey';

      const res = await getWithPagination<PickedResourceItem>(url, params) as unknown as {
        data?: PickedResourceItem[];
        list?: PickedResourceItem[];
        total?: number;
      };
      const rawList = Array.isArray(res?.data) ? res.data : Array.isArray(res?.list) ? res.list : [];
      const list = rawList.filter((item) => item && item.id && item.mode !== 'folder');
      setRows(list);
      setTotal(res?.total || list.length);
      setItemMap((prev) => {
        const next = { ...prev };
        for (const it of list) next[it.id] = it;
        return next;
      });
    } catch {
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [open, kind, page, pageSize, keyword, category]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const defaultTitle =
    kind === 'repo' ? '选择题库' : kind === 'exam' ? '选择试卷' : '选择问卷';

  const categories = Array.from(
    new Set(rows.map((r) => r.category).filter((c): c is string => Boolean(c && c.trim()))),
  );

  return (
    <Modal
      open={open}
      centered
      width="min(780px, 94vw)"
      title={title || defaultTitle}
      onCancel={onCancel}
      destroyOnHidden
      footer={
        <Space>
          <Button onClick={onCancel}>取消</Button>
          <Button
            type="primary"
            disabled={checkedIds.length === 0}
            onClick={() => {
              const items = checkedIds.map((id) => itemMap[id] || { id, name: id });
              onConfirm(checkedIds, items);
            }}
          >
            确认选择{multiple && checkedIds.length > 0 ? ` (${checkedIds.length})` : ''}
          </Button>
        </Space>
      }
    >
      <Space wrap style={{ width: '100%', marginBottom: 12 }}>
        <Input.Search
          allowClear
          placeholder="输入名称搜索"
          style={{ width: 'min(260px, 100%)', flex: '1 1 180px' }}
          value={keyword}
          onChange={(e) => {
            setKeyword(e.target.value);
            setPage(1);
          }}
        />
        <Select
          allowClear
          placeholder="按分类筛选"
          style={{ minWidth: 140 }}
          value={category}
          onChange={(v) => {
            setCategory(v);
            setPage(1);
          }}
          options={categories.map((c) => ({ label: c, value: c }))}
        />
      </Space>

      <Table<PickedResourceItem>
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={rows}
        scroll={{ x: 520 }}
        rowSelection={{
          type: multiple ? 'checkbox' : 'radio',
          selectedRowKeys: checkedIds,
          onChange: (keys) => setCheckedIds(keys.map(String)),
        }}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          onChange: (p, ps) => {
            setPage(p);
            setPageSize(ps);
          },
        }}
        columns={[
          { title: '名称', dataIndex: 'name', ellipsis: true },
          {
            title: '分类',
            dataIndex: 'category',
            width: 130,
            render: (v?: string) => (v ? <Tag>{v}</Tag> : '-'),
          },
          ...(kind !== 'repo'
            ? [
                {
                  title: '状态',
                  dataIndex: 'status',
                  width: 90,
                  render: (v?: number) =>
                    v === 1 ? <Tag color="success">已发布</Tag> : <Tag>未发布</Tag>,
                },
              ]
            : []),
        ]}
      />
    </Modal>
  );
}
