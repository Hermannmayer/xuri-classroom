import { appMessage as message } from '../utils/antdFeedback';
// 文件库选择器：左侧目录树过滤、右侧分页表格勾选，供试卷资料题与富文本插入复用
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Checkbox, Empty, Input, Modal, Table, Tag } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import FolderTree from './FolderTree';
import TableScrollRegion from './TableScrollRegion';
import { listFolders, listPickerFiles } from '../api/file';
import type { FileFolderItem, FileItem } from '../api/file';
import { useIsMobile } from '../hooks/useIsMobile';

export interface FilePickerModalProps {
  open: boolean;
  multiple?: boolean;
  accept?: string;
  onCancel: () => void;
  onOk: (ids: string[], files: FileItem[]) => void;
}

function sizeText(bytes?: number): string {
  const size = Number(bytes);
  if (bytes === undefined || bytes === null || !Number.isFinite(size)) return '—';
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB';
  return (size / 1024 / 1024 / 1024).toFixed(1) + ' GB';
}

function fileType(file: FileItem): string {
  const name = file.originalName || '';
  const ext = name.split('.').pop() || '';
  return ext && ext !== name ? ext.toUpperCase() : '—';
}

function acceptFilter(accept?: string): (file: FileItem) => boolean {
  const tokens = (accept || '')
    .split(',')
    .map((item) => item.trim().toLowerCase().replace(/^\./, ''))
    .filter(Boolean);
  if (!tokens.length) return () => true;
  return (file) => {
    const ext = ((file.originalName || '').split('.').pop() || '').toLowerCase();
    const mime = (file.mimeType || '').toLowerCase();
    return tokens.some((token) =>
      token.endsWith('/*') ? mime.startsWith(token.slice(0, -1)) : token === ext || token === mime,
    );
  };
}

export default function FilePickerModal({
  open,
  multiple = true,
  accept,
  onCancel,
  onOk,
}: FilePickerModalProps) {
  const isMobile = useIsMobile();
  const seqRef = useRef(0);
  const [folders, setFolders] = useState<FileFolderItem[]>([]);
  const [foldersLoading, setFoldersLoading] = useState(false);
  const [folderId, setFolderId] = useState<string>();
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [rows, setRows] = useState<FileItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Map<string, FileItem>>(new Map());

  useEffect(() => {
    if (open) return;
    setFolderId(undefined);
    setKeywordInput('');
    setKeyword('');
    setPage(1);
    setSelected(new Map());
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setFoldersLoading(true);
    listFolders()
      .then((list) => {
        if (alive) setFolders(Array.isArray(list) ? list : []);
      })
      .catch((error: Error) => {
        if (alive) message.error(error.message);
      })
      .finally(() => {
        if (alive) setFoldersLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => {
      setKeyword(keywordInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [keywordInput, open]);

  const load = useCallback(async () => {
    seqRef.current += 1;
    const seq = seqRef.current;
    setLoading(true);
    try {
      const res = await listPickerFiles({
        keyword: keyword || undefined,
        folderId,
        current: page,
        pageSize,
      });
      if (seq !== seqRef.current) return;
      setRows(Array.isArray(res?.list) ? res.list : []);
      setTotal(Number(res?.total) || 0);
    } catch (error) {
      if (seq !== seqRef.current) return;
      setRows([]);
      setTotal(0);
      message.error((error as Error).message);
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [keyword, folderId, page, pageSize]);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load]);

  const matches = useMemo(() => acceptFilter(accept), [accept]);
  const visibleRows = useMemo(() => rows.filter(matches), [rows, matches]);

  const select = (row: FileItem, checked: boolean) => {
    setSelected((previous) => {
      const next = new Map(previous);
      if (!multiple) {
        if (checked) {
          next.clear();
          next.set(row.id, row);
        }
        return next;
      }
      if (checked) next.set(row.id, row);
      else next.delete(row.id);
      return next;
    });
  };

  const submit = () => {
    const files = Array.from(selected.values());
    if (!files.length) return;
    onOk(
      files.map((file) => file.id),
      files,
    );
  };

  const picked = Array.from(selected.values());
  const summary = multiple
    ? '已选 ' + picked.length + ' 个'
    : picked.length
      ? '已选：' + (picked[0].originalName || '(未命名)')
      : '未选择文件';

  return (
    <Modal
      title="从文件库选择"
      open={open}
      width="min(980px, 96vw)"
      okText="确定"
      cancelText="取消"
      okButtonProps={{ disabled: selected.size === 0 }}
      onOk={submit}
      onCancel={onCancel}
      destroyOnHidden
    >
      <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: 12 }}>
        <div
          style={{
            width: isMobile ? '100%' : 220,
            flexShrink: 0,
            paddingRight: isMobile ? 0 : 8,
            paddingBottom: isMobile ? 8 : 0,
            borderRight: isMobile ? 'none' : '1px solid var(--bp-line)',
            borderBottom: isMobile ? '1px solid var(--bp-line)' : 'none',
          }}
        >
          <FolderTree
            folders={folders}
            loading={foldersLoading}
            selectedId={folderId}
            rootTitle="全部文件"
            maxHeight={isMobile ? 180 : 420}
            onSelect={(next) => {
              setFolderId(next);
              setPage(1);
            }}
          />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="搜索文件名（前缀匹配）"
            value={keywordInput}
            onChange={(event) => setKeywordInput(event.target.value)}
            style={{ marginBottom: 8 }}
          />
          <TableScrollRegion label="文件库文件（可横向滚动）">
            <Table<FileItem>
              rowKey="id"
              size="small"
              loading={loading}
              dataSource={visibleRows}
              onRow={(row) => ({
                onClick: () => {
                  if (!multiple) select(row, true);
                },
                style: { cursor: multiple ? 'default' : 'pointer' },
              })}
              scroll={{ x: 520, y: 320 }}
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      accept
                        ? '没有符合类型的文件，换个目录或搜索试试'
                        : keyword
                          ? '没有匹配的文件'
                          : '这个目录还没有文件'
                    }
                  />
                ),
              }}
              pagination={{
                current: page,
                pageSize,
                total,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50],
                showTotal: (count) => '共 ' + count + ' 个文件',
                onChange: (nextPage, nextSize) => {
                  setPage(nextPage);
                  setPageSize(nextSize);
                },
              }}
              columns={[
                {
                  title: '',
                  width: 44,
                  render: (_: unknown, row: FileItem) => (
                    <Checkbox
                      checked={selected.has(row.id)}
                      onChange={(event) => select(row, event.target.checked)}
                    />
                  ),
                },
                {
                  title: '名称',
                  dataIndex: 'originalName',
                  ellipsis: true,
                  render: (value: string | undefined) => value || '(未命名)',
                },
                {
                  title: '大小',
                  dataIndex: 'fileSize',
                  width: 90,
                  render: (value?: number) => sizeText(value),
                },
                {
                  title: '类型',
                  key: 'type',
                  width: 80,
                  render: (_: unknown, row: FileItem) => <Tag>{fileType(row)}</Tag>,
                },
                {
                  title: '创建时间',
                  dataIndex: 'createAt',
                  width: 170,
                  render: (value?: string) => value || '—',
                },
              ]}
            />
          </TableScrollRegion>
          <div style={{ marginTop: 8, fontSize: 12, color: 'var(--bp-text-soft)' }}>{summary}</div>
        </div>
      </div>
    </Modal>
  );
}
