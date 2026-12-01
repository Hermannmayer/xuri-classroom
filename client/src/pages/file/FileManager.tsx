// 文件管理页：左侧目录树 + 附件列表，含出处 / 引用查看、上传、建目录、批量移动 / 删除、分享与回收站入口
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button,
  Card,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Progress,
  Segmented,
  Space,
  Table,
  Tag,
  Upload,
  message,
} from 'antd';
import { DeleteOutlined, EditOutlined, FolderAddOutlined, ReloadOutlined, UploadOutlined } from '@ant-design/icons';
import LinkAction from '../../components/LinkAction';
import LeftRail, { RailSection } from '../../components/LeftRail';
import { useIsMobile } from '../../hooks/useIsMobile';
import { can, loadAuthorities } from '../../auth/permissions';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import {
  createFolder,
  deleteFiles,
  deleteFolder,
  fileUrl,
  listFilePage,
  listFolders,
  moveFiles,
  updateFolder,
  uploadFile,
} from '../../api/file';
import type { FileFolderItem, FileItem, FilePageParams } from '../../api/file';
import { TABLE_COMPONENTS } from '../repo/table';
import FolderTree from './FolderTree';
import FilePreview from './FilePreview';
import RefDrawer from './RefDrawer';
import ShareModal from './ShareModal';
import TrashPanel from './TrashPanel';

function formatSize(bytes?: number): string {
  if (bytes === undefined || bytes === null || !Number.isFinite(Number(bytes))) return '—';
  const size = Number(bytes);
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB';
  return (size / 1024 / 1024 / 1024).toFixed(1) + ' GB';
}

function formatAnswerAt(value?: string): string {
  if (!value) return '';
  const matched = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(value);
  if (matched) return matched[2] + '-' + matched[3] + ' ' + matched[4] + ':' + matched[5];
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
  );
}

function fileKind(file: FileItem): { label: string; color?: string } {
  const mime = (file.mimeType || '').toLowerCase();
  const ext = (file.originalName || '').split('.').pop()?.toLowerCase() || '';
  const has = (...names: string[]) => names.includes(ext);
  if (mime.startsWith('image/') || has('png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg')) {
    return { label: '图片', color: 'blue' };
  }
  if (mime === 'application/pdf' || has('pdf')) return { label: 'PDF', color: 'orange' };
  if (mime.includes('word') || has('doc', 'docx', 'wps')) return { label: '文档', color: 'geekblue' };
  if (mime.includes('excel') || mime.includes('spreadsheet') || has('xls', 'xlsx', 'csv')) {
    return { label: '表格', color: 'green' };
  }
  if (mime.includes('presentation') || has('ppt', 'pptx')) return { label: '演示', color: 'volcano' };
  if (has('zip', 'rar', '7z', 'tar', 'gz')) return { label: '压缩包', color: 'purple' };
  if (mime.startsWith('video/') || has('mp4', 'mov', 'avi', 'mkv', 'webm')) {
    return { label: '视频', color: 'magenta' };
  }
  if (mime.startsWith('audio/') || has('mp3', 'wav', 'm4a', 'flac')) return { label: '音频', color: 'cyan' };
  if (mime.startsWith('text/') || has('txt', 'md', 'json', 'xml', 'log', 'html')) {
    return { label: '文本', color: 'gold' };
  }
  return { label: '文件' };
}

type FileRow = FileItem & { refCount?: number };

type FolderNode = FileFolderItem & { ownerType?: string };

const ORIGIN_TAGS: Record<string, { text: string; color: string }> = {
  answer: { text: '答卷附件', color: 'blue' },
  question: { text: '题目图片', color: 'cyan' },
  project: { text: '试卷与题库', color: 'geekblue' },
  course: { text: '课程资料', color: 'purple' },
  logo: { text: '站点图片', color: 'gold' },
  theme: { text: '主题图片', color: 'magenta' },
  managed: { text: '文件柜', color: 'green' },
  imported: { text: '导入或纳管', color: 'orange' },
  legacy: { text: '历史遗留', color: 'default' },
};

/** 文件范围：mine 只看本人，admin 看全站（需要 file:manage，与后端 FileServiceImpl#listPage 同口径） */
const FILE_SCOPES = ['mine', 'admin'] as const;

