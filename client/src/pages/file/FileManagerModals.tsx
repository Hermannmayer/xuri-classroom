// 文件管理页面弹窗、抽屉与预览/回收站挂载容器。
import { Button, Drawer, Input, Modal } from 'antd';
import type { FileFolderItem, FileItem } from '../../api/file';
import FolderTree from '../../components/FolderTree';
import TrashPanel from './TrashPanel';
import ShareModal from './ShareModal';
import RefDrawer from './RefDrawer';
import FilePreview from '../../features/file/FilePreview';
import StoragePolicyPanel from '../../features/storage/StoragePolicyPanel';

export function FileManagerModals(props: {
  isMobile: boolean;
  folders: FileFolderItem[];
  folderForm?: { mode: 'create' | 'rename'; id?: string; parentId?: string };
  setFolderForm: (val: undefined) => void;
  folderName: string;
  setFolderName: (val: string) => void;
  folderParentName: string;
  savingFolder: boolean;
  submitFolder: () => Promise<void>;
  moveOpen: boolean;
  setMoveOpen: (open: boolean) => void;
  moveIds: string[];
  moveTarget?: string;
  setMoveTarget: (id?: string) => void;
  moving: boolean;
  submitMove: () => Promise<void>;
  trashOpen: boolean;
  setTrashOpen: (open: boolean) => void;
  onRefresh: () => void;
  shareId?: string;
  setShareId: (id?: string) => void;
  refFile?: FileItem;
  setRefFile: (file?: FileItem) => void;
  previewFile?: FileItem;
  setPreviewFile: (file?: FileItem) => void;
  storageOpen: boolean;
  setStorageOpen: (open: boolean) => void;
  navigate: (to: string) => void;
}) {
  const {
    isMobile,
    folders,
    folderForm,
    setFolderForm,
    folderName,
    setFolderName,
    folderParentName,
    savingFolder,
    submitFolder,
    moveOpen,
    setMoveOpen,
    moveIds,
    moveTarget,
    setMoveTarget,
    moving,
    submitMove,
    trashOpen,
    setTrashOpen,
    onRefresh,
    shareId,
    setShareId,
    refFile,
    setRefFile,
    previewFile,
    setPreviewFile,
    storageOpen,
    setStorageOpen,
    navigate,
  } = props;

  return (
    <>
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

      <TrashPanel open={trashOpen} onClose={() => setTrashOpen(false)} onChanged={onRefresh} folders={folders} />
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
    </>
  );
}
