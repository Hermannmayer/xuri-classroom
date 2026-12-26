// 文件管理内容区顶部面包屑、上传、操作按钮、筛选、排序与搜索工具栏。
import { Breadcrumb, Button, Input, Popconfirm, Popover, Select, Upload } from 'antd';
import {
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  FilterOutlined,
  FolderAddOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { BreadcrumbProps } from 'antd';
import type { MutableRefObject, ReactNode } from 'react';
import ExtensionSlot from '../../extensions/ExtensionSlot';
import { ViewToggle } from '../../components/ListGrid';
import type { FileFolderItem } from '../../api/file';

export type FileSortPreset = 'name_asc' | 'name_desc' | 'time_desc' | 'time_asc' | 'size_desc' | 'size_asc';

export function FileManagerToolbar(props: {
  isMobile: boolean;
  crumbItems: BreadcrumbProps['items'];
  folders: FileFolderItem[];
  folderId?: string;
  canManageStorage: boolean;
  canUpload: boolean;
  canFolder: boolean;
  canEditSelectedFolder: boolean;
  canDelete: boolean;
  selectedIds: string[];
  setSelectedIds: (ids: string[]) => void;
  selectedFolderIds: string[];
  activeCount: number;
  processingCount: number;
  failedCount: number;
  setDrawerOpen: (open: boolean) => void;
  folderInputRef: MutableRefObject<HTMLInputElement | null>;
  enqueueUploadEntries: (entries: { file: File; relDir?: string }[]) => Promise<void>;
  openCreateFolder: (parentId?: string) => void;
  renameSelectedFolder: () => void;
  openMove: (ids: string[]) => void;
  removeSelection: () => Promise<void>;
  deleting: boolean;
  zipping: boolean;
  downloadSelected: () => Promise<void>;
  filterOpen: boolean;
  setFilterOpen: (open: boolean) => void;
  filterActive: boolean;
  filterContent: ReactNode;
  sortPreset: FileSortPreset;
  setSortPreset: (preset: FileSortPreset) => void;
  setPage: (page: number) => void;
  showManagedFolders: boolean;
  setKeyword: (kw: string) => void;
  viewMode: 'table' | 'grid';
  setViewMode: (mode: 'table' | 'grid') => void;
  selectFolder: (id?: string) => void;
  onRefresh: () => void;
}) {
  const {
    isMobile,
    crumbItems,
    folders,
    folderId,
    canManageStorage,
    canUpload,
    canFolder,
    canEditSelectedFolder,
    canDelete,
    selectedIds,
    setSelectedIds,
    selectedFolderIds,
    activeCount,
    processingCount,
    failedCount,
    setDrawerOpen,
    folderInputRef,
    enqueueUploadEntries,
    openCreateFolder,
    renameSelectedFolder,
    openMove,
    removeSelection,
    deleting,
    zipping,
    downloadSelected,
    filterOpen,
    setFilterOpen,
    filterActive,
    filterContent,
    sortPreset,
    setSortPreset,
    setPage,
    showManagedFolders,
    setKeyword,
    viewMode,
    setViewMode,
    selectFolder,
    onRefresh,
  } = props;

  return (
    <>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          marginBottom: 10,
          minWidth: 0,
          fontSize: 12,
        }}
      >
        <Breadcrumb items={crumbItems} style={{ fontSize: 12 }} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <ExtensionSlot
          name="file.toolbar.actions"
          slotProps={{
            currentFolder: folders.find((f) => f.id === folderId) || null,
            canManageStorage,
            onRefresh,
            onSelectFolder: selectFolder,
          }}
        />
        {canUpload && folders.find((f) => f.id === folderId)?.bizType !== 'oss_mount' && (
          <>
            <Upload
              multiple
              showUploadList={false}
              beforeUpload={(file) => {
                void enqueueUploadEntries([{ file: file as unknown as File }]);
                return false;
              }}
            >
              <Button type="primary" icon={<UploadOutlined />}>
                上传
              </Button>
            </Upload>
            {(activeCount > 0 || processingCount > 0 || failedCount > 0) && (
              <Button size="small" onClick={() => setDrawerOpen(true)}>
                传输中心 ({activeCount + processingCount}{failedCount > 0 ? ` · ${failedCount} 失败` : ''})
              </Button>
            )}
            <input
              ref={(el) => {
                folderInputRef.current = el;
                if (el) {
                  el.setAttribute('webkitdirectory', '');
                  el.setAttribute('directory', '');
                }
              }}
              type="file"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                e.target.value = '';
                if (!files.length) return;
                const entries = files.map((file) => {
                  const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
                  const slash = rel.lastIndexOf('/');
                  const relDir = slash > 0 ? rel.slice(0, slash) : undefined;
                  return { file, relDir };
                });
                void enqueueUploadEntries(entries);
              }}
            />
            <Button icon={<FolderAddOutlined />} onClick={() => folderInputRef.current?.click()}>
              上传文件夹
            </Button>
          </>
        )}
        {canFolder && (
          <Button icon={<FolderAddOutlined />} onClick={() => openCreateFolder(folderId)}>
            新建文件夹
          </Button>
        )}
        {canEditSelectedFolder && (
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
            title={
              '删除选中的 ' +
              (selectedIds.length + selectedFolderIds.length) +
              ' 项？' +
              (selectedFolderIds.length > 0 ? '（含 ' + selectedFolderIds.length + ' 个文件夹）' : '')
            }
            description="删除后可在回收站还原。"
            okText="删除"
            cancelText="取消"
            disabled={selectedIds.length + selectedFolderIds.length === 0}
            onConfirm={() => void removeSelection()}
          >
            <Button
              danger
              icon={<DeleteOutlined />}
              disabled={selectedIds.length + selectedFolderIds.length === 0}
              loading={deleting}
            >
              删除
            </Button>
          </Popconfirm>
        )}
        {selectedIds.length > 0 && (
          <Button icon={<DownloadOutlined />} loading={zipping} onClick={() => void downloadSelected()}>
            打包下载
          </Button>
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
        <Popover
          open={filterOpen}
          onOpenChange={setFilterOpen}
          trigger="click"
          placement="bottomRight"
          title="筛选当前页"
          content={filterContent}
        >
          <Button icon={<FilterOutlined />} type={filterActive ? 'primary' : 'default'}>
            筛选
          </Button>
        </Popover>
        <Select
          value={sortPreset}
          style={{ width: 132 }}
          options={[
            { label: '名称自然序 ↑', value: 'name_asc' },
            { label: '名称自然序 ↓', value: 'name_desc' },
            { label: '最新上传', value: 'time_desc' },
            { label: '最早上传', value: 'time_asc' },
            { label: '大小 ↓', value: 'size_desc' },
            { label: '大小 ↑', value: 'size_asc' },
          ]}
          onChange={(next) => {
            setSortPreset(next);
            setPage(1);
            try {
              window.localStorage.setItem('xuri_file_manager_sort', next);
            } catch {
              // 忽略存储异常
            }
          }}
        />
        <Input.Search
          allowClear
          placeholder={showManagedFolders ? '搜索全站文件名' : '全局搜索（排除托管资源）'}
          style={{ width: isMobile ? '100%' : 220 }}
          onSearch={(value) => {
            setKeyword(value.trim());
            setPage(1);
          }}
        />
        <ViewToggle value={viewMode} onChange={setViewMode} />
      </div>
    </>
  );
}
