// 项目列表桌面表格组件（含行内操作与分页）。
import type { Dispatch, SetStateAction } from 'react';
import { Empty, Popconfirm, Space, Table, Tag } from 'antd';
import { FolderOutlined } from '@ant-design/icons';
import type { ProjectMode, ProjectView } from '../../api';
import LinkAction from '../../components/LinkAction';
import { pager } from '../../components/DataTable';

export interface ProjectTableRow extends ProjectView {
  pendingCount?: number;
}

const MODE_LABEL: Record<string, string> = {
  survey: '问卷',
  exam: '考试',
  folder: '文件夹',
};

const MODE_COLOR: Record<string, string> = {
  survey: 'blue',
  exam: 'orange',
  folder: 'default',
};

export function ProjectDesktopTable(props: {
  loading: boolean;
  tableRows: ProjectTableRow[];
  canBatch: boolean;
  selectedKeys: string[];
  setSelectedKeys: (keys: string[]) => void;
  keyword: string;
  page: number;
  pageSize: number;
  total: number;
  setPage: Dispatch<SetStateAction<number>>;
  setPageSize: Dispatch<SetStateAction<number>>;
  canDetail: boolean;
  canUpdate: boolean;
  canCreate: boolean;
  canData: boolean;
  canReport: boolean;
  canPublish: boolean;
  canPartner: boolean;
  canDelete: boolean;
  enterFolder: (row: ProjectTableRow) => void;
  navigate: (to: string) => void;
  setCopyTarget: (row: ProjectTableRow) => void;
  setExportTarget: (row: ProjectTableRow) => void;
  copyLink: (row: ProjectTableRow) => Promise<void> | void;
  copyLinkLabel: (row: ProjectTableRow) => string;
  setStatus: (row: ProjectTableRow, status: 0 | 1) => Promise<void> | void;
  setFolderAuth: (row: ProjectTableRow) => void;
  openRename: (row: ProjectTableRow) => void;
  remove: (row: ProjectTableRow) => Promise<void> | void;
}) {
  const {
    loading,
    tableRows,
    canBatch,
    selectedKeys,
    setSelectedKeys,
    keyword,
    page,
    pageSize,
    total,
    setPage,
    setPageSize,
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
    setCopyTarget,
    setExportTarget,
    copyLink,
    copyLinkLabel,
    setStatus,
    setFolderAuth,
    openRename,
    remove,
  } = props;

  return (
    <Table<ProjectTableRow>
      rowKey="id"
      className="survey-project-table"
      size="small"
      loading={loading}
      dataSource={tableRows}
      scroll={{ x: 1040 }}
      rowSelection={
        canBatch
          ? {
              selectedRowKeys: selectedKeys,
              onChange: (keys) => setSelectedKeys(keys.map(String)),
              getCheckboxProps: (row) => ({ disabled: row.mode === 'folder' }),
            }
          : undefined
      }
      locale={{
        emptyText: (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={keyword ? '没有匹配的结果' : '还没有考试，点右上角「新建」开始'}
          />
        ),
      }}
      pagination={pager(page, pageSize, total, setPage, setPageSize, (n) => `共 ${n} 项`)}
      columns={[
        {
          title: '名称',
          dataIndex: 'name',
          ellipsis: true,
          render: (_: unknown, row) =>
            row.mode === 'folder' ? (
              <Space style={{ cursor: 'pointer', maxWidth: '100%' }} onClick={() => enterFolder(row)}>
                <FolderOutlined style={{ color: 'var(--bp-text-soft)' }} />
                <span
                  title={row.name}
                  style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {row.name}
                </span>
              </Space>
            ) : (
              <LinkAction
                title={row.name}
                style={{
                  display: 'inline-block',
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  verticalAlign: 'bottom',
                }}
                onClick={() => navigate(canUpdate ? `/survey/${row.id}/edit` : `/survey/${row.id}`)}
              >
                {row.name || '(未命名)'}
              </LinkAction>
            ),
        },
        {
          title: '类型',
          dataIndex: 'mode',
          width: 78,
          render: (mode: ProjectMode) => (
            <Tag color={MODE_COLOR[mode] ?? 'default'}>{MODE_LABEL[mode] ?? mode}</Tag>
          ),
        },
        {
          title: '分类',
          dataIndex: 'category',
          width: 110,
          ellipsis: true,
          render: (value: string | undefined, row) =>
            row.mode === 'folder' ? (
              <span style={{ color: 'var(--bp-text-soft)' }}>—</span>
            ) : (
              value || <span style={{ color: 'var(--bp-text-soft)' }}>未分类</span>
            ),
        },
        {
          title: '状态',
          dataIndex: 'status',
          width: 86,
          render: (status: number, row) =>
            row.mode === 'folder' ? (
              <span style={{ color: 'var(--bp-text-soft)' }}>{row.total ?? 0} 项</span>
            ) : (
              <Tag color={status === 1 ? 'success' : 'default'}>{status === 1 ? '已发布' : '未发布'}</Tag>
            ),
        },
        {
          title: '答卷',
          dataIndex: 'total',
          width: 76,
          render: (v: number, row) => (row.mode === 'folder' ? '—' : `${v ?? 0} 份`),
        },
        {
          title: '创建时间',
          dataIndex: 'createAt',
          width: 150,
          render: (value: string | undefined, row) =>
            row.mode === 'folder' ? <span style={{ color: 'var(--bp-text-soft)' }}>—</span> : value,
        },
        {
          title: '操作',
          width: 460,
          render: (_: unknown, row) => (
            <Space size={10} wrap>
              {row.mode === 'folder' && <LinkAction onClick={() => enterFolder(row)}>进入</LinkAction>}
              {row.mode !== 'folder' && (
                <>
                  {canDetail && (
                    <LinkAction onClick={() => navigate(`/survey/${row.id}`)}>设置</LinkAction>
                  )}
                  {canUpdate && (
                    <LinkAction onClick={() => navigate(`/survey/${row.id}/edit`)}>编辑</LinkAction>
                  )}
                  {canCreate && (
                    <LinkAction onClick={() => setCopyTarget(row)}>复制</LinkAction>
                  )}
                  {canDetail && (
                    <LinkAction onClick={() => setExportTarget(row)}>导出</LinkAction>
                  )}
                  {canData && (
                    <LinkAction
                      onClick={() =>
                        navigate(
                          `/survey/${row.id}/data${
                            Number(row.pendingCount ?? 0) > 0 ? '?gradeStatus=pending' : ''
                          }`,
                        )
                      }
                    >
                      {Number(row.pendingCount ?? 0) > 0 ? `待批改 ${Number(row.pendingCount)}` : '批改'}
                    </LinkAction>
                  )}
                  {canReport && (
                    <LinkAction onClick={() => navigate(`/survey/${row.id}/report`)}>统计</LinkAction>
                  )}
                  <LinkAction onClick={() => void copyLink(row)}>{copyLinkLabel(row)}</LinkAction>
                  {canPublish &&
                    (row.status === 1 ? (
                      <Popconfirm
                        title="关闭后学员将无法打开答题链接"
                        description="已收集的答卷不受影响，可随时重新开启。"
                        okText="关闭"
                        cancelText="取消"
                        onConfirm={() => setStatus(row, 0)}
                      >
                        <LinkAction style={{ color: 'var(--bp-orange)' }}>关闭</LinkAction>
                      </Popconfirm>
                    ) : (
                      <LinkAction onClick={() => setStatus(row, 1)}>开启</LinkAction>
                    ))}
                </>
              )}
              {canPartner && (
                <LinkAction
                  onClick={() =>
                    row.mode === 'folder' ? setFolderAuth(row) : navigate(`/survey/${row.id}`)
                  }
                >
                  授权
                </LinkAction>
              )}
              {canUpdate && <LinkAction onClick={() => openRename(row)}>重命名</LinkAction>}
              {canDelete && (
                <Popconfirm
                  title={`删除「${row.name || ''}」？`}
                  description="删除后可在回收站找回。"
                  okText="删除"
                  cancelText="取消"
                  onConfirm={() => remove(row)}
                >
                  <LinkAction style={{ color: 'var(--bp-orange)' }}>删除</LinkAction>
                </Popconfirm>
              )}
            </Space>
          ),
        },
      ]}
    />
  );
}
