import { appMessage as message } from '../utils/antdFeedback';
// 统一文件选择器：支持从文件库选择（已无感挂载 OSS 对象）与本地上传（自动分片）。
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Checkbox, Empty, Input, Modal, Progress, Space, Table, Tabs, Tag, Upload } from 'antd';
import { InboxOutlined, SearchOutlined } from '@ant-design/icons';
import FolderTree from './FolderTree';
import TableScrollRegion from './TableScrollRegion';
import {
  listFolders,
  listPickerFiles,
  uploadFileSmart,
  type FileFolderItem,
  type FileItem,
} from '../api/file';
import { useIsMobile } from '../hooks/useIsMobile';

export interface FilePickerModalProps {
  open: boolean;
  title?: string;
  multiple?: boolean;
  accept?: string;
  defaultTab?: 'library' | 'upload';
  folderId?: string;
  publicRead?: boolean;
  uploadOptions?: Record<string, unknown>;
  uploadExtraSlot?: ReactNode;
  onCancel: () => void;
  onOk: (ids: string[], files: FileItem[]) => void;
}

function sizeText(bytes?: number): string {
  const size = Number(bytes);
  if (bytes === undefined || bytes === null || !Number.isFinite(size)) return '—';
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB';
  return (size / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

function fileType(name?: string): string {
  const raw = name || '';
  const ext = raw.split('.').pop() || '';
  return ext && ext !== raw ? ext.toUpperCase() : '—';
}

function acceptFilter(accept?: string): (name?: string, mime?: string) => boolean {
  const tokens = (accept || '')
    .split(',')
    .map((item) => item.trim().toLowerCase().replace(/^\./, ''))
    .filter(Boolean);
  if (!tokens.length) return () => true;
  return (name, mime) => {
    const ext = ((name || '').split('.').pop() || '').toLowerCase();
    const m = (mime || '').toLowerCase();
    return tokens.some((token) =>
      token.endsWith('/*') ? m.startsWith(token.slice(0, -1)) : token === ext || token === m,
    );
  };
}

export default function FilePickerModal({
  open,
  title = '选择文件',
  multiple = true,
  accept,
  defaultTab = 'library',
  folderId: initialFolderId,
  publicRead,
  uploadOptions,
  uploadExtraSlot,
  onCancel,
  onOk,
}: FilePickerModalProps) {
  const isMobile = useIsMobile();
  const seqRef = useRef(0);
  const [activeTab, setActiveTab] = useState<'library' | 'upload'>(defaultTab);
  const [folders, setFolders] = useState<FileFolderItem[]>([]);
  const [foldersLoading, setFoldersLoading] = useState(false);
  const [folderId, setFolderId] = useState<string | undefined>(initialFolderId);
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [rows, setRows] = useState<FileItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Map<string, FileItem>>(new Map());

  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadedFiles, setUploadedFiles] = useState<FileItem[]>([]);

  useEffect(() => {
    if (open) {
      setActiveTab(defaultTab);
      setFolderId(initialFolderId);
      return;
    }
    setFolderId(undefined);
    setKeywordInput('');
    setKeyword('');
    setPage(1);
    setSelected(new Map());
    setUploading(false);
    setUploadPercent(0);
    setUploadedFiles([]);
  }, [open, defaultTab, initialFolderId]);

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

  const loadLibrary = useCallback(async () => {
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
    if (!open || activeTab !== 'library') return;
    void loadLibrary();
  }, [open, activeTab, loadLibrary]);

  const matches = useMemo(() => acceptFilter(accept), [accept]);
  const visibleRows = useMemo(() => rows.filter((r) => matches(r.originalName, r.mimeType)), [rows, matches]);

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

  const handleLocalUpload = async (file: File) => {
    setUploading(true);
    setUploadPercent(0);
    try {
      const uploaded = await uploadFileSmart(file, {
        folderId: folderId || initialFolderId,
        publicRead,
        options: uploadOptions,
        onProgress: (p) => setUploadPercent(p),
      });
      setUploadedFiles((prev) => (multiple ? [...prev, uploaded] : [uploaded]));
      if (!multiple) {
        onOk([uploaded.id], [uploaded]);
        return;
      }
      message.success(`已上传：${uploaded.originalName || file.name}`);
    } catch (error) {
      message.error((error as Error).message || '上传失败');
    } finally {
      setUploading(false);
    }
  };

  const submit = () => {
    if (activeTab === 'upload') {
      if (!uploadedFiles.length) return;
      onOk(
        uploadedFiles.map((f) => f.id),
        uploadedFiles,
      );
      return;
    }
    const files = Array.from(selected.values());
    if (!files.length) return;
    onOk(
      files.map((file) => file.id),
      files,
    );
  };

  const okDisabled = activeTab === 'upload' ? uploadedFiles.length === 0 : selected.size === 0;

  return (
    <Modal
      title={title}
      open={open}
      width="min(980px, 96vw)"
      okText="确定"
      cancelText="取消"
      okButtonProps={{ disabled: okDisabled }}
      onOk={submit}
      onCancel={onCancel}
      destroyOnHidden
    >
      <Tabs
        activeKey={activeTab}
        onChange={(k) => setActiveTab(k as 'library' | 'upload')}
        items={[
          {
            key: 'library',
            label: '从文件库选择',
            children: (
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
                    maxHeight={isMobile ? 180 : 400}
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
                    placeholder="搜索文件名"
                    value={keywordInput}
                    onChange={(event) => setKeywordInput(event.target.value)}
                    style={{ marginBottom: 8 }}
                  />
                  <TableScrollRegion label="文件库文件">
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
                      scroll={{ x: 520, y: 310 }}
                      locale={{
                        emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无符合条件的文件" />,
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
                          render: (_: unknown, row: FileItem) => <Tag>{fileType(row.originalName)}</Tag>,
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
                </div>
              </div>
            ),
          },
          {
            key: 'upload',
            label: '本地上传',
            children: (
              <div style={{ padding: '8px 0' }}>
                {uploadExtraSlot ? <div style={{ marginBottom: 12 }}>{uploadExtraSlot}</div> : null}
                <Upload.Dragger
                  accept={accept}
                  multiple={multiple}
                  showUploadList={false}
                  disabled={uploading}
                  beforeUpload={(file) => {
                    void handleLocalUpload(file as File);
                    return false;
                  }}
                >
                  <p className="ant-upload-drag-icon">
                    <InboxOutlined />
                  </p>
                  <p className="ant-upload-text">点击或拖拽文件到此区域上传</p>
                  <p className="ant-upload-hint">视频及大于 20MB 的文件自动启用分片断点续传</p>
                </Upload.Dragger>
                {uploading ? (
                  <div style={{ marginTop: 12 }}>
                    <Progress percent={uploadPercent} status="active" />
                  </div>
                ) : null}
                {uploadedFiles.length > 0 ? (
                  <div style={{ marginTop: 12, fontSize: 12 }}>
                    <Space wrap>
                      {uploadedFiles.map((f) => (
                        <Tag key={f.id} color="green">
                          {f.originalName}
                        </Tag>
                      ))}
                    </Space>
                  </div>
                ) : null}
              </div>
            ),
          },
        ]}
      />
    </Modal>
  );
}
