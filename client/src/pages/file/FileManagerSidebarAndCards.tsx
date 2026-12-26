// 文件管理左侧目录栏与网格卡片（文件夹/文件）及筛选面板组件。
import { Button, Checkbox, DatePicker, InputNumber, Popconfirm, Space, Switch, Tag } from 'antd';
import { FolderOutlined } from '@ant-design/icons';
import { appMessage as message } from '../../utils/antdFeedback';
import LeftRail, { RailSection } from '../../components/LeftRail';
import ExtensionSlot from '../../extensions/ExtensionSlot';
import FolderTree, { GROUP_BUSINESS_KEY, GROUP_MANAGED_KEY } from '../../components/FolderTree';
import LinkAction from '../../components/LinkAction';
import { GridCell, GridCellActions, GridCellMeta, GridCellTitle } from '../../components/ListGrid';
import { downloadFileByUrl, fileUrl, thumbUrl, type FileFolderItem, type FileItem } from '../../api/file';
import {
  CARD_MEDIA_HEIGHT,
  FILTER_KIND_OPTIONS,
  FileCardMedia,
  ORIGIN_TAGS,
  TITLE_MIN_HEIGHT,
  UNNAMED_FOLDER,
  fileKind,
  formatSize,
  isOrphanFolder,
  type FilterKindGroup,
  type FilterTimeRange,
} from './fileManagerHelpers';

export function FileManagerSidebar(props: {
  isMobile: boolean;
  mobileTreeOpen: boolean;
  setMobileTreeOpen: (updater: boolean | ((prev: boolean) => boolean)) => void;
  folders: FileFolderItem[];
  folderId?: string;
  activeGroup?: string;
  folderLoading: boolean;
  canManageFolder: boolean;
  canManageStorage: boolean;
  showManagedFolders: boolean;
  setShowManagedFolders: (val: boolean) => void;
  personalRootId?: string;
  selectFolder: (id?: string) => void;
  selectGroup: (key: string) => void;
  openCreateFolder: (parentId?: string) => void;
  openRenameFolder: (folder: FileFolderItem) => void;
  confirmDeleteFolder: (folder: FileFolderItem) => void;
  onRefresh: () => void;
}) {
  const {
    isMobile,
    mobileTreeOpen,
    setMobileTreeOpen,
    folders,
    folderId,
    activeGroup,
    folderLoading,
    canManageFolder,
    canManageStorage,
    showManagedFolders,
    setShowManagedFolders,
    personalRootId,
    selectFolder,
    selectGroup,
    openCreateFolder,
    openRenameFolder,
    confirmDeleteFolder,
    onRefresh,
  } = props;

  const railContent = (
    <>
      <RailSection title="目录">
        <FolderTree
          folders={folders}
          selectedId={folderId}
          selectedGroupKey={
            activeGroup === 'business'
              ? GROUP_BUSINESS_KEY
              : activeGroup === 'managed'
                ? GROUP_MANAGED_KEY
                : undefined
          }
          loading={folderLoading}
          canManage={canManageFolder}
          showManagedFolders={canManageStorage && showManagedFolders}
          onSelect={(id) => {
            selectFolder(id);
            if (isMobile) setMobileTreeOpen(false);
          }}
          onCreateChild={openCreateFolder}
          onRename={openRenameFolder}
          onDelete={confirmDeleteFolder}
          onGroupSelect={(gk) => {
            selectGroup(gk);
            if (isMobile) setMobileTreeOpen(false);
          }}
        />
        {canManageStorage && (
          <div
            style={{
              marginTop: 10,
              paddingTop: 8,
              borderTop: '1px dashed var(--bp-line-soft)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 12,
              color: 'var(--bp-text-soft)',
            }}
          >
            <span>显示系统托管资源</span>
            <Switch
              size="small"
              checked={showManagedFolders}
              onChange={(checked) => {
                setShowManagedFolders(checked);
                if (!checked && activeGroup === 'managed') {
                  selectFolder(personalRootId);
                }
              }}
            />
          </div>
        )}
      </RailSection>
      <ExtensionSlot
        name="file.rail.extra"
        slotProps={{
          folders,
          selectedId: folderId,
          onSelect: (id?: string) => {
            selectFolder(id);
            if (isMobile) setMobileTreeOpen(false);
          },
          onRefresh,
        }}
      />
    </>
  );

  if (isMobile) {
    return (
      <div style={{ width: '100%' }}>
        <Button
          size="small"
          block
          onClick={() => setMobileTreeOpen((prev) => !prev)}
          style={{ marginBottom: mobileTreeOpen ? 8 : 0 }}
        >
          {mobileTreeOpen ? '收起目录树' : '展开目录树'}
        </Button>
        {mobileTreeOpen && <LeftRail mobile={isMobile}>{railContent}</LeftRail>}
      </div>
    );
  }

  return (
    <LeftRail mobile={false} storageKey="file-manager">
      {railContent}
    </LeftRail>
  );
}

