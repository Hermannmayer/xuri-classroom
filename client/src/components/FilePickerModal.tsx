import { appMessage as message } from '../utils/antdFeedback';
// 统一文件选择器：默认直进文件库，左侧目录树支持新建文件夹，顶部直传到当前目录并兼容网盘拖拽。
import { type DragEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Checkbox,
  Empty,
  Input,
  Modal,
  Progress,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Upload,
} from 'antd';
import { FolderAddOutlined, SearchOutlined, UploadOutlined } from '@ant-design/icons';
import FolderTree, { GROUP_BUSINESS_KEY, GROUP_MANAGED_KEY } from './FolderTree';
import TableScrollRegion from './TableScrollRegion';
import {
  createFolder,
  listFolders,
  listPickerFiles,
  uploadFileSmart,
  type FileFolderItem,
  type FileItem,
  type UploadProgressInfo,
} from '../api/file';
import { useIsMobile } from '../hooks/useIsMobile';
import { useUploadQueue } from '../contexts/UploadQueueContext';

export interface FilePickerModalProps {
  open: boolean;
  title?: string;
  multiple?: boolean;
  accept?: string;
  folderId?: string;
  contextKey?: string;
  defaultSort?: 'name_asc' | 'name_desc' | 'time_desc' | 'time_asc' | 'size_desc' | 'size_asc';
  publicRead?: boolean;
  uploadOptions?: Record<string, unknown>;
  uploadExtraSlot?: ReactNode;
  onCancel: () => void;
  onOk: (ids: string[], files: FileItem[]) => void;
}

type SortPreset = 'name_asc' | 'name_desc' | 'time_desc' | 'time_asc' | 'size_desc' | 'size_asc';

const SORT_OPTIONS: Array<{ label: string; value: SortPreset }> = [
  { label: '名称自然序 ↑', value: 'name_asc' },
  { label: '名称自然序 ↓', value: 'name_desc' },
  { label: '最新上传', value: 'time_desc' },
  { label: '最早上传', value: 'time_asc' },
  { label: '大小 ↓', value: 'size_desc' },
  { label: '大小 ↑', value: 'size_asc' },
];

function splitSort(preset: SortPreset): { sortField: 'name' | 'size' | 'createAt'; sortOrder: 'asc' | 'desc' } {
  switch (preset) {
    case 'name_asc': return { sortField: 'name', sortOrder: 'asc' };
    case 'name_desc': return { sortField: 'name', sortOrder: 'desc' };
    case 'time_asc': return { sortField: 'createAt', sortOrder: 'asc' };
    case 'size_desc': return { sortField: 'size', sortOrder: 'desc' };
    case 'size_asc': return { sortField: 'size', sortOrder: 'asc' };
    default: return { sortField: 'createAt', sortOrder: 'desc' };
  }
}

type QuickCategory = 'all' | 'video' | 'image' | 'doc' | 'other';

