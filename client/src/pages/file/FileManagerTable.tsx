// 文件管理桌面端表格列定义生成器。
import { Popconfirm, Space, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { FolderOutlined } from '@ant-design/icons';
import { appMessage as message } from '../../utils/antdFeedback';
import LinkAction from '../../components/LinkAction';
import { downloadFileByUrl, fileUrl, type FileFolderItem, type FileItem } from '../../api/file';
import {
  DASH,
  FileRowIcon,
  ORIGIN_TAGS,
  UNNAMED_FOLDER,
  fileKind,
  formatAnswerAt,
  formatSize,
  type ListRow,
} from './fileManagerHelpers';

export function buildFileManagerTableColumns(opts: {
  selectFolder: (id?: string) => void;
  setPreviewFile: (file: FileItem) => void;
  setRefFile: (file: FileItem) => void;
  canFolder: boolean;
  isFolderEditable: (folder: FileFolderItem) => boolean;
  openRenameFolder: (folder: FileFolderItem) => void;
  confirmDeleteFolder: (folder: FileFolderItem) => void;
  canShare: boolean;
  setShareId: (id: string) => void;
  openMove: (ids: string[]) => void;
  canDelete: boolean;
  removeFiles: (ids: string[]) => Promise<void>;
}): ColumnsType<ListRow> {
  const {
    selectFolder,
    setPreviewFile,
    setRefFile,
    canFolder,
    isFolderEditable,
    openRenameFolder,
    confirmDeleteFolder,
    canShare,
    setShareId,
    openMove,
    canDelete,
    removeFiles,
  } = opts;

  return [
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
}