export function renderFileFolderCard(opts: {
  folder: FileFolderItem;
  canFolder: boolean;
  canManageOrphan: boolean;
  selectedFolderIds: string[];
  toggleFolderSelected: (id: string, next: boolean) => void;
  selectFolder: (id?: string) => void;
  childFolderCount: (id: string) => number;
  openRenameFolder: (folder: FileFolderItem) => void;
  confirmDeleteFolder: (folder: FileFolderItem) => void;
}) {
  const {
    folder,
    canFolder,
    canManageOrphan,
    selectedFolderIds,
    toggleFolderSelected,
    selectFolder,
    childFolderCount,
    openRenameFolder,
    confirmDeleteFolder,
  } = opts;
  const manage =
    canFolder &&
    (folder.ownerType !== 'system' && folder.ownerType !== 'biz' ? true : canManageOrphan && isOrphanFolder(folder));
  return (
    <GridCell
      key={'folder:' + folder.id}
      title={folder.name || UNNAMED_FOLDER}
      selectable={manage}
      selected={selectedFolderIds.includes(folder.id)}
      onSelectChange={(next) => toggleFolderSelected(folder.id, next)}
      onClick={() => selectFolder(folder.id)}
      compact
    >
      {folder.coverFileId ? (
        <div
          style={{
            height: CARD_MEDIA_HEIGHT,
            margin: '-10px -10px 0',
            borderBottom: '1px solid var(--bp-line-soft)',
            background: 'var(--bp-panel-soft)',
            overflow: 'hidden',
          }}
        >
          <img
            src={thumbUrl(folder.coverFileId)}
            alt={folder.name || ''}
            decoding="async"
            onError={(event) => {
              event.currentTarget.style.display = 'none';
            }}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        </div>
      ) : null}
      <GridCellTitle title={folder.name}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <FolderOutlined style={{ color: 'var(--bp-blue)' }} />
          {folder.name || UNNAMED_FOLDER}
        </span>
      </GridCellTitle>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'nowrap', fontSize: 11 }}>
        <Tag color="blue" style={{ marginInlineEnd: 0 }}>文件夹</Tag>
        <span style={{ color: 'var(--bp-text-soft)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {childFolderCount(folder.id)} 个子目录
        </span>
      </div>
      <GridCellActions>
        <span
          style={{ display: 'flex', gap: 10, alignItems: 'center', width: '100%', fontSize: 12, flexWrap: 'wrap' }}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <LinkAction onClick={() => selectFolder(folder.id)}>打开</LinkAction>
          {manage && (
            <>
              <LinkAction onClick={() => openRenameFolder(folder)}>重命名</LinkAction>
              <LinkAction style={{ color: 'var(--bp-orange)' }} onClick={() => confirmDeleteFolder(folder)}>
                删除
              </LinkAction>
            </>
          )}
        </span>
      </GridCellActions>
    </GridCell>
  );
}