function sizeText(bytes?: number): string {
  const size = Number(bytes);
  if (bytes === undefined || bytes === null || !Number.isFinite(size)) return '—';
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB';
  return (size / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function fileType(name?: string): string {
  const raw = name || '';
  const ext = raw.split('.').pop() || '';
  return ext && ext !== raw ? ext.toUpperCase() : '—';
}

function detectCategory(name?: string, mime?: string): QuickCategory {
  const m = (mime || '').toLowerCase();
  const ext = ((name || '').split('.').pop() || '').toLowerCase();
  if (m.startsWith('video/') || ['mp4', 'mov', 'mkv', 'avi', 'webm', 'flv', 'm4v', 'wmv'].includes(ext)) {
    return 'video';
  }
  if (m.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'].includes(ext)) {
    return 'image';
  }
  if (['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'md'].includes(ext)) {
    return 'doc';
  }
  return 'other';
}

function matchesAccept(name?: string, mime?: string, accept?: string): boolean {
  const tokens = (accept || '')
    .split(',')
    .map((item) => item.trim().toLowerCase().replace(/^\./, ''))
    .filter(Boolean);
  if (!tokens.length) return true;
  const ext = ((name || '').split('.').pop() || '').toLowerCase();
  const m = (mime || '').toLowerCase();
  if (tokens.some((token) => (token.endsWith('/*') ? m.startsWith(token.slice(0, -1)) : token === ext || token === m))) {
    return true;
  }
  if (tokens.includes('video/*') && detectCategory(name, mime) === 'video') return true;
  if (tokens.includes('image/*') && detectCategory(name, mime) === 'image') return true;
  return false;
}

export default function FilePickerModal({
  open,
  title = '选择文件',
  multiple = true,
  accept,
  folderId: initialFolderId,
  contextKey = 'global',
  defaultSort,
  publicRead,
  uploadOptions,
  uploadExtraSlot,
  onCancel,
  onOk,
}: FilePickerModalProps) {
  const isMobile = useIsMobile();
  const seqRef = useRef(0);
  const storageDirKey = `xuri_file_picker_dir_${contextKey}`;
  const storageSortKey = `xuri_file_picker_sort_${contextKey}`;
  const resolvedDefaultSort: SortPreset =
    defaultSort || (accept?.toLowerCase().includes('video/') ? 'name_asc' : 'time_desc');
  const [folders, setFolders] = useState<FileFolderItem[]>([]);
  const [foldersLoading, setFoldersLoading] = useState(false);
  const [folderReady, setFolderReady] = useState(false);
  const [folderId, setFolderId] = useState<string | undefined>(initialFolderId);
  const [activeGroup, setActiveGroup] = useState<string | undefined>();
  const [sortPreset, setSortPreset] = useState<SortPreset>(() => {
    try {
      const saved = window.localStorage.getItem(storageSortKey) as SortPreset | null;
      if (saved && SORT_OPTIONS.some((o) => o.value === saved)) return saved;
    } catch {
      // 忽略存储异常
    }
    return resolvedDefaultSort;
  });
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [quickCat, setQuickCat] = useState<QuickCategory>('all');
  const [rows, setRows] = useState<FileItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Map<string, FileItem>>(new Map());
  const [draggingOver, setDraggingOver] = useState(false);

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);

  const { enqueueFiles } = useUploadQueue();
  const [uploadingName, setUploadingName] = useState('');
  const [progressInfo, setProgressInfo] = useState<UploadProgressInfo | null>(null);
  const openRef = useRef(open);
  const uploadAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    openRef.current = open;
    if (open) {
      setFolderReady(false);
      setActiveGroup(undefined);
      try {
        const saved = window.localStorage.getItem(storageSortKey) as SortPreset | null;
        setSortPreset(saved && SORT_OPTIONS.some((o) => o.value === saved) ? saved : resolvedDefaultSort);
      } catch {
        setSortPreset(resolvedDefaultSort);
      }
      return;
    }
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    setFolderId(undefined);
    setActiveGroup(undefined);
    setFolderReady(false);
    setKeywordInput('');
    setKeyword('');
    setQuickCat('all');
    setPage(1);
    setSelected(new Map());
    setUploadingName('');
    setProgressInfo(null);
    setDraggingOver(false);
  }, [open, storageSortKey, resolvedDefaultSort]);

  const personalRootId = useMemo(
    () => folders.find((f) => f.ownerType === 'user' && (!f.parentId || f.parentId === '0'))?.id,
    [folders],
  );

  const loadFolders = useCallback(async () => {
    setFoldersLoading(true);
    try {
      const list = await listFolders();
      const normalized = Array.isArray(list) ? list : [];
      setFolders(normalized);
      let nextId: string | undefined;
      if (initialFolderId && normalized.some((f) => f.id === initialFolderId)) {
        nextId = initialFolderId;
      } else {
        try {
          const remembered = window.localStorage.getItem(storageDirKey);
          if (remembered && normalized.some((f) => f.id === remembered)) {
            nextId = remembered;
          }
        } catch {
          // 忽略存储异常
        }
      }
      if (!nextId) {
        nextId = normalized.find((f) => f.ownerType === 'user' && (!f.parentId || f.parentId === '0'))?.id;
      }
      setFolderId(nextId);
      setActiveGroup(undefined);
    } catch (error) {
      message.error((error as Error).message);
    } finally {
      setFoldersLoading(false);
      setFolderReady(true);
    }
  }, [initialFolderId, storageDirKey]);

  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort();
      uploadAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadFolders();
  }, [open, loadFolders]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => {
      setKeyword(keywordInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [keywordInput, open]);

  const backendKind = useMemo(() => {
    if (accept) {
      const lower = accept.toLowerCase();
      if (lower.includes('image/')) return 'image';
      if (lower.includes('video/')) return 'video';
      return undefined;
    }
    if (quickCat === 'image') return 'image';
    if (quickCat === 'video') return 'video';
    if (quickCat === 'doc') return 'doc,sheet,slide,text';
    return undefined;
  }, [accept, quickCat]);

  const loadLibrary = useCallback(async () => {
    seqRef.current += 1;
    const seq = seqRef.current;
    if (activeGroup && !keyword) {
      setRows([]);
      setTotal(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { sortField, sortOrder } = splitSort(sortPreset);
      const res = await listPickerFiles({
        keyword: keyword || undefined,
        folderId: keyword ? undefined : folderId,
        kind: backendKind,
        publicOnly: publicRead ? true : undefined,
        directOnly: !folderId && !keyword,
        excludeManaged: true,
        sortField,
        sortOrder,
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
  }, [keyword, folderId, activeGroup, backendKind, publicRead, sortPreset, page, pageSize]);

  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort();
      uploadAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!open || !folderReady) return;
    void loadLibrary();
  }, [open, folderReady, loadLibrary]);

  const uploadTargetFolderId = folderId || personalRootId;

  const currentFolderName = useMemo(() => {
    if (!uploadTargetFolderId) return '我的文件';
    return folders.find((f) => f.id === uploadTargetFolderId)?.name || '当前目录';
  }, [uploadTargetFolderId, folders]);

  const visibleRows = useMemo(
    () =>
      rows.filter((r) => {
        if (!matchesAccept(r.originalName, r.mimeType, accept)) return false;
        if (quickCat !== 'all' && detectCategory(r.originalName, r.mimeType) !== quickCat) return false;
        return true;
      }),
    [rows, accept, quickCat],
  );

  const select = (row: FileItem, checked: boolean) => {
    setSelected((previous) => {
      const next = new Map(previous);
      if (!multiple) {
        next.clear();
        if (checked) next.set(row.id, row);
        return next;
      }
      if (checked) next.set(row.id, row);
      else next.delete(row.id);
      return next;
    });
  };

  const handleUploadFiles = async (fileList: File[]) => {
    if (!fileList.length) {
      message.warning('未获取到文件内容；如从网盘拖拽，请先同步到本地或点击「上传文件」');
      return;
    }
    const candidates = accept ? fileList.filter((f) => matchesAccept(f.name, f.type, accept)) : fileList;
    if (!candidates.length) {
      message.warning(`所选文件格式不符合要求（${accept}）`);
      return;
    }
    if (candidates.length > 0 && window.__XURI_UPLOAD_QUEUE__) {
      await enqueueFiles(
        candidates.map((file) => ({
          file,
          folderId: uploadTargetFolderId,
          source: 'file-picker' as const,
          sourceLabel: '文件选择器',
          uploadOptions: { publicRead, options: uploadOptions },
          onSuccess: (uploaded) => {
            if (!openRef.current) return;
            if (!multiple) {
              onOk([uploaded.id], [uploaded]);
              return;
            }
            setSelected((prev) => {
              const next = new Map(prev);
              next.set(uploaded.id, uploaded);
              return next;
            });
            void loadLibrary();
          },
        })),
      );
      message.info(`已加入全局传输中心（${candidates.length} 个文件），关闭窗口仍继续上传`);
      return;
    }
    for (const file of candidates) {
      setUploadingName(file.name);
      setProgressInfo({
        percent: 0,
        loadedBytes: 0,
        totalBytes: file.size,
        speedBytesPerSec: 0,
        elapsedSec: 0,
        etaSec: 0,
        phase: 'uploading',
      });
      const controller = new AbortController();
      uploadAbortRef.current = controller;
      try {
        const uploaded = await uploadFileSmart(file, {
          folderId: uploadTargetFolderId,
          publicRead,
          options: uploadOptions,
          signal: controller.signal,
          onProgressDetail: (info) => {
            if (openRef.current) setProgressInfo(info);
          },
        });
        if (!openRef.current) return;
        if (!multiple) {
          setUploadingName('');
          setProgressInfo(null);
          onOk([uploaded.id], [uploaded]);
          return;
        }
        setSelected((prev) => {
          const next = new Map(prev);
          next.set(uploaded.id, uploaded);
          return next;
        });
        message.success(`已上传：${uploaded.originalName || file.name}`);
      } catch (error) {
        if (controller.signal.aborted || !openRef.current) return;
        message.error((error as Error).message || `上传失败：${file.name}`);
      } finally {
        if (uploadAbortRef.current === controller) {
          uploadAbortRef.current = null;
        }
      }
    }
    if (!openRef.current) return;
    setUploadingName('');
    setProgressInfo(null);
    await loadLibrary();
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setDraggingOver(false);
    const files = Array.from(event.dataTransfer?.files || []);
    void handleUploadFiles(files);
  };

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    setCreatingFolder(true);
    try {
      const created = await createFolder({ name: trimmed, parentId: folderId });
      setNewFolderOpen(false);
      setNewFolderName('');
      await loadFolders();
      if (created?.id) setFolderId(created.id);
      message.success(`已新建文件夹「${trimmed}」`);
    } catch (error) {
      message.error((error as Error).message || '新建文件夹失败');
    } finally {
      setCreatingFolder(false);
    }
  };

  const submit = () => {
    const files = Array.from(selected.values());
    if (!files.length) return;
    onOk(
      files.map((file) => file.id),
      files,
    );
  };

  return (
    <>
      <Modal
        centered
        title={title}
        open={open}
        width="min(1000px, 96vw)"
        okText={`确定${selected.size > 0 ? `（已选 ${selected.size}）` : ''}`}
        cancelText="取消"
        okButtonProps={{ disabled: selected.size === 0 }}
        onOk={submit}
        onCancel={onCancel}
        destroyOnHidden
      >
        <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: 12 }}>
          <div
            style={{
              width: isMobile ? '100%' : 256,
              flexShrink: 0,
              paddingRight: isMobile ? 0 : 8,
              borderRight: isMobile ? 'none' : '1px solid var(--bp-line)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--bp-text-soft)' }}>目录</span>
              <Button
                size="small"
                type="text"
                icon={<FolderAddOutlined />}
                onClick={() => {
                  setNewFolderName('');
                  setNewFolderOpen(true);
                }}
              >
                新建
              </Button>
            </div>
            <FolderTree
              folders={folders}
              loading={foldersLoading}
              selectedId={folderId}
              selectedGroupKey={activeGroup}
              rootTitle="我的文件"
              maxHeight={isMobile ? 160 : 410}
              onSelect={(next) => {
                setFolderId(next);
                setActiveGroup(undefined);
                setPage(1);
                if (next) {
                  try {
                    window.localStorage.setItem(storageDirKey, next);
                  } catch {
                    // 忽略存储异常
                  }
                }
              }}
              onGroupSelect={(groupKey) => {
                if (groupKey === GROUP_BUSINESS_KEY || groupKey === GROUP_MANAGED_KEY) {
                  setFolderId(undefined);
                  setActiveGroup(groupKey);
                  setPage(1);
                }
              }}
            />
          </div>

          <div
            style={{
              flex: 1,
              minWidth: 0,
              position: 'relative',
              border: draggingOver ? '2px dashed var(--xuri-color-accent)' : '1px solid transparent',
              borderRadius: 8,
              padding: draggingOver ? 6 : 0,
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!draggingOver) setDraggingOver(true);
            }}
            onDragLeave={(e) => {
              if (e.currentTarget === e.target) setDraggingOver(false);
            }}
            onDrop={handleDrop}
          >
            <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 8 }} wrap>
              <Space wrap>
                <Upload
                  accept={accept}
                  multiple={multiple}
                  showUploadList={false}
                  disabled={Boolean(uploadingName)}
                  beforeUpload={(_file, list) => {
                    if (list[0] === _file) {
                      void handleUploadFiles(list as File[]);
                    }
                    return false;
                  }}
                >
                  <Button type="primary" icon={<UploadOutlined />} loading={Boolean(uploadingName)}>
                    上传到「{currentFolderName}」
                  </Button>
                </Upload>
                {!accept ? (
                  <Segmented
                    size="small"
                    value={quickCat}
                    onChange={(v) => {
                      setQuickCat(v as QuickCategory);
                      setPage(1);
                    }}
                    options={[
                      { label: '全部', value: 'all' },
                      { label: '视频', value: 'video' },
                      { label: '图片', value: 'image' },
                      { label: '文档', value: 'doc' },
                      { label: '其他', value: 'other' },
                    ]}
                  />
                ) : null}
              </Space>
              <Space wrap size={6}>
                <Select<SortPreset>
                  size="small"
                  value={sortPreset}
                  options={SORT_OPTIONS}
                  style={{ width: 126 }}
                  onChange={(next) => {
                    setSortPreset(next);
                    setPage(1);
                    try {
                      window.localStorage.setItem(storageSortKey, next);
                    } catch {
                      // 忽略存储异常
                    }
                  }}
                />
                <Input
                  allowClear
                  prefix={<SearchOutlined />}
                  placeholder="搜索文件名"
                  value={keywordInput}
                  onChange={(event) => setKeywordInput(event.target.value)}
                  style={{ width: isMobile ? '100%' : 175 }}
                />
              </Space>
            </Space>

            {uploadExtraSlot ? <div style={{ marginBottom: 8 }}>{uploadExtraSlot}</div> : null}

            {progressInfo && uploadingName ? (
              <div
                style={{
                  background: 'var(--bp-surface-2)',
                  borderRadius: 6,
                  padding: '8px 10px',
                  marginBottom: 8,
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {progressInfo.phase === 'merging' ? '合并中：' : '上传中：'}
                    {uploadingName}
                  </span>
                  <span style={{ color: 'var(--bp-text-soft)', whiteSpace: 'nowrap', marginLeft: 8 }}>
                    {sizeText(progressInfo.loadedBytes)} / {sizeText(progressInfo.totalBytes)} ·{' '}
                    {sizeText(progressInfo.speedBytesPerSec)}/s · 耗时 {formatDuration(progressInfo.elapsedSec)}
                    {progressInfo.etaSec > 0 ? ` · 剩余 ${formatDuration(progressInfo.etaSec)}` : ''}
                  </span>
                </div>
                <Progress percent={progressInfo.percent} size="small" status="active" style={{ marginBottom: 0 }} />
              </div>
            ) : null}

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
                  emptyText: (
                    <Empty
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description={
                        activeGroup && !keyword
                          ? '请先在左侧选择具体子目录或输入关键词搜索'
                          : '当前目录暂无文件，可拖入文件或点击上方上传'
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
                  showTotal: (count) => `共 ${count} 个`,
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
                      <span onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={selected.has(row.id)}
                          onChange={(event) => select(row, event.target.checked)}
                        />
                      </span>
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
                    width: 76,
                    render: (_: unknown, row: FileItem) => <Tag>{fileType(row.originalName)}</Tag>,
                  },
                  {
                    title: '创建时间',
                    dataIndex: 'createAt',
                    width: 165,
                    render: (value?: string) => value || '—',
                  },
                ]}
              />
            </TableScrollRegion>
          </div>
        </div>
      </Modal>

      <Modal
        centered
        title="新建文件夹"
        open={newFolderOpen}
        confirmLoading={creatingFolder}
        onCancel={() => setNewFolderOpen(false)}
        onOk={() => void handleCreateFolder()}
        okText="创建"
      >
        <Input
          autoFocus
          placeholder={`在「${currentFolderName}」下新建文件夹`}
          value={newFolderName}
          onChange={(e) => setNewFolderName(e.target.value)}
          onPressEnter={() => void handleCreateFolder()}
        />
      </Modal>
    </>
  );
}
