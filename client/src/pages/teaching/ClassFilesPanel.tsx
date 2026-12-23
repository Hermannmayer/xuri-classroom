// 班级资料面板：老师上传文件到本班并发布，学员只预览与下载
import { useCallback, useEffect, useState } from 'react';
import { Alert, App, Button, Empty, Modal, Popconfirm, Space, Spin, Table, Upload } from 'antd';
import type { UploadFile } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { FolderOpenOutlined, PlusOutlined, UploadOutlined } from '@ant-design/icons';
import FilePickerModal from '../../components/FilePickerModal';
import { download, get, post } from '../../api';
import { fileUrl, listFolders, uploadFile } from '../../api/file';
import LinkAction from '../../components/LinkAction';
import TableScrollRegion from '../../components/TableScrollRegion';
import { useIsMobile } from '../../hooks/useIsMobile';
import FilePreview from '../../features/file/FilePreview';

interface ClassFileResource {
  id: string;
  classId?: string;
  resourceType?: string;
  resourceId?: string;
  resourceName?: string;
  fileSize?: number;
  fileMimeType?: string;
  assignedBy?: string;
  assignedByName?: string;
}

const DELETED_FILE_NAME = '文件已删除';

function sizeText(bytes?: number): string {
  if (bytes === undefined || bytes === null || !Number.isFinite(Number(bytes))) return '';
  const size = Number(bytes);
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB';
  return (size / 1024 / 1024 / 1024).toFixed(1) + ' GB';
}

function isMissing(row: ClassFileResource) {
  return !row.resourceId || row.resourceName === DELETED_FILE_NAME;
}

function isForbidden(error: unknown) {
  return (error as { code?: number } | undefined)?.code === 403;
}

