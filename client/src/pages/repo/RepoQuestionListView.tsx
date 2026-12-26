// 题库题目列表的移动端卡片与桌面表格视图组件。
import { Button, Checkbox, Empty, Pagination, Popconfirm, Space, Spin, Table, Tag } from 'antd';
import type { Dispatch, SetStateAction } from 'react';
import LinkAction from '../../components/LinkAction';
import TableScrollRegion from '../../components/TableScrollRegion';
import RichTextContent from '../../components/RichTextContent';
import { pager, TABLE_COMPONENTS } from '../../components/DataTable';
import type { SurveySchema } from '../../schema/types';

export interface RepoQuestionRow {
  id: string;
  name?: string;
  questionType?: string;
  template?: SurveySchema;
  tag?: string[];
  category?: string;
  mode?: string;
  repoId?: string;
  previewUrl?: string;
  createAt?: string;
  chapter?: string;
  difficulty?: string;
}

const HTML_TAG = /<[a-zA-Z][^>]*>/;
function hasHtmlMarkup(text?: string): boolean {
  return !!text && HTML_TAG.test(text);
}

export function RepoQuestionListView(props: {
  isMobile: boolean;
  loading: boolean;
  rows: RepoQuestionRow[];
  page: number;
  pageSize: number;
  total: number;
  setPage: Dispatch<SetStateAction<number>>;
  setPageSize: Dispatch<SetStateAction<number>>;
  selectedKeys: string[];
  setSelectedKeys: Dispatch<SetStateAction<string[]>>;
  canEdit: boolean;
  canDelete: boolean;
  canImport: boolean;
  hasFilter: boolean;
  typeLabel: Record<string, string>;
  typeColor: Record<string, string>;
  setEditing: (row: RepoQuestionRow) => void;
  removeOne: (row: RepoQuestionRow) => Promise<void> | void;
}) {
  const {
    isMobile,
    loading,
    rows,
    page,
    pageSize,
    total,
    setPage,
    setPageSize,
    selectedKeys,
    setSelectedKeys,
    canEdit,
    canDelete,
    canImport,
    hasFilter,
    typeLabel,
    typeColor,
    setEditing,
    removeOne,
  } = props;

  if (isMobile) {
    return (
      <Spin spinning={loading}>
        {rows.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {rows.map((row, index) => {
              const tags = row.tag?.length ? row.tag : row.template?.tags;
              const score = row.template?.attribute?.examScore;
              return (
                <div key={row.id} className="bp-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {canDelete && (
                      <Checkbox
                        checked={selectedKeys.includes(row.id)}
                        onChange={(e) =>
                          setSelectedKeys((prev) =>
                            e.target.checked ? [...prev, row.id] : prev.filter((id) => id !== row.id),
                          )
                        }
                      />
                    )}
                    <span style={{ color: 'var(--bp-text-soft)', fontSize: 11, flex: '0 0 auto' }}>
                      {(page - 1) * pageSize + index + 1}
                    </span>
                    <Tag color={typeColor[row.questionType ?? ''] ?? 'default'} style={{ flex: '0 0 auto' }}>
                      {typeLabel[row.questionType ?? ''] ?? row.questionType ?? '—'}
                    </Tag>
                    {row.difficulty || row.template?.difficulty ? (
                      <Tag style={{ flex: '0 0 auto' }}>{row.difficulty || row.template?.difficulty}</Tag>
                    ) : null}
                    <div style={{ flex: 1 }} />
                    {score != null && <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{score} 分</span>}
                  </div>
                  <div style={{ fontSize: 14, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
                    {hasHtmlMarkup(row.template?.title) ? (
                      <RichTextContent className="rich-text-content" html={row.template?.title} />
                    ) : (
                      row.template?.title || row.name || '(无题干)'
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 11, color: 'var(--bp-text-soft)' }}>
                    <span>{row.chapter || row.template?.chapter || '未分章节'}</span>
                    <span>{row.createAt || '—'}</span>
                  </div>
                  {(tags?.length || canEdit || canDelete) && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      {tags?.map((tag) => <Tag key={tag}>{tag}</Tag>)}
                      <div style={{ flex: 1 }} />
                      {canEdit && <Button size="small" onClick={() => setEditing(row)}>编辑</Button>}
                      {canDelete && (
                        <Popconfirm
                          title="删除这道题？"
                          description="删除后不可恢复。"
                          okText="删除"
                          cancelText="取消"
                          onConfirm={() => removeOne(row)}
                        >
                          <Button size="small" danger>删除</Button>
                        </Popconfirm>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={hasFilter ? '没有匹配的题目' : '题库还没有题目'} />
        )}
        {total > pageSize && (
          <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center' }}>
            <Pagination current={page} pageSize={pageSize} total={total} onChange={setPage} />
          </div>
        )}
      </Spin>
    );
  }

  return (
    <TableScrollRegion label="题目列表（可横向滚动）">
      <Table<RepoQuestionRow>
        rowKey="id"
        size="middle"
        components={TABLE_COMPONENTS}
        loading={loading}
        dataSource={rows}
        scroll={{ x: 900 }}
        rowSelection={
          canDelete
            ? {
                selectedRowKeys: selectedKeys,
                onChange: (keys) => setSelectedKeys(keys.map(String)),
              }
            : undefined
        }
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                hasFilter
                  ? '没有匹配的题目'
                  : canImport
                    ? '题库还没有题目，点右上角「导入 Excel」批量添加'
                    : '题库还没有题目'
              }
            />
          ),
        }}
        pagination={pager(page, pageSize, total, setPage, setPageSize, (n) => `共 ${n} 道题`)}
        columns={[
          {
            title: '序号',
            width: 70,
            render: (_: unknown, __, index) => (page - 1) * pageSize + index + 1,
          },
          {
            title: '题型',
            dataIndex: 'questionType',
            width: 110,
            render: (t) => <Tag color={typeColor[t] ?? 'default'}>{typeLabel[t] ?? t ?? '—'}</Tag>,
          },
          {
            title: '章节',
            width: 150,
            render: (_: unknown, row) => row.chapter || row.template?.chapter || '—',
          },
          {
            title: '难度',
            width: 80,
            render: (_: unknown, row) => row.difficulty || row.template?.difficulty || '—',
          },
          {
            title: '题干',
            dataIndex: 'name',
            render: (_: unknown, row) =>
              hasHtmlMarkup(row.template?.title) ? (
                <RichTextContent className="rich-text-content" html={row.template?.title} />
              ) : (
                <span style={{ whiteSpace: 'pre-wrap' }}>{row.template?.title || row.name || '(无题干)'}</span>
              ),
          },
          {
            title: '分值',
            width: 90,
            render: (_: unknown, row) => {
              const score = row.template?.attribute?.examScore;
              return score == null ? '—' : `${score} 分`;
            },
          },
          {
            title: '标签',
            width: 180,
            render: (_: unknown, row) => {
              const tags = row.tag?.length ? row.tag : row.template?.tags;
              return tags?.length ? (
                <Space size={4} wrap>
                  {tags.map((t) => (
                    <Tag key={t}>{t}</Tag>
                  ))}
                </Space>
              ) : (
                '—'
              );
            },
          },
          {
            title: '创建时间',
            dataIndex: 'createAt',
            width: 170,
            render: (v) => v || '—',
          },
          ...(canEdit || canDelete
            ? [
                {
                  title: '操作',
                  width: 140,
                  render: (_: unknown, row: RepoQuestionRow) => (
                    <Space size={10}>
                      {canEdit && <LinkAction onClick={() => setEditing(row)}>编辑</LinkAction>}
                      {canDelete && (
                        <Popconfirm
                          title="删除这道题？"
                          description="删除后不可恢复。"
                          okText="删除"
                          cancelText="取消"
                          onConfirm={() => removeOne(row)}
                        >
                          <LinkAction style={{ color: 'var(--bp-orange)' }}>删除</LinkAction>
                        </Popconfirm>
                      )}
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />
    </TableScrollRegion>
  );
}