export function renderFileItemCard(opts: {
  row: FileItem;
  canBatch: boolean;
  canShare: boolean;
  canFolder: boolean;
  canDelete: boolean;
  selectedIds: string[];
  toggleFileSelected: (id: string, next: boolean) => void;
  setPreviewFile: (file: FileItem) => void;
  setShareId: (id: string) => void;
  openMove: (ids: string[]) => void;
  setRefFile: (file: FileItem) => void;
  removeFiles: (ids: string[]) => Promise<void>;
}) {
  const {
    row,
    canBatch,
    canShare,
    canFolder,
    canDelete,
    selectedIds,
    toggleFileSelected,
    setPreviewFile,
    setShareId,
    openMove,
    setRefFile,
    removeFiles,
  } = opts;
  const kind = fileKind(row);
  const origin = row.origin ? ORIGIN_TAGS[row.origin] : undefined;
  const refCount = Number(row.refCount) || 0;
  return (
    <GridCell
      key={row.id}
      marqueeId={row.id}
      title={row.originalName}
      selectable={canBatch}
      selected={selectedIds.includes(row.id)}
      onSelectChange={(next) => toggleFileSelected(row.id, next)}
      onClick={() => setPreviewFile(row)}
      compact
    >
      <FileCardMedia file={row} />
      <div style={{ minHeight: TITLE_MIN_HEIGHT }}>
        <GridCellTitle title={row.originalName}>{row.originalName || '(未命名)'}</GridCellTitle>
      </div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'nowrap', alignItems: 'center', minWidth: 0 }}>
        <Tag color={kind.color} style={{ marginInlineEnd: 0 }}>
          {kind.label}
        </Tag>
        {origin ? (
          <span
            title={origin.text}
            style={{
              fontSize: 11,
              color: 'var(--bp-text-soft)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              minWidth: 0,
            }}
          >
            {origin.text}
          </span>
        ) : row.origin ? (
          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{row.origin}</span>
        ) : null}
      </div>
      <GridCellMeta
        inline
        items={[
          { label: '', value: formatSize(row.fileSize) },
          { label: '', value: refCount > 0 ? '引用 ' + refCount : '未引用' },
        ]}
      />
      <GridCellActions>
        <span
          style={{ display: 'flex', gap: 10, alignItems: 'center', width: '100%', fontSize: 12, flexWrap: 'wrap' }}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <LinkAction onClick={() => setPreviewFile(row)}>打开</LinkAction>
          <LinkAction
            onClick={() =>
              void downloadFileByUrl(fileUrl(row.id), row.originalName || 'download').catch((e: Error) =>
                message.error(e.message),
              )
            }
          >
            下载
          </LinkAction>
          {canShare && <LinkAction onClick={() => setShareId(row.id)}>分享</LinkAction>}
          {canFolder && <LinkAction onClick={() => openMove([row.id])}>移动</LinkAction>}
          <LinkAction onClick={() => setRefFile(row)}>引用</LinkAction>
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
        </span>
      </GridCellActions>
    </GridCell>
  );
}

export function FileFilterPopoverContent(props: {
  filterKinds: FilterKindGroup[];
  setFilterKinds: (vals: FilterKindGroup[]) => void;
  setPage: (p: number) => void;
  sizeMinMb: number | null;
  setSizeMinMb: (val: number | null) => void;
  sizeMaxMb: number | null;
  setSizeMaxMb: (val: number | null) => void;
  filterTime: FilterTimeRange;
  setFilterTime: (range: FilterTimeRange) => void;
  resetFilter: () => void;
  setFilterOpen: (open: boolean) => void;
}) {
  const {
    filterKinds,
    setFilterKinds,
    setPage,
    sizeMinMb,
    setSizeMinMb,
    sizeMaxMb,
    setSizeMaxMb,
    filterTime,
    setFilterTime,
    resetFilter,
    setFilterOpen,
  } = props;
  return (
    <div style={{ width: 300, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div>
        <div style={{ fontSize: 12, marginBottom: 6 }}>类型</div>
        <Checkbox.Group<FilterKindGroup>
          value={filterKinds}
          onChange={(values) => {
            setFilterKinds(values as FilterKindGroup[]);
            setPage(1);
          }}
          options={FILTER_KIND_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
        />
      </div>
      <div>
        <div style={{ fontSize: 12, marginBottom: 6 }}>大小（MB）</div>
        <Space size={6} wrap>
          <InputNumber
            min={0}
            step={1}
            placeholder="最小"
            value={sizeMinMb}
            onChange={(value) => setSizeMinMb(typeof value === 'number' ? value : null)}
            style={{ width: 110 }}
          />
          <span style={{ color: 'var(--bp-text-soft)' }}>—</span>
          <InputNumber
            min={0}
            step={1}
            placeholder="最大"
            value={sizeMaxMb}
            onChange={(value) => setSizeMaxMb(typeof value === 'number' ? value : null)}
            style={{ width: 110 }}
          />
        </Space>
      </div>
      <div>
        <div style={{ fontSize: 12, marginBottom: 6 }}>创建时间</div>
        <DatePicker.RangePicker
          allowClear
          allowEmpty={[true, true]}
          format="YYYY-MM-DD"
          placeholder={['起始日期', '截止日期']}
          style={{ width: '100%' }}
          value={filterTime}
          onChange={(dates) => setFilterTime((dates ?? null) as FilterTimeRange)}
        />
      </div>
      <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', lineHeight: 1.5 }}>
        类型筛选跨页生效；大小 / 时间仅过滤当前页，翻页后请重新确认结果。
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <LinkAction onClick={resetFilter}>重置</LinkAction>
        <Button size="small" type="primary" onClick={() => setFilterOpen(false)}>
          完成
        </Button>
      </div>
    </div>
  );
}
