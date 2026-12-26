// 学员视角考试/问卷列表视图（仅查看已分配项并进入作答）。
import { useCallback, useEffect, useState } from 'react';
import { Button, Empty, Input, Pagination, Spin, Table, Tag } from 'antd';
import { useNavigate } from 'react-router-dom';
import { appMessage as message } from '../../utils/antdFeedback';
import { useIsMobile } from '../../hooks/useIsMobile';
import { listProjects, type ProjectView } from '../../api';
import { can } from '../../auth/permissions';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import { pager } from '../../components/DataTable';

const STUDENT_PAGE_SIZE = 100;
const STUDENT_MAX_PAGES = 10;

export function StudentProjectList({
  authorities,
  embedded = false,
  mode,
}: {
  authorities: string[];
  embedded?: boolean;
  mode?: 'exam' | 'survey';
}) {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const canAnswer = can(authorities, PERMISSION_CODES.projectAnswer);

  const [rows, setRows] = useState<ProjectView[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sortKey, setSortKey] = useState<'name' | 'status' | 'createAt'>();
  const [sortDesc, setSortDesc] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const all: ProjectView[] = [];
      for (let current = 1; current <= STUDENT_MAX_PAGES; current += 1) {
        const res = await listProjects({ current, pageSize: STUDENT_PAGE_SIZE, flat: true });
        all.push(...res.data);
        if (res.data.length < STUDENT_PAGE_SIZE || all.length >= res.total) break;
      }
      setRows(
        all.filter((row) => {
          if (row.mode === 'folder') return false;
          if (mode === 'exam') return row.mode === 'exam';
          if (mode === 'survey') return row.mode === 'survey';
          return true;
        }),
      );
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = keyword
    ? rows.filter((row) => (row.name || '').toLowerCase().includes(keyword.toLowerCase()))
    : rows;
  const sorted = (() => {
    if (!sortKey) return filtered;
    const arr = [...filtered];
    arr.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') cmp = (a.name || '').localeCompare(b.name || '', 'zh-CN');
      else if (sortKey === 'status') cmp = (a.status ?? 0) - (b.status ?? 0);
      else cmp = String(a.createAt || '').localeCompare(String(b.createAt || ''));
      return sortDesc ? -cmp : cmp;
    });
    return arr;
  })();
  const paged = sorted.slice((page - 1) * pageSize, page * pageSize);
  const start = (row: ProjectView) => navigate(`/s/${row.id}`);
  const statusTag = (row: ProjectView) => (
    <Tag color={row.status === 1 ? 'success' : 'default'}>{row.status === 1 ? '已发布' : '未发布'}</Tag>
  );

  const emptyNode = (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>{keyword ? '没有匹配的结果' : mode === 'survey' ? '还没有分配给你的问卷' : '还没有分配给你的考试'}</span>
          {!keyword && (
            <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
              {mode === 'survey'
                ? '请联系老师把问卷分配到你的班级（班级管理 → 班级资源 → 考试/问卷）'
                : '请联系老师把考试分配到你的班级（班级管理 → 班级资源 → 考试/问卷）'}
            </span>
          )}
        </div>
      }
    />
  );

  return (
    <>
      {!embedded && (
        <>
          <div style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>
              EXAMS / 考试安排
            </div>
            <h2 className="bp-title" style={{ fontSize: 18, margin: '6px 0 0', letterSpacing: '0.06em' }}>
              考试安排
            </h2>
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 4 }}>
              这里是被分配给你参加的考试；点「开始答题」直接进入答题页。
            </div>
          </div>
          <hr className="bp-dim" style={{ margin: '0 0 16px' }} />
        </>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>共 {filtered.length} 项</span>
        <div style={{ flex: 1 }} />
        <Input.Search
          allowClear
          placeholder="搜索名称"
          style={{ width: isMobile ? '100%' : 220 }}
          onSearch={(v) => {
            setKeyword(v.trim());
            setPage(1);
          }}
        />
      </div>

      {isMobile ? (
        <>
          <Spin spinning={loading}>
            {paged.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {paged.map((row) => (
                  <div
                    key={row.id}
                    className="bp-card"
                    style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          fontSize: 14,
                        }}
                      >
                        {row.name || '(未命名)'}
                      </span>
                      {statusTag(row)}
                    </div>
                    {row.createAt && (
                      <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
                        创建于 {row.createAt}
                      </div>
                    )}
                    {canAnswer ? (
                      <Button type="primary" style={{ height: 38, paddingInline: 0 }} onClick={() => start(row)}>
                        开始答题
                      </Button>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>未开放作答</span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              emptyNode
            )}
          </Spin>
          {filtered.length > pageSize && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
              <Pagination
                simple
                current={page}
                pageSize={pageSize}
                total={filtered.length}
                onChange={(p, s) => {
                  setPage(p);
                  setPageSize(s);
                }}
              />
            </div>
          )}
        </>
      ) : (
        <Table<ProjectView>
          rowKey="id"
          size="middle"
          loading={loading}
          dataSource={paged}
          locale={{ emptyText: emptyNode }}
          pagination={pager(page, pageSize, filtered.length, setPage, setPageSize, (n) => `共 ${n} 项`)}
          onChange={(_pagination, _filters, sorter) => {
            const single = Array.isArray(sorter) ? sorter[0] : sorter;
            if (!single || !single.order) {
              setSortKey(undefined);
              setSortDesc(false);
            } else {
              setSortKey(single.field as 'name' | 'status' | 'createAt');
              setSortDesc(single.order === 'descend');
            }
            setPage(1);
          }}
          columns={[
            {
              title: '名称',
              dataIndex: 'name',
              sorter: true,
              sortOrder: sortKey === 'name' ? (sortDesc ? 'descend' : 'ascend') : null,
              render: (_: unknown, row) => row.name || '(未命名)',
            },
            {
              title: '状态',
              dataIndex: 'status',
              width: 100,
              sorter: true,
              sortOrder: sortKey === 'status' ? (sortDesc ? 'descend' : 'ascend') : null,
              render: (_: unknown, row) => statusTag(row),
            },
            {
              title: '创建时间',
              dataIndex: 'createAt',
              width: 170,
              sorter: true,
              sortOrder: sortKey === 'createAt' ? (sortDesc ? 'descend' : 'ascend') : null,
            },
            {
              title: '操作',
              width: 140,
              render: (_: unknown, row) =>
                canAnswer ? (
                  <Button type="primary" size="small" onClick={() => start(row)}>
                    开始答题
                  </Button>
                ) : (
                  <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>未开放作答</span>
                ),
            },
          ]}
        />
      )}
    </>
  );
}