type FileScope = (typeof FILE_SCOPES)[number];

const SCOPE_LABELS: Record<FileScope, string> = { mine: '我的文件', admin: '全站' };

const DEFAULT_FILE_SCOPE: FileScope = 'mine';

export default function FileManager() {
  const [authorities, setAuthorities] = useState<string[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [folders, setFolders] = useState<FileFolderItem[]>([]);
  const [folderLoading, setFolderLoading] = useState(false);
  const [folderId, setFolderId] = useState<string>();
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [rows, setRows] = useState<FileItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState<FileItem>();
  const [shareId, setShareId] = useState<string>();
  const [refFile, setRefFile] = useState<FileItem>();
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveIds, setMoveIds] = useState<string[]>([]);
  const [moveTarget, setMoveTarget] = useState<string>();
  const [moving, setMoving] = useState(false);
  const [folderForm, setFolderForm] = useState<{ mode: 'create' | 'rename'; parentId?: string; id?: string }>();
  const [folderName, setFolderName] = useState('');
  const [savingFolder, setSavingFolder] = useState(false);
  const [scopeChoice, setScopeChoice] = useState<FileScope>();
  const uploadRef = useRef({ total: 0, done: 0 });
  const [uploading, setUploading] = useState<{ done: number; total: number }>();
  const isMobile = useIsMobile();

  const canUpload =
    can(authorities, PERMISSION_CODES.fileUpload) || can(authorities, PERMISSION_CODES.fileImport);
  const canFolder = can(authorities, PERMISSION_CODES.fileFolder);
  const canShare = can(authorities, PERMISSION_CODES.fileShare);
  const canDelete = can(authorities, PERMISSION_CODES.fileDelete);
  const canRestore = can(authorities, PERMISSION_CODES.fileRestore);
  const canViewAllScope = can(authorities, PERMISSION_CODES.fileManage);
  const effectiveScope: FileScope = scopeChoice ?? (canViewAllScope ? 'admin' : DEFAULT_FILE_SCOPE);
  const selectedFolder = folders.find((folder) => folder.id === folderId) as FolderNode | undefined;
  const canManageFolder = canFolder && selectedFolder?.ownerType !== 'system';

  const loadFolderList = useCallback(async () => {
    setFolderLoading(true);
    try {
      const list = await listFolders();
      setFolders(Array.isArray(list) ? list : []);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setFolderLoading(false);
    }
  }, []);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    try {
      const params: FilePageParams = {
        current: page,
        pageSize,
        folderId,
        keyword: keyword || undefined,
        scope: effectiveScope,
      };
      const res = await listFilePage(params);
      const list = res?.list;
      const nextTotal = Number(res?.total) || 0;
      if (Array.isArray(list) && list.length === 0 && nextTotal > 0 && page > 1) {
        setPage(page - 1);
        return;
      }
      setRows(Array.isArray(list) ? list : []);
      setTotal(nextTotal);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, folderId, keyword, effectiveScope]);

  useEffect(() => {
    void loadAuthorities().then((next) => {
      setAuthorities(next);
      setAuthReady(true);
    });
  }, []);

  useEffect(() => {
    void loadFolderList();
  }, [loadFolderList]);

  useEffect(() => {
    if (!authReady) return;
    void loadFiles();
  }, [loadFiles, authReady]);

  const markUploading = () => {
    const { total: uploadTotal, done } = uploadRef.current;
    setUploading(uploadTotal > 0 ? { done, total: uploadTotal } : undefined);
  };

  const openCreateFolder = (parentId?: string) => {
    setFolderName('');
    setFolderForm({ mode: 'create', parentId });
  };

  const openRenameFolder = (folder: FileFolderItem) => {
    setFolderName(folder.name || '');
    setFolderForm({ mode: 'rename', id: folder.id });
  };

  const renameSelectedFolder = () => {
    const target = folders.find((folder) => folder.id === folderId);
    if (!target) {
      message.warning('先在左侧选中要重命名的目录');
      return;
    }
    openRenameFolder(target);
  };

  const submitFolder = async () => {
    if (!folderForm) return;
    const name = folderName.trim();
    if (!name) {
      message.warning('请填写目录名称');
      return;
    }
    setSavingFolder(true);
    try {
      if (folderForm.mode === 'create') {
        await createFolder({ parentId: folderForm.parentId, name });
        message.success('已新建目录');
      } else if (folderForm.id) {
        await updateFolder({ id: folderForm.id, name });
        message.success('已重命名目录');
      }
      setFolderForm(undefined);
      await loadFolderList();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSavingFolder(false);
    }
  };

  const confirmDeleteFolder = (folder: FileFolderItem) => {
    Modal.confirm({
      title: '删除目录「' + (folder.name || '未命名目录') + '」？',
      content: '目录下还有子目录时不能删除；目录里的文件不会被删除，请先把文件移到其它目录。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          const inside = await listFilePage({
            folderId: folder.id,
            current: 1,
            pageSize: 1,
            scope: effectiveScope,
          });
          if ((Number(inside.total) || 0) > 0) {
            message.warning('目录里还有文件，先移到其它目录再删除');
            return;
          }
          await deleteFolder(folder.id);
          message.success('已删除目录');
          if (folderId === folder.id) {
            setFolderId(undefined);
            setPage(1);
          }
          await loadFolderList();
        } catch (e) {
          message.error((e as Error).message);
        }
      },
    });
  };

  const removeFiles = async (ids: string[]) => {
    if (ids.length === 0) return;
    setDeleting(true);
    try {
      const affected = await deleteFiles(ids);
      message.success(affected > 0 ? '已移入回收站：' + affected + ' 个文件' : '已移入回收站');
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
      await loadFiles();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const openMove = (ids: string[]) => {
    if (ids.length === 0) return;
    setMoveIds(ids);
    setMoveTarget(folderId);
    setMoveOpen(true);
  };

  const submitMove = async () => {
    setMoving(true);
    try {
      await moveFiles(moveIds, moveTarget);
      message.success('已移动 ' + moveIds.length + ' 个文件');
      setMoveOpen(false);
      setSelectedIds([]);
      await loadFiles();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setMoving(false);
    }
  };

  const folderParentName = (() => {
    const id = folderForm?.parentId;
    if (!id) return '根目录';
    return folders.find((folder) => folder.id === id)?.name || '根目录';
  })();

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>FILES / 文件</div>
          <h2 className="bp-title" style={{ fontSize: 18, margin: '6px 0 0', letterSpacing: '0.06em' }}>
            文件管理
          </h2>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 4 }}>
            左侧按目录筛选附件，删除先进回收站；上传的附件默认归属当前选中的目录。
          </div>
        </div>
        <div style={{ flex: 1 }} />
        {canRestore && (
          <Button icon={<DeleteOutlined />} onClick={() => setTrashOpen(true)}>
            回收站
          </Button>
        )}
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void loadFiles()}>
          刷新
        </Button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
        <LeftRail mobile={isMobile}>
          <RailSection title="目录">
            <FolderTree
              folders={folders}
              selectedId={folderId}
              loading={folderLoading}
              canManage={canManageFolder}
              onSelect={(next) => {
                setFolderId(next);
                setSelectedIds([]);
                setPage(1);
              }}
              onCreateChild={openCreateFolder}
              onRename={openRenameFolder}
              onDelete={confirmDeleteFolder}
            />
          </RailSection>
        </LeftRail>

        <div style={{ flex: '1 1 520px', minWidth: 0, maxWidth: '100%' }}>
          <Card
            className="bp-card bp-corners"
            style={{ border: '1px solid var(--bp-line)', background: 'var(--bp-panel)' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              {canViewAllScope && (
                <Segmented<FileScope>
                  size="small"
                  value={effectiveScope}
                  options={FILE_SCOPES.map((value) => ({ value, label: SCOPE_LABELS[value] }))}
                  onChange={(value) => {
                    setScopeChoice(value);
                    setPage(1);
                    setSelectedIds([]);
                  }}
                />
              )}
              {canUpload && (
                <Upload
                  multiple
                  showUploadList={false}
                  beforeUpload={() => {
                    uploadRef.current.total += 1;
                    markUploading();
                    return true;
                  }}
                  customRequest={async ({ file, onSuccess, onError }) => {
                    const raw = file as File;
                    try {
                      await uploadFile(raw, { folderId });
                      message.success('已上传：' + raw.name);
                      onSuccess?.({});
                    } catch (e) {
                      message.error((e as Error).message);
                      onError?.(e as Error);
                    } finally {
                      uploadRef.current.done += 1;
                      if (uploadRef.current.done >= uploadRef.current.total) {
                        uploadRef.current = { total: 0, done: 0 };
                        setUploading(undefined);
                        await loadFiles();
                      } else {
                        markUploading();
                      }
                    }
                  }}
                >
                  <Button type="primary" icon={<UploadOutlined />}>
                    上传
                  </Button>
                </Upload>
              )}
              {canManageFolder && (
                <Button icon={<FolderAddOutlined />} onClick={() => openCreateFolder(folderId)}>
                  新建文件夹
                </Button>
              )}
              {canManageFolder && (
                <Button
                  icon={<EditOutlined />}
                  disabled={!folderId}
                  title={folderId ? '重命名当前目录' : '先在左侧选中目录'}
                  onClick={renameSelectedFolder}
                >
                  重命名
                </Button>
              )}
              {canFolder && (
                <Button disabled={selectedIds.length === 0} onClick={() => openMove(selectedIds)}>
                  移动到
                </Button>
              )}
              {canDelete && (
                <Popconfirm
                  title={'删除选中的 ' + selectedIds.length + ' 个文件？'}
                  description="删除后可在回收站还原。"
                  okText="删除"
                  cancelText="取消"
                  disabled={selectedIds.length === 0}
                  onConfirm={() => void removeFiles(selectedIds)}
                >
                  <Button danger icon={<DeleteOutlined />} disabled={selectedIds.length === 0} loading={deleting}>
                    删除
                  </Button>
                </Popconfirm>
              )}
              {selectedIds.length > 0 && (
                <Button type="text" size="small" onClick={() => setSelectedIds([])}>
                  取消选择
                </Button>
              )}
              <div style={{ flex: 1 }} />
              {selectedIds.length > 0 && (
                <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>已选 {selectedIds.length} 个</span>
              )}
              <Input.Search
                allowClear
                placeholder="搜索文件名（前缀匹配）"
                style={{ width: 220 }}
                onSearch={(value) => {
                  setKeyword(value.trim());
                  setPage(1);
                }}
              />
            </div>

            {uploading && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
                  上传中 {uploading.done}/{uploading.total}
                </div>
                <Progress
                  size="small"
                  percent={Math.round((uploading.done / uploading.total) * 100)}
                  status="active"
                />
              </div>
            )}

            <Table<FileItem>
              rowKey="id"
              size="small"
              loading={loading || !authReady}
              dataSource={rows}
              components={TABLE_COMPONENTS}
              scroll={{ x: 1040 }}
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={keyword ? '没有匹配的文件' : '这个目录还没有文件'}
                  />
                ),
              }}
              rowSelection={{
                selectedRowKeys: selectedIds,
                onChange: (keys) => setSelectedIds(keys.map(String)),
              }}
              pagination={{
                current: page,
                pageSize,
                total,
                showSizeChanger: true,
                pageSizeOptions: [20, 50, 100],
                showTotal: (count) => '共 ' + count + ' 个文件',
                onChange: (nextPage, nextSize) => {
                  setPage(nextPage);
                  setPageSize(nextSize);
                },
              }}
              columns={[
                {
                  title: '名称',
                  dataIndex: 'originalName',
                  ellipsis: true,
                  render: (value: string | undefined, row: FileItem) => (
                    <LinkAction onClick={() => setPreviewFile(row)}>{value || '(未命名)'}</LinkAction>
                  ),
                },
                {
                  title: '大小',
                  dataIndex: 'fileSize',
                  width: 100,
                  render: (value?: number) => formatSize(value),
                },
                {
                  title: '类型',
                  dataIndex: 'mimeType',
                  width: 100,
                  render: (_: unknown, row: FileItem) => {
                    const kind = fileKind(row);
                    return <Tag color={kind.color}>{kind.label}</Tag>;
                  },
                },
                {
                  title: '出处',
                  dataIndex: 'origin',
                  width: 120,
                  render: (value?: string) => {
                    if (!value) return '—';
                    const tag = ORIGIN_TAGS[value];
                    return tag ? <Tag color={tag.color}>{tag.text}</Tag> : <Tag>{value}</Tag>;
                  },
                },
                {
                  title: '答卷',
                  key: 'answerOwner',
                  width: 150,
                  render: (_: unknown, row: FileItem) => {
                    if (!row.answererName) return '—';
                    const time = formatAnswerAt(row.answerCreateAt);
                    return (
                      <span style={{ display: 'inline-flex', flexDirection: 'column', lineHeight: 1.35 }}>
                        <span>{row.answererName}</span>
                        {time && <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{time}</span>}
                      </span>
                    );
                  },
                },
                {
                  title: '引用',
                  key: 'refCount',
                  width: 90,
                  render: (_: unknown, row: FileItem) => {
                    const count = Number((row as FileRow).refCount) || 0;
                    if (count <= 0) return <span style={{ color: 'var(--bp-text-soft)' }}>无引用</span>;
                    return (
                      <LinkAction title="查看被引用位置" onClick={() => setRefFile(row)}>
                        {count}
                      </LinkAction>
                    );
                  },
                },
                {
                  title: '创建时间',
                  dataIndex: 'createAt',
                  width: 180,
                  render: (value?: string) => value || '—',
                },
                {
                  title: '操作',
                  key: 'ops',
                  width: 200,
                  render: (_: unknown, row: FileItem) => (
                    <Space size={12} wrap={false} style={{ whiteSpace: 'nowrap' }}>
                      <a href={fileUrl(row.id)} target="_blank" rel="noreferrer">
                        下载
                      </a>
                      {canShare && <LinkAction onClick={() => setShareId(row.id)}>分享</LinkAction>}
                      {canFolder && <LinkAction onClick={() => openMove([row.id])}>移动</LinkAction>}
                      {canDelete && (
                        <Popconfirm
                          title="移入回收站？"
                          description="删除后可在回收站还原。"
                          okText="删除"
                          cancelText="取消"
                          onConfirm={() => void removeFiles([row.id])}
                        >
                          <LinkAction style={{ color: 'var(--bp-orange)' }}>删除</LinkAction>
                        </Popconfirm>
                      )}
                    </Space>
                  ),
                },
              ]}
            />
          </Card>
        </div>
      </div>

      <Modal
        title={folderForm?.mode === 'rename' ? '重命名目录' : '新建文件夹'}
        open={Boolean(folderForm)}
        onCancel={() => setFolderForm(undefined)}
        onOk={() => void submitFolder()}
        confirmLoading={savingFolder}
        okText={folderForm?.mode === 'rename' ? '保存' : '创建'}
        cancelText="取消"
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 8 }}>
          {folderForm?.mode === 'rename' ? '重命名不影响目录里的文件' : '上级目录：' + folderParentName}
        </div>
        <Input
          value={folderName}
          onChange={(e) => setFolderName(e.target.value)}
          placeholder="目录名称"
          maxLength={64}
          onPressEnter={() => void submitFolder()}
        />
      </Modal>

      <Modal
        title="移动到目录"
        open={moveOpen}
        onCancel={() => setMoveOpen(false)}
        onOk={() => void submitMove()}
        confirmLoading={moving}
        okText="移动"
        cancelText="取消"
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 8 }}>
          已选 {moveIds.length} 个文件；选「根目录」表示移出所有目录。
        </div>
        <FolderTree
          folders={folders}
          selectedId={moveTarget}
          onSelect={(next) => setMoveTarget(next)}
          rootTitle="根目录（移出所有目录）"
          maxHeight={300}
        />
      </Modal>

      <TrashPanel open={trashOpen} onClose={() => setTrashOpen(false)} onChanged={() => void loadFiles()} />
      <ShareModal open={Boolean(shareId)} fileId={shareId} onClose={() => setShareId(undefined)} />
      <RefDrawer
        open={Boolean(refFile)}
        fileId={refFile?.id}
        fileName={refFile?.originalName}
        onClose={() => setRefFile(undefined)}
      />
      <FilePreview open={Boolean(previewFile)} file={previewFile} onClose={() => setPreviewFile(undefined)} />
    </div>
  );
}
