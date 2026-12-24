import { appMessage as message, appModal } from '../../utils/antdFeedback';
// 文件管理页：左侧目录树 + 右侧文件列表/网格，含下级文件夹入口、面包屑、框选、出处 / 引用查看、上传、建目录、批量移动 / 删除、分享与回收站入口
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Breadcrumb, Button, Card, Checkbox, DatePicker, Drawer, Empty, Input, InputNumber, Modal, Pagination, Popconfirm, Popover, Select, Space, Spin, Switch, Table, Tag, Upload } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  FilterOutlined,
  FolderAddOutlined,
  FolderOutlined,
  ReloadOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import LinkAction from '../../components/LinkAction';
import LeftRail, { RailSection } from '../../components/LeftRail';
import {
  GridCell,
  GridCellActions,
  GridCellMeta,
  GridCellTitle,
  ListGrid,
  MarqueeOverlay,
  useMarqueeSelection,
  useViewMode,
  ViewToggle,
} from '../../components/ListGrid';
import { useIsMobile } from '../../hooks/useIsMobile';
import ExtensionSlot from '../../extensions/ExtensionSlot';
import { can, loadAuthorities } from '../../auth/permissions';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import {
  createFolder,
  deleteFiles,
  deleteFolder,
  downloadFileByUrl,
  downloadFilesZip,
  fileUrl,
  listFilePage,
  listFolders,
  moveFiles,
  thumbUrl,
  updateFolder,
} from '../../api/file';
import { useUploadQueue } from '../../contexts/UploadQueueContext';
import type { FileFolderItem, FileItem, FilePageParams } from '../../api/file';
import { TABLE_COMPONENTS } from '../../components/DataTable';
import FolderTree, { GROUP_BUSINESS_KEY, GROUP_MANAGED_KEY } from '../../components/FolderTree';
import { naturalCompareZh } from '../../utils/naturalSort';
import StoragePolicyPanel from '../../features/storage/StoragePolicyPanel';
import FilePreview from '../../features/file/FilePreview';
import RefDrawer from './RefDrawer';
import ShareModal from './ShareModal';
import TrashPanel from './TrashPanel';
import {
  CARD_MEDIA_HEIGHT,
  DASH,
  DEFAULT_FILE_SCOPE,
  FileCardMedia,
  fileKind,
  FileRowIcon,
  FILTER_KIND_OPTIONS,
  formatAnswerAt,
  formatSize,
  ORIGIN_TAGS,
  ROOT_PARENT_ID,
  TITLE_MIN_HEIGHT,
  UNNAMED_FOLDER,
  type FileScope,
  type FilterKindGroup,
  type FilterTimeRange,
  type FolderNode,
  type ListRow,
} from './fileManagerHelpers';

