// 项目列表移动端卡片视图组件。
import { Button, Checkbox, Dropdown, Pagination, Popconfirm, Spin, Tag } from 'antd';
import type { ReactNode } from 'react';
import { appModal } from '../../utils/antdFeedback';
import type { ProjectMode, ProjectView } from '../../api';
import type { ProjectSetting } from '../../schema/project';
import LinkAction from '../../components/LinkAction';

type ProjectRow = ProjectView & { setting?: ProjectSetting; category?: string };

const MODE_LABEL: Record<ProjectMode, string> = {
  survey: '问卷',
  exam: '考试',
  folder: '文件夹',
};

const MODE_COLOR: Record<ProjectMode, string> = {
  survey: 'blue',
  exam: 'orange',
  folder: 'default',
};

export function ProjectMobileList(props: {
  loading: boolean;
  gridRows: ProjectRow[];
  emptyNode: ReactNode;
  canBatch: boolean;
  selectedKeys: string[];
  toggleSelected: (id: string, checked: boolean) => void;
  canDetail: boolean;
  canUpdate: boolean;
  canCreate: boolean;
  canData: boolean;
  canReport: boolean;
  canPublish: boolean;
  canPartner: boolean;
  canDelete: boolean;
  enterFolder: (row: ProjectRow) => void;
  navigate: (to: string) => void;
  copyLink: (row: ProjectRow) => Promise<void>;
  copyLinkLabel: (row: ProjectRow) => string;
  mobileHasActions: (row: ProjectRow) => boolean;
  openRename: (row: ProjectRow) => void;
  remove: (row: ProjectRow) => Promise<void> | void;
  setFolderAuth: (row: ProjectRow) => void;
  setCopyTarget: (row: ProjectRow) => void;
  setExportTarget: (row: ProjectRow) => void;
  setStatus: (row: ProjectRow, status: 0 | 1) => Promise<void>;
  page: number;
  pageSize: number;
  total: number;
  setPage: (p: number) => void;
  setPageSize: (s: number) => void;
}) {
  const {
    loading,
    gridRows,
    emptyNode,
    canBatch,
    selectedKeys,
    toggleSelected,
    canDetail,
    canUpdate,
    canCreate,
    canData,
    canReport,
    canPublish,
    canPartner,
    canDelete,
    enterFolder,
    navigate,
    copyLink,
    copyLinkLabel,
    mobileHasActions,
    openRename,
    remove,
    setFolderAuth,
    setCopyTarget,
    setExportTarget,
    setStatus,
    page,
    pageSize,
    total,
    setPage,
    setPageSize,
  } = props;

  return (
    <>
      <Spin spinning={loading}>
        {gridRows.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {gridRows.map((row) => (
              <div
                key={row.id}
                className="bp-card"
                style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {canBatch && row.mode !== 'folder' && (
                    <Checkbox
                      checked={selectedKeys.includes(row.id)}
                      onChange={(e) => toggleSelected(row.id, e.target.checked)}
                    />
                  )}
                  <LinkAction
                    style={{
                      flex: 1,
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      fontSize: 14,
                    }}
                    onClick={() =>
                      row.mode === 'folder'
                        ? enterFolder(row)
                        : navigate(canUpdate ? `/survey/${row.id}/edit` : `/survey/${row.id}`)
                    }
                  >
                    {row.name || '(未命名)'}
                  </LinkAction>
                  <Tag color={row.mode ? MODE_COLOR[row.mode] ?? 'default' : 'default'}>
                    {row.mode ? MODE_LABEL[row.mode] ?? row.mode : '—'}
                  </Tag>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 12,
                    color: 'var(--bp-text-soft)',
                  }}
                >
                  {row.mode === 'folder' ? (
                    <span>{row.total ?? 0} 项</span>
                  ) : (
                    <>
                      <Tag color={row.status === 1 ? 'success' : 'default'}>
                        {row.status === 1 ? '收集中' : '未发布'}
                      </Tag>
                      <span>{row.total ?? 0} 份答卷</span>
                      <div style={{ flex: 1 }} />
                      <LinkAction onClick={() => void copyLink(row)}>{copyLinkLabel(row)}</LinkAction>
                    </>
                  )}
                </div>

                {mobileHasActions(row) && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    {row.mode === 'folder' ? (
                      <>
                        <Button
                          type="primary"
                          style={{ flex: 1, height: 38, paddingInline: 0 }}
                          onClick={() => enterFolder(row)}
                        >
                          进入
                        </Button>
                        {canUpdate && (
                          <Button
                            style={{ flex: 1, height: 38, paddingInline: 0 }}
                            onClick={() => openRename(row)}
                          >
                            重命名
                          </Button>
                        )}
                        {canDelete && (
                          <Popconfirm
                            title={`删除「${row.name || ''}」？`}
                            description="删除后可在回收站找回。"
                            okText="删除"
                            cancelText="取消"
                            onConfirm={() => remove(row)}
                          >
                            <Button danger style={{ flex: 1, height: 38, paddingInline: 0 }}>
                              删除
                            </Button>
                          </Popconfirm>
                        )}
                        {canPartner && (
                          <Button
                            style={{ flex: 1, height: 38, paddingInline: 0 }}
                            onClick={() => setFolderAuth(row)}
                          >
                            授权
                          </Button>
                        )}
                      </>
                    ) : (
                      <>
                        {canData &&
                          (() => {
                            const pending = Number((row as { pendingCount?: number }).pendingCount ?? 0);
                            return (
                              <Button
                                style={{ flex: 1, height: 40, paddingInline: 0 }}
                                onClick={() =>
                                  navigate(`/survey/${row.id}/data${pending > 0 ? '?gradeStatus=pending' : ''}`)
                                }
                              >
                                {pending > 0 ? `待批改 ${pending}` : '数据'}
                              </Button>
                            );
                          })()}
                        {canReport && (
                          <Button
                            style={{ flex: 1, height: 40, paddingInline: 0 }}
                            onClick={() => navigate(`/survey/${row.id}/report`)}
                          >
                            统计
                          </Button>
                        )}
                        <Dropdown
                          trigger={['click']}
                          menu={{
                            items: [
                              canDetail ? { key: 'setting', label: '设置' } : null,
                              canUpdate ? { key: 'edit', label: '编辑' } : null,
                              canCreate ? { key: 'copy', label: '复制' } : null,
                              canDetail ? { key: 'export', label: '导出' } : null,
                              canPartner ? { key: 'auth', label: '授权' } : null,
                              canPublish
                                ? { key: 'status', label: row.status === 1 ? '关闭（停止收集）' : '开启' }
                                : null,
                              canDelete ? { key: 'delete', label: '删除', danger: true } : null,
                            ].filter(Boolean) as { key: string; label: string; danger?: boolean }[],
                            onClick: ({ key }) => {
                              if (key === 'setting') navigate(`/survey/${row.id}`);
                              if (key === 'edit') navigate(`/survey/${row.id}/edit`);
                              if (key === 'copy') setCopyTarget(row);
                              if (key === 'export') setExportTarget(row);
                              if (key === 'auth') navigate(`/survey/${row.id}`);
                              if (key === 'status') void setStatus(row, row.status === 1 ? 0 : 1);
                              if (key === 'delete') {
                                appModal.confirm({
                                  title: `删除「${row.name || ''}」？`,
                                  content: '删除后可在回收站找回。',
                                  okText: '删除',
                                  cancelText: '取消',
                                  okButtonProps: { danger: true },
                                  onOk: () => void remove(row),
                                });
                              }
                            },
                          }}
                        >
                          <Button style={{ flex: 1, height: 40, paddingInline: 0 }}>更多</Button>
                        </Dropdown>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          emptyNode
        )}
      </Spin>
      {gridRows.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginTop: 12,
          }}
        >
          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>共 {total} 项</span>
          {total > pageSize && (
            <Pagination
              simple
              current={page}
              pageSize={pageSize}
              total={total}
              onChange={(p, s) => {
                setPage(p);
                setPageSize(s);
              }}
            />
          )}
        </div>
      )}
    </>
  );
}