export default function ClassFilesPanel({ classId, manageable }: { classId: string; manageable: boolean }) {
  const { message } = App.useApp();
  const isMobile = useIsMobile();

  const [rows, setRows] = useState<ClassFileResource[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [forbidden, setForbidden] = useState(false);
  const [previewRow, setPreviewRow] = useState<ClassFileResource>();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [classFolderId, setClassFolderId] = useState<string>();
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>();

  const load = useCallback(async () => {
    if (!classId) {
      setRows([]);
      return;
    }
    setLoading(true);
    setLoadError(undefined);
    try {
      const list = await get<ClassFileResource[]>('/api/teaching/classes/resources', {
        deptId: classId,
        resourceType: 'file',
      });
      setRows(Array.isArray(list) ? list : []);
      setForbidden(false);
    } catch (e) {
      if (isForbidden(e)) {
        setForbidden(true);
        setLoadError(undefined);
        setRows([]);
        return;
      }
      const text = (e as Error).message || '读取班级资料失败';
      setLoadError(text);
      message.error(text);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [classId, message]);

  useEffect(() => {
    if (!classId || !manageable) {
      setClassFolderId(undefined);
      return;
    }
    void listFolders()
      .then((list) => {
        const matched = (Array.isArray(list) ? list : []).find(
          (f) => f.ownerType === 'dept' && f.ownerId === classId,
        );
        setClassFolderId(matched?.id);
      })
      .catch(() => setClassFolderId(undefined));
  }, [classId, manageable]);

  useEffect(() => {
    void load();
  }, [load]);

  const downloadRow = async (row: ClassFileResource) => {
    if (!row.resourceId) return;
    try {
      await download(fileUrl(row.resourceId), undefined, row.resourceName || '班级资料');
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const cancelAssign = async (row: ClassFileResource) => {
    try {
      await post('/api/teaching/classes/resources/delete', { id: row.id });
      message.success('已取消资料「' + (row.resourceName || '该资料') + '」');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const submitUpload = async () => {
    if (uploading) return;
    const files: File[] = [];
    fileList.forEach((item) => {
      if (item.originFileObj) files.push(item.originFileObj);
    });
    if (files.length === 0) {
      message.warning('请选择要上传的文件');
      return;
    }
    setUploading(true);
    setProgress({ done: 0, total: files.length });
    const ids: string[] = [];
    let failed = 0;
    try {
      for (let index = 0; index < files.length; index += 1) {
        try {
          const created = await uploadFile(files[index]);
          if (created?.id) ids.push(created.id);
          else failed += 1;
        } catch {
          failed += 1;
        }
        setProgress({ done: index + 1, total: files.length });
      }
      if (ids.length === 0) {
        message.error('文件上传失败，请重试');
        return;
      }
      await post('/api/teaching/classes/resources/assign', {
        classId,
        resourceType: 'file',
        resourceIds: ids,
      });
      if (failed > 0) message.warning('已发布 ' + ids.length + ' 份资料，' + failed + ' 份上传失败');
      else message.success('已发布 ' + ids.length + ' 份资料');
      setUploadOpen(false);
      setFileList([]);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setUploading(false);
      setProgress(undefined);
    }
  };

  const columns: ColumnsType<ClassFileResource> = [
    {
      title: '文件名',
      dataIndex: 'resourceName',
      ellipsis: true,
      render: (value: string | undefined, row: ClassFileResource) =>
        isMissing(row) ? (
          <span style={{ color: 'var(--bp-text-soft)' }}>{value || DELETED_FILE_NAME}</span>
        ) : (
          value || '—'
        ),
    },
    {
      title: '大小',
      dataIndex: 'fileSize',
      width: 100,
      render: (value?: number) => sizeText(value) || '—',
    },
    {
      title: '上传人',
      dataIndex: 'assignedByName',
      width: 120,
      render: (value?: string) => value || '—',
    },
    {
      title: '操作',
      key: 'ops',
      width: manageable ? 210 : 130,
      render: (_: unknown, row: ClassFileResource) => (
        <Space size={9} wrap>
          {!isMissing(row) && <LinkAction onClick={() => setPreviewRow(row)}>预览</LinkAction>}
          {!isMissing(row) && <LinkAction onClick={() => void downloadRow(row)}>下载</LinkAction>}
          {manageable && (
            <Popconfirm
              title={'取消资料「' + (row.resourceName || '该资料') + '」？'}
              description="只解除本班的资料分配，不会删除文件本身。"
              okText="取消资料"
              okButtonProps={{ danger: true }}
              cancelText="返回"
              onConfirm={() => cancelAssign(row)}
            >
              <LinkAction style={{ color: 'var(--bp-orange)' }}>取消资料</LinkAction>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  const filePreview = previewRow
    ? {
        id: previewRow.resourceId || '',
        originalName: previewRow.resourceName || '班级资料',
        fileSize: previewRow.fileSize,
      }
    : undefined;

  return (
    <div>
      {manageable && !forbidden && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
            {rows.length > 0 ? '共 ' + rows.length + ' 份资料' : ''}
          </span>
          <div style={{ flex: 1 }} />
          <Button size="small" icon={<FolderOpenOutlined />} onClick={() => setPickerOpen(true)}>
            从文件库添加
          </Button>
          <Button
            size="small"
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              setFileList([]);
              setUploadOpen(true);
            }}
          >
            上传并发布
          </Button>
        </div>
      )}

      {loadError && <Alert type="warning" showIcon style={{ marginBottom: 10 }} title={loadError} />}

      {forbidden ? (
        <Alert
          type="info"
          showIcon
          title="没有权限查看本班资料"
          description="只有本班成员和班级管理员能查看班级资料。"
        />
      ) : isMobile ? (
        loading ? (
          <div style={{ padding: 24, textAlign: 'center' }}>
            <Spin />
          </div>
        ) : rows.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="本班还没有资料" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rows.map((row) => (
              <div key={row.id} className="bp-card" style={{ padding: 12 }}>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    color: isMissing(row) ? 'var(--bp-text-soft)' : undefined,
                  }}
                >
                  {row.resourceName || '—'}
                </div>
                <div style={{ marginTop: 6, fontSize: 11, color: 'var(--bp-text-soft)' }}>
                  {[sizeText(row.fileSize), row.assignedByName].filter(Boolean).join(' · ') || '—'}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
                  {!isMissing(row) && (
                    <Button size="small" onClick={() => setPreviewRow(row)}>
                      预览
                    </Button>
                  )}
                  {!isMissing(row) && (
                    <Button size="small" onClick={() => void downloadRow(row)}>
                      下载
                    </Button>
                  )}
                  {manageable && (
                    <Popconfirm
                      title={'取消资料「' + (row.resourceName || '该资料') + '」？'}
                      description="只解除本班的资料分配，不会删除文件本身。"
                      okText="取消资料"
                      okButtonProps={{ danger: true }}
                      cancelText="返回"
                      onConfirm={() => cancelAssign(row)}
                    >
                      <Button size="small" danger>
                        取消资料
                      </Button>
                    </Popconfirm>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <TableScrollRegion label="班级资料（可横向滚动）">
          <Table<ClassFileResource>
            rowKey="id"
            size="small"
            loading={loading}
            dataSource={rows}
            columns={columns}
            pagination={{ pageSize: 8, hideOnSinglePage: true, size: 'small' }}
            locale={{
              emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="本班还没有资料" />,
            }}
          />
        </TableScrollRegion>
      )}

      <Modal
        title="上传并发布班级资料"
        open={uploadOpen}
        onCancel={() => setUploadOpen(false)}
        onOk={() => void submitUpload()}
        confirmLoading={uploading}
        okText="上传并发布"
        cancelText="取消"
        width="min(560px, 94vw)"
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', lineHeight: 1.9, marginBottom: 10 }}>
          选好文件后点「上传并发布」：先把文件存进文件库，再挂到本班；学员能在班级里预览与下载。
        </div>
        <Upload
          multiple
          fileList={fileList}
          beforeUpload={() => false}
          onChange={({ fileList: next }) => setFileList(next)}
          disabled={uploading}
        >
          <Button icon={<UploadOutlined />} disabled={uploading}>
            选择文件
          </Button>
        </Upload>
        {progress && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--bp-text-soft)' }}>
            正在上传 {progress.done}/{progress.total}…
          </div>
        )}
      </Modal>

      <FilePickerModal
        open={pickerOpen}
        title="选择文件库资料"
        folderId={classFolderId}
        contextKey={`class:${classId}`}
        multiple
        onCancel={() => setPickerOpen(false)}
        onOk={async (ids) => {
          setPickerOpen(false);
          if (!ids.length) return;
          let added = 0;
          try {
            for (const fileId of ids) {
              await post('/api/teaching/classes/resources', {
                deptId: classId,
                resourceType: 'file',
                resourceId: fileId,
              });
              added += 1;
            }
            message.success(`已添加 ${added} 份资料到本班`);
          } catch (e) {
            message.error((e as Error).message || (added > 0 ? `已添加 ${added} 份，部分资料添加失败` : '添加资料失败'));
          } finally {
            if (added > 0) {
              await load();
            }
          }
        }}
      />

      <FilePreview open={Boolean(previewRow)} file={filePreview} onClose={() => setPreviewRow(undefined)} />
    </div>
  );
}