export default function FileManager() {
  const navigate = useNavigate();
  const [authorities, setAuthorities] = useState<string[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [folders, setFolders] = useState<FileFolderItem[]>([]);
  const [folderLoading, setFolderLoading] = useState(false);
  const [folderId, setFolderId] = useState<string>();
  const [activeGroup, setActiveGroup] = useState<'business' | 'managed' | null>(null);
  const [showManagedFolders, setShowManagedFolders] = useState(false);
  const [initializedRoot, setInitializedRoot] = useState(false);
  const [sortPreset, setSortPreset] = useState<'name_asc' | 'name_desc' | 'time_desc' | 'time_asc' | 'size_desc' | 'size_asc'>(() => {
    try {
      const saved = window.localStorage.getItem('xuri_file_manager_sort');
      if (saved === 'name_asc' || saved === 'name_desc' || saved === 'time_desc' || saved === 'time_asc' || saved === 'size_desc' || saved === 'size_asc') {
        return saved;
      }
    } catch {
      // 忽略存储异常
    }
    return 'time_desc';
  });
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [rows, setRows] = useState<FileItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  /** 勾选的目录 id：与文件分开存，批量删除时分别走「删目录」和「删文件」 */
  const [selectedFolderIds, setSelectedFolderIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [storageOpen, setStorageOpen] = useState(false);
  const [filterKinds, setFilterKinds] = useState<FilterKindGroup[]>([]);
  const [sizeMinMb, setSizeMinMb] = useState<number | null>(null);
  const [sizeMaxMb, setSizeMaxMb] = useState<number | null>(null);
  const [filterTime, setFilterTime] = useState<FilterTimeRange>(null);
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
  const { enqueueFiles, activeCount, processingCount, failedCount, setDrawerOpen } = useUploadQueue();
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const reloadAfterUploadRef = useRef<() => Promise<void>>(async () => {});
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [mobileTreeOpen, setMobileTreeOpen] = useState(false);
  const [viewMode, setViewMode] = useViewMode('file-list');
  const gridRef = useRef<HTMLDivElement | null>(null);
  const isMobile = useIsMobile();

  const canUpload =
    can(authorities, PERMISSION_CODES.fileUpload) || can(authorities, PERMISSION_CODES.fileImport);
  const canFolder = can(authorities, PERMISSION_CODES.fileFolder);
  const canManageStorage = can(authorities, PERMISSION_CODES.fileManage);

  /** 管理员可清理孤儿目录：入口在这里放行，最终以后端校验为准 */
  const canManageOrphan = canManageStorage;

  /**
   * 前端粗判孤儿目录：biz 目录带 biz_id 但业务对象已删（接口没回 bizId 时保守当作「在用」），
   * 系统目录名字末尾带短码。真正能不能删由后端 requireOwn 再判一次。
   */
  const isOrphanFolder = (folder: FileFolderItem) => {
    if (folder.ownerType === 'biz') {
      return Boolean(folder.bizId);
    }
    if (folder.ownerType !== 'system') {
      return false;
    }
    return /（[A-Za-z0-9_-]{2,32}）\s*$/.test(folder.name || '');
  };
  const canShare = can(authorities, PERMISSION_CODES.fileShare);
  const canDelete = can(authorities, PERMISSION_CODES.fileDelete);
  const canRestore = can(authorities, PERMISSION_CODES.fileRestore);
  const canViewAllScope = can(authorities, PERMISSION_CODES.fileManage);
  /** 列表范围：有 file:manage 默认看全站，否则只看自己的；不再在界面上切换 */
  const effectiveScope: FileScope = canViewAllScope ? 'admin' : DEFAULT_FILE_SCOPE;
  const selectedFolder = folders.find((folder) => folder.id === folderId) as FolderNode | undefined;
  /**
   * 单个目录能否重命名/删除：普通目录自己可管；系统与业务目录只有「孤儿」才放行。
   * 树与列表视图共用这一份判定，避免两边规则不一致（之前 system 孤儿在列表里没有按钮）。
   */
  const isFolderEditable = (folder: FileFolderItem) => {
    if (!canFolder) return false;
    if (folder.ownerType !== 'system' && folder.ownerType !== 'biz') return true;
    return canManageOrphan && isOrphanFolder(folder);
  };

  /**
   * 左侧树的「能否右键操作」以权限本身为准，不再跟着当前选中目录变：
   * 之前把「当前目录是否可编辑」当成整棵树的总开关，一旦选了系统目录，
   * 全树的右键菜单都消失，孤儿目录也就再也删不掉了。
   * 具体每个节点能不能改，由 FolderTree 内部按 ownerType 逐节点判断。
   */
  const canManageFolder = canFolder;

  /** 当前选中目录本身是否可编辑（用于文件列表里的目录行按钮） */
  const canEditSelectedFolder =
    canFolder && selectedFolder?.ownerType !== 'system' && selectedFolder?.ownerType !== 'biz';
  const canBatch = canDelete || canFolder;
  const showGrid = viewMode === 'grid';

  /** 当前目录的直接下级文件夹：分组态下展示该分组直属一级目录，其余按 parentId 归属 */
  const childFolders = useMemo(() => {
    const isCatalogRoot = (f: FileFolderItem) =>
      f.ownerType === 'system' && f.name === '系统分类' && (!f.parentId || f.parentId === '0');
    const catalogRootIds = new Set(folders.filter(isCatalogRoot).map((f) => f.id));
    const businessSet = new Set(['课程资料', '班级资料', '试卷与题库']);
    if (!folderId && activeGroup) {
      return folders
        .filter((f) => {
          if (isCatalogRoot(f) || f.ownerType === 'user') return false;
          const isTop = !f.parentId || f.parentId === '0' || catalogRootIds.has(f.parentId);
          if (!isTop) return false;
          const isBusiness = businessSet.has((f.name || '').trim());
          return activeGroup === 'business' ? isBusiness : !isBusiness;
        })
        .sort(
          (a, b) =>
            (a.sortCode || 0) - (b.sortCode || 0) ||
            naturalCompareZh(a.name || '', b.name || ''),
        );
    }
    const parentId = folderId ?? ROOT_PARENT_ID;
    return folders
      .filter((folder) => (folder.parentId || ROOT_PARENT_ID) === parentId && folder.id !== folderId && !isCatalogRoot(folder))
      .sort(
        (a, b) =>
          (a.depth || 0) - (b.depth || 0) ||
          (a.sortCode || 0) - (b.sortCode || 0) ||
          naturalCompareZh(a.name || '', b.name || ''),
      );
  }, [folders, folderId, activeGroup]);

  /** 面包屑：沿 parentId 从当前目录回溯到根，目录已被删或查不到时只显示还能找到的层级 */
  const breadcrumbs = useMemo(() => {
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const chain: FileFolderItem[] = [];
    const seen = new Set<string>();
    let cursor = folderId;
    while (cursor && !seen.has(cursor)) {
      const node = byId.get(cursor);
      if (!node) break;
      seen.add(cursor);
      chain.unshift(node);
      cursor = node.parentId && node.parentId !== ROOT_PARENT_ID ? node.parentId : undefined;
    }
    return chain;
  }, [folders, folderId]);

  /** 筛选是否生效：类型走后端跨页过滤，大小、时间对当前页做前端过滤 */
  const filterActive =
    filterKinds.length > 0 || sizeMinMb !== null || sizeMaxMb !== null || Boolean(filterTime?.[0] || filterTime?.[1]);

  const localFilterActive = sizeMinMb !== null || sizeMaxMb !== null || Boolean(filterTime?.[0] || filterTime?.[1]);

  /** 当前页按大小 / 创建时间过滤后的文件；类型已由后端分页筛选 */
  const filteredRows = useMemo(() => {
    if (!localFilterActive) return rows;
    const min = sizeMinMb === null ? undefined : sizeMinMb * 1024 * 1024;
    const max = sizeMaxMb === null ? undefined : sizeMaxMb * 1024 * 1024;
    const from = filterTime?.[0] ? filterTime[0].startOf('day').valueOf() : undefined;
    const to = filterTime?.[1] ? filterTime[1].endOf('day').valueOf() : undefined;
    return rows.filter((row) => {
      const size = Number(row.fileSize);
      if (min !== undefined && !(Number.isFinite(size) && size >= min)) return false;
      if (max !== undefined && !(Number.isFinite(size) && size <= max)) return false;
      if (from !== undefined || to !== undefined) {
        const at = row.createAt ? new Date(row.createAt.replace(' ', 'T')).getTime() : NaN;
        if (!Number.isFinite(at)) return false;
        if (from !== undefined && at < from) return false;
        if (to !== undefined && at > to) return false;
      }
      return true;
    });
  }, [localFilterActive, rows, sizeMaxMb, sizeMinMb, filterTime]);

  const listRows = useMemo<ListRow[]>(
    () => [
      ...childFolders.map((folder) => ({ kind: 'folder' as const, key: 'folder:' + folder.id, folder })),
      ...filteredRows.map((row) => ({ kind: 'file' as const, key: row.id, file: row })),
    ],
    [childFolders, filteredRows],
  );

  const pageFileIds = filteredRows.map((row) => row.id);
  /** 可批量操作的目录：与行内「删除」同一判定（孤儿目录才放行） */
  const isFolderSelectable = (folder: FileFolderItem) => canFolder && isFolderEditable(folder);
  const selectableFolderIds = childFolders.filter(isFolderSelectable).map((f) => f.id);
  const allPageSelected =
    pageFileIds.length + selectableFolderIds.length > 0 &&
    pageFileIds.every((id) => selectedIds.includes(id)) &&
    selectableFolderIds.every((id) => selectedFolderIds.includes(id));

  /** 切换目录：目录树、面包屑、文件夹行、文件夹卡片共用，切换后清空选择并回到第一页 */
  const selectFolder = useCallback((next?: string) => {
    setFolderId(next);
    setActiveGroup(null);
    setSelectedIds([]);
    setSelectedFolderIds([]);
    setPage(1);
  }, []);

  const selectGroup = useCallback((groupKey: string) => {
    if (groupKey === GROUP_BUSINESS_KEY) {
      setFolderId(undefined);
      setActiveGroup('business');
      setSelectedIds([]);
      setSelectedFolderIds([]);
      setPage(1);
    } else if (groupKey === GROUP_MANAGED_KEY) {
      setFolderId(undefined);
      setActiveGroup('managed');
      setSelectedIds([]);
      setSelectedFolderIds([]);
      setPage(1);
    }
  }, []);

  const enqueueUploadEntries = useCallback(
    async (entries: Array<{ file: File; relDir?: string }>) => {
      if (!entries.length) return;
      const folderCache = new Map<string, string>();
      for (const f of folders) {
        const key = `${f.parentId || ''}::${f.name}`;
        folderCache.set(key, f.id);
      }
      const ensureRelFolder = async (relDir?: string): Promise<string | undefined> => {
        if (!relDir) return folderId;
        const segments = relDir.split('/').map((s) => s.trim()).filter(Boolean);
        let parent = folderId;
        for (const seg of segments) {
          const cacheKey = `${parent || ''}::${seg}`;
          const existing = folderCache.get(cacheKey);
          if (existing) {
            parent = existing;
            continue;
          }
          try {
            const created = await createFolder({ name: seg, parentId: parent });
            const nextId = (created as { id?: string } | undefined)?.id;
            if (nextId) {
              folderCache.set(cacheKey, nextId);
              parent = nextId;
            }
          } catch {
            break;
          }
        }
        return parent;
      };

      const inputs = [];
      for (const entry of entries) {
        const targetFolderId = await ensureRelFolder(entry.relDir);
        inputs.push({
          file: entry.file,
          folderId: targetFolderId,
          relPath: entry.relDir ? `${entry.relDir}/${entry.file.name}` : entry.file.name,
          source: 'file-manager' as const,
          sourceLabel: '文件管理',
          returnUrl: '/file',
        });
      }
      await enqueueFiles(inputs);
    },
    [folders, folderId, enqueueFiles],
  );

  const toggleFileSelected = (id: string, checked: boolean) =>
    setSelectedIds((prev) => (checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((item) => item !== id)));

  const marquee = useMarqueeSelection({
    containerRef: gridRef,
    enabled: showGrid && canBatch && listRows.length > 0,
    onSelect: (ids, additive) => {
      const fileIds = ids.filter((id) => !id.startsWith('folder:'));
      setSelectedIds((prev) => (additive ? Array.from(new Set([...prev, ...fileIds])) : fileIds));
    },
  });

  const loadFolderList = useCallback(async () => {
    setFolderLoading(true);
    try {
      const list = await listFolders();
      const normalized = Array.isArray(list) ? list : [];
      setFolders(normalized);
      if (!initializedRoot && normalized.length > 0) {
        const personalRoot = normalized.find((f) => f.ownerType === 'user' && (!f.parentId || f.parentId === '0'));
        if (personalRoot) {
          setFolderId(personalRoot.id);
          setActiveGroup(null);
        }
        setInitializedRoot(true);
      }
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setFolderLoading(false);
    }
  }, [initializedRoot]);

  const loadFiles = useCallback(async () => {
    if (activeGroup && !keyword) {
      setRows([]);
      setTotal(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const sortField: 'name' | 'size' | 'createAt' =
        sortPreset.startsWith('name_') ? 'name' : sortPreset.startsWith('size_') ? 'size' : 'createAt';
      const sortOrder: 'asc' | 'desc' = sortPreset.endsWith('_asc') ? 'asc' : 'desc';
      const params: FilePageParams = {
        current: page,
        pageSize,
        folderId: keyword ? undefined : folderId,
        keyword: keyword || undefined,
        kind: filterKinds.length > 0 ? filterKinds.join(',') : undefined,
        scope: effectiveScope,
        directOnly: !folderId && !keyword,
        excludeManaged: !showManagedFolders,
        sortField,
        sortOrder,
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
  }, [page, pageSize, folderId, activeGroup, keyword, filterKinds, effectiveScope, showManagedFolders, sortPreset]);

  reloadAfterUploadRef.current = async () => {
    await loadFolderList();
    await loadFiles();
  };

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

  useEffect(() => {
    let timer: number | undefined;
    const onUploaded = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void reloadAfterUploadRef.current();
      }, 300);
    };
    window.addEventListener('xuri:upload-completed', onUploaded);
    return () => {
      window.removeEventListener('xuri:upload-completed', onUploaded);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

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

  /** 某个目录是否在当前目录所在的链路上：删除后据此判断要不要退回根目录 */
  const insideFolder = (id: string | undefined, rootId: string) => {
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const seen = new Set<string>();
    let cursor = id;
    while (cursor && !seen.has(cursor)) {
      if (cursor === rootId) return true;
      seen.add(cursor);
      cursor = byId.get(cursor)?.parentId || undefined;
    }
    return false;
  };

  const confirmDeleteFolder = (folder: FileFolderItem) => {
    appModal.confirm({
      title: '删除目录「' + (folder.name || UNNAMED_FOLDER) + '」？',
      content:
        folder.ownerType === 'biz' || folder.ownerType === 'system'
          ? '这个目录对应的考试/题库已经被删除，属于遗留目录。删除后目录进回收站，30 天内可还原；里面的文件也会进回收站。'
          : '该目录及其所有子目录会一起删除；里面的文件会进回收站，30 天内可还原。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          const result = await deleteFolder(folder.id);
          const deletedFolders = Number(result?.folders) || 0;
          const trashedFiles = Number(result?.files) || 0;
          message.success(
            trashedFiles > 0
              ? '已删除 ' + deletedFolders + ' 个目录，' + trashedFiles + ' 个文件已进回收站'
              : '已删除 ' + deletedFolders + ' 个目录',
          );
          await loadFolderList();
          if (insideFolder(folderId, folder.id)) {
            setFolderId(undefined);
            setPage(1);
            setSelectedIds([]);
          } else {
            await loadFiles();
          }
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
      if (affected === 0) {
        message.warning('没有可移入回收站的文件（可能无权限或已被删除）');
      } else if (affected < ids.length) {
        message.warning('已移入回收站 ' + affected + ' 个，另有 ' + (ids.length - affected) + ' 个无权限或已跳过');
      } else {
        message.success('已移入回收站：' + affected + ' 个文件');
      }
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
      await loadFiles();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const downloadSelected = async () => {
    if (zipping || selectedIds.length === 0) return;
    setZipping(true);
    try {
      await downloadFilesZip(selectedIds);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setZipping(false);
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

  const personalRootId = useMemo(
    () => folders.find((f) => f.ownerType === 'user' && (!f.parentId || f.parentId === '0'))?.id,
    [folders],
  );

  /** 面包屑：每级可点击跳转，层级超过四层时省掉中间，只留首尾 */
  const crumbItems = useMemo(() => {
    const crumbOf = (folder: FileFolderItem, isLast: boolean) => ({
      title: isLast ? (
        <span style={{ color: 'var(--bp-text)' }}>{folder.name || UNNAMED_FOLDER}</span>
      ) : (
        <LinkAction onClick={() => selectFolder(folder.id)}>{folder.name || UNNAMED_FOLDER}</LinkAction>
      ),
    });
    if (!breadcrumbs.length && activeGroup) {
      return [
        {
          title: (
            <span style={{ color: 'var(--bp-text)' }}>
              {activeGroup === 'business' ? '教学资料库' : '系统托管资源'}
            </span>
          ),
        },
      ];
    }
    const rootCrumb = {
      title: breadcrumbs.length ? (
        <LinkAction onClick={() => selectFolder(personalRootId)}>我的文件</LinkAction>
      ) : (
        <span style={{ color: 'var(--bp-text)' }}>我的文件</span>
      ),
    };
    if (breadcrumbs.length <= 4) {
      return [rootCrumb, ...breadcrumbs.map((folder, index) => crumbOf(folder, index === breadcrumbs.length - 1))];
    }
    return [
      rootCrumb,
      crumbOf(breadcrumbs[0], false),
      { title: <span style={{ color: 'var(--bp-text-soft)' }}>…</span> },
      ...breadcrumbs.slice(-2).map((folder, index) => crumbOf(folder, index === 1)),
    ];
  }, [breadcrumbs, selectFolder, activeGroup, personalRootId]);

  const childFolderCount = (id: string) => folders.filter((folder) => folder.parentId === id).length;

  /** 列表列：文件夹行与文件行共用同一套列，文件夹行只有名称、类型与操作有内容 */
  const tableColumns: ColumnsType<ListRow> = [
    {
      title: '',
      key: 'icon',
      width: 44,
      align: 'center',
      onCell: () => ({ style: { paddingLeft: 6, paddingRight: 6 } }),
      render: (_: unknown, row: ListRow) =>
        row.kind === 'folder' ? (
          <FolderOutlined style={{ fontSize: 16, color: 'var(--bp-blue)' }} />
        ) : (
          <FileRowIcon file={row.file} />
        ),
    },
    {
      title: '名称',
      key: 'name',
      ellipsis: true,
      render: (_: unknown, row: ListRow) =>
        row.kind === 'folder' ? (
          <LinkAction title="进入目录" onClick={() => selectFolder(row.folder.id)}>
            {row.folder.name || UNNAMED_FOLDER}
          </LinkAction>
        ) : (
          <LinkAction onClick={() => setPreviewFile(row.file)}>{row.file.originalName || '(未命名)'}</LinkAction>
        ),
    },
    {
      title: '大小',
      key: 'size',
      width: 100,
      render: (_: unknown, row: ListRow) => (row.kind === 'folder' ? DASH : formatSize(row.file.fileSize)),
    },
    {
      title: '类型',
      key: 'type',
      width: 100,
      render: (_: unknown, row: ListRow) => {
        if (row.kind === 'folder') return <Tag color="blue">文件夹</Tag>;
        const kind = fileKind(row.file);
        return <Tag color={kind.color}>{kind.label}</Tag>;
      },
    },
    {
      title: '出处',
      key: 'origin',
      width: 120,
      render: (_: unknown, row: ListRow) => {
        if (row.kind === 'folder') return DASH;
        const value = row.file.origin;
        if (!value) return '—';
        const tag = ORIGIN_TAGS[value];
        return tag ? <Tag color={tag.color}>{tag.text}</Tag> : <Tag>{value}</Tag>;
      },
    },
    {
      title: '答卷',
      key: 'answerOwner',
      width: 150,
      render: (_: unknown, row: ListRow) => {
        if (row.kind === 'folder') return DASH;
        const file = row.file;
        if (!file.answererName) return '—';
        const time = formatAnswerAt(file.answerCreateAt);
        return (
          <span style={{ display: 'inline-flex', flexDirection: 'column', lineHeight: 1.35 }}>
            <span>{file.answererName}</span>
            {time && <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{time}</span>}
          </span>
        );
      },
    },
    {
      title: '引用',
      key: 'refCount',
      width: 90,
      render: (_: unknown, row: ListRow) => {
        if (row.kind === 'folder') return DASH;
        const count = Number(row.file.refCount) || 0;
        if (count <= 0) return <span style={{ color: 'var(--bp-text-soft)' }}>无引用</span>;
        return (
          <LinkAction title="查看被引用位置" onClick={() => setRefFile(row.file)}>
            {count}
          </LinkAction>
        );
      },
    },
    {
      title: '创建时间',
      key: 'createAt',
      width: 180,
      render: (_: unknown, row: ListRow) => (row.kind === 'folder' ? DASH : row.file.createAt || '—'),
    },
    {
      title: '操作',
      key: 'ops',
      width: 200,
      render: (_: unknown, row: ListRow) => (
        <Space size={12} wrap>
          {row.kind === 'folder' ? (
            <>
              <LinkAction onClick={() => selectFolder(row.folder.id)}>打开</LinkAction>
              {canFolder && isFolderEditable(row.folder) && (
                <>
                  <LinkAction onClick={() => openRenameFolder(row.folder)}>重命名</LinkAction>
                  <LinkAction style={{ color: 'var(--bp-orange)' }} onClick={() => confirmDeleteFolder(row.folder)}>
                    删除
                  </LinkAction>
                </>
              )}
            </>
          ) : (
            <>
              <LinkAction
                onClick={() =>
                  void downloadFileByUrl(fileUrl(row.file.id), row.file.originalName || 'download').catch((e: Error) =>
                    message.error(e.message),
                  )
                }
              >
                下载
              </LinkAction>
              {canShare && <LinkAction onClick={() => setShareId(row.file.id)}>分享</LinkAction>}
              {canFolder && <LinkAction onClick={() => openMove([row.file.id])}>移动</LinkAction>}
              {canDelete && (
                <Popconfirm
                  title="移入回收站？"
                  description="删除后可在回收站还原。"
                  okText="删除"
                  cancelText="取消"
                  onConfirm={() => void removeFiles([row.file.id])}
                >
                  <LinkAction style={{ color: 'var(--bp-orange)' }}>删除</LinkAction>
                </Popconfirm>
              )}
            </>
          )}
        </Space>
      ),
    },
  ];

  /** 可批量操作的目录：与行内「删除」同一判定（孤儿目录才放行） */
  const toggleFolderSelected = (folderId: string, next: boolean) => {
    setSelectedFolderIds((prev) => (next ? [...new Set([...prev, folderId])] : prev.filter((id) => id !== folderId)));
  };

  /** 批量删除：先删文件夹（含子树），再删文件；任一失败也继续处理剩下的 */
  const removeSelection = async () => {
    const folderIds = [...selectedFolderIds];
    const fileIds = [...selectedIds];
    setSelectedFolderIds([]);
    for (const id of folderIds) {
      try {
        await deleteFolder(id);
      } catch (e) {
        message.error((e as Error).message);
      }
    }
    if (fileIds.length > 0) {
      await removeFiles(fileIds);
    } else {
      await loadFolderList();
      await loadFiles();
    }
  };

  /** 文件夹卡片：整卡点击进入下一层，可批量操作的目录带复选框 */
  const folderCard = (folder: FileFolderItem) => {
    // 系统抽屉与业务归档目录默认不给手动增删改；但管理员可以清理「孤儿目录」
    // （业务对象已删除的归档目录、或认不出考试/题库的自动目录），后端会二次校验。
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
  };

  /** 文件卡片：点开预览，左上角复选框与框选写入同一份 selectedIds */
  const fileCard = (row: FileItem) => {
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
  };

  const resetFilter = () => {
    setFilterKinds([]);
    setSizeMinMb(null);
    setSizeMaxMb(null);
    setFilterTime(null);
    setPage(1);
  };

  const filterContent = (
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
        <ExtensionSlot
          name="file.header.actions"
          slotProps={{
            currentFolderId: folderId,
            canManageStorage,
            canUpload,
            onRefresh: () => {
              void loadFolderList();
              void loadFiles();
            },
            onSelectFolder: selectFolder,
          }}
        />
        {canRestore && (
          <Button icon={<DeleteOutlined />} onClick={() => setTrashOpen(true)}>
            回收站
          </Button>
        )}
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void loadFiles()}>
          刷新
        </Button>
        {canManageStorage && (
          <Button onClick={() => setStorageOpen(true)}>存储与限制</Button>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
        {isMobile ? (
          <div style={{ width: '100%' }}>
            <Button
              size="small"
              block
              onClick={() => setMobileTreeOpen((prev) => !prev)}
              style={{ marginBottom: mobileTreeOpen ? 8 : 0 }}
            >
              {mobileTreeOpen ? '收起目录树' : '展开目录树'}
            </Button>
            {mobileTreeOpen && (
              <LeftRail mobile={isMobile}>
                <RailSection title="目录">
                  <FolderTree
                    folders={folders}
                    selectedId={folderId}
                    selectedGroupKey={activeGroup === 'business' ? GROUP_BUSINESS_KEY : activeGroup === 'managed' ? GROUP_MANAGED_KEY : undefined}
                    loading={folderLoading}
                    canManage={canManageFolder}
                    showManagedFolders={canManageStorage && showManagedFolders}
                    onSelect={(id) => {
                      selectFolder(id);
                      setMobileTreeOpen(false);
                    }}
                    onCreateChild={openCreateFolder}
                    onRename={openRenameFolder}
                    onDelete={confirmDeleteFolder}
                    onGroupSelect={(gk) => {
                      selectGroup(gk);
                      setMobileTreeOpen(false);
                    }}
                  />
                  {canManageStorage && (
                    <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px dashed var(--bp-line-soft)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--bp-text-soft)' }}>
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
                      setMobileTreeOpen(false);
                    },
                    onRefresh: () => {
                      void loadFolderList();
                      void loadFiles();
                    },
                  }}
                />
              </LeftRail>
            )}
          </div>
        ) : (
          <LeftRail mobile={false} storageKey="file-manager">
            <RailSection title="目录">
              <FolderTree
                folders={folders}
                selectedId={folderId}
                selectedGroupKey={activeGroup === 'business' ? GROUP_BUSINESS_KEY : activeGroup === 'managed' ? GROUP_MANAGED_KEY : undefined}
                loading={folderLoading}
                canManage={canManageFolder}
                showManagedFolders={canManageStorage && showManagedFolders}
                onSelect={selectFolder}
                onCreateChild={openCreateFolder}
                onRename={openRenameFolder}
                onDelete={confirmDeleteFolder}
                onGroupSelect={selectGroup}
              />
              {canManageStorage && (
                <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px dashed var(--bp-line-soft)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--bp-text-soft)' }}>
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
                onSelect: selectFolder,
                onRefresh: () => {
                  void loadFolderList();
                  void loadFiles();
                },
              }}
            />
          </LeftRail>
        )}

        <div
          style={{ flex: '1 1 520px', minWidth: 0, maxWidth: '100%' }}
          onDragOver={(e) => {
            if (!canUpload) return;
            e.preventDefault();
            if (!draggingFiles) setDraggingFiles(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setDraggingFiles(false);
          }}
          onDrop={(e) => {
            if (!canUpload) return;
            e.preventDefault();
            setDraggingFiles(false);
            const dropped = Array.from(e.dataTransfer?.files || []);
            if (!dropped.length) {
              message.warning('未获取到文件内容；如从网盘拖拽，请先同步到本地或点击「上传」');
              return;
            }
            void enqueueUploadEntries(dropped.map((f) => ({ file: f })));
          }}
        >
          <Card
            className="bp-card bp-corners"
            style={{
              border: draggingFiles ? '2px dashed var(--xuri-color-accent)' : '1px solid var(--bp-line)',
              background: 'var(--bp-panel)',
            }}
          >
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
                  onRefresh: () => {
                    void loadFolderList();
                    void loadFiles();
                  },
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
                  <Button
                    icon={<FolderAddOutlined />}
                    onClick={() => folderInputRef.current?.click()}
                  >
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

            {filterActive && (
              <div
                style={{
                  display: 'flex',
                  gap: 10,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  fontSize: 11,
                  color: 'var(--bp-text-soft)',
                  marginBottom: 8,
                }}
              >
                <span>
                  筛选结果：本页 {filteredRows.length} / {rows.length} 个文件（仅筛当前页）
                </span>
                <LinkAction onClick={resetFilter}>清除筛选</LinkAction>
              </div>
            )}

            {showGrid ? (
              <Spin spinning={loading || !authReady}>
                {listRows.length ? (
                  <>
                    {canBatch && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                        <Checkbox
                          checked={allPageSelected}
                          indeterminate={!allPageSelected && selectedIds.length + selectedFolderIds.length > 0}
                          onChange={() => {
                            if (allPageSelected) {
                              setSelectedIds([]);
                              setSelectedFolderIds([]);
                            } else {
                              setSelectedIds(pageFileIds);
                              setSelectedFolderIds(selectableFolderIds);
                            }
                          }}
                        >
                          {allPageSelected ? '取消全选' : '全选本页'}
                        </Checkbox>
                        <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
                          已选 {selectedIds.length} / 本页 {filteredRows.length}
                          {childFolders.length > 0 ? '（文件夹不参与批量操作，请用行内「删除」）' : ''}
                        </span>
                      </div>
                    )}
                    <ListGrid containerRef={gridRef} minWidth={190} gap={10}>
                      <MarqueeOverlay rect={marquee.rect} />
                      {childFolders.map(folderCard)}
                      {filteredRows.map(fileCard)}
                    </ListGrid>
                  </>
                ) : (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      filterActive ? '没有符合筛选条件的文件（仅筛当前页）' : keyword ? '没有匹配的文件' : '这个目录还没有文件'
                    }
                  />
                )}
              </Spin>
            ) : (
              <Table<ListRow>
                rowKey="key"
                size="small"
                loading={loading || !authReady}
                dataSource={listRows}
                components={TABLE_COMPONENTS}
                scroll={{ x: 1084 }}
                onRow={(row) => (row.kind === 'folder' ? { style: { background: 'var(--bp-panel-soft)' } } : {})}
                locale={{
                  emptyText: (
                    <Empty
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description={
                        filterActive ? '没有符合筛选条件的文件（仅筛当前页）' : keyword ? '没有匹配的文件' : '这个目录还没有文件'
                      }
                    />
                  ),
                }}
                rowSelection={{
                  selectedRowKeys: [...selectedIds, ...selectedFolderIds.map((id) => 'folder:' + id)],
                  getCheckboxProps: (row) => ({
                    disabled: row.kind === 'folder' ? !isFolderSelectable(row.folder) : !canBatch,
                  }),
                  onChange: (keys) => {
                    const names = keys.map(String);
                    setSelectedIds(names.filter((key) => !key.startsWith('folder:')));
                    setSelectedFolderIds(names.filter((key) => key.startsWith('folder:')).map((key) => key.slice(7)));
                  },
                }}
                pagination={false}
                columns={tableColumns}
              />
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
              <Pagination
                current={page}
                pageSize={pageSize}
                total={total}
                showSizeChanger
                pageSizeOptions={[20, 50, 100]}
                showTotal={(count) => '共 ' + count + ' 个文件'}
                onChange={(nextPage, nextSize) => {
                  setPage(nextPage);
                  setPageSize(nextSize);
                }}
              />
            </div>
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

      <TrashPanel
        open={trashOpen}
        onClose={() => setTrashOpen(false)}
        onChanged={() => {
          void loadFolderList();
          void loadFiles();
        }}
        folders={folders}
      />
      <ShareModal open={Boolean(shareId)} fileId={shareId} onClose={() => setShareId(undefined)} />
      <RefDrawer
        open={Boolean(refFile)}
        fileId={refFile?.id}
        fileName={refFile?.originalName}
        onClose={() => setRefFile(undefined)}
      />
      <FilePreview open={Boolean(previewFile)} file={previewFile} onClose={() => setPreviewFile(undefined)} />
      <Drawer
        open={storageOpen}
        onClose={() => setStorageOpen(false)}
        size={isMobile ? '100%' : 720}
        title="存储与上传限制"
        extra={
          <Button
            size="small"
            type="link"
            onClick={() => {
              setStorageOpen(false);
              navigate('/system/setting?tab=storage');
            }}
          >
            去系统设置统一配置
          </Button>
        }
        destroyOnHidden
      >
        <StoragePolicyPanel defaultTab="usage" />
      </Drawer>
    </div>
  );
}
