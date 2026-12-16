import { appMessage as message } from '../../utils/antdFeedback';
import { useEffect, useState } from 'react';
import { Empty, Popconfirm, Table, Tag } from 'antd';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import LinkAction from '../../components/LinkAction';
import TableScrollRegion from '../../components/TableScrollRegion';
import MobileCardList from '../../components/MobileCardList';
import { useIsMobile } from '../../hooks/useIsMobile';
import { updateProjectStatus } from '../../api';
import type { ProjectView } from '../../api';


export interface MyTask {
  id: string;
  projectId?: string;
  answerId?: string;
  name?: string;
  startTime?: number;
  endTime?: number;
  examScore?: number;
  examTotal?: number;
}

const SOFT = { color: 'var(--bp-text-soft)' } as const;

/** 项目列表的 createAt 是 'yyyy-MM-dd HH:mm:ss' 字符串，答题记录是毫秒时间戳 */
function fmtTime(v?: string | number) {
  if (v === undefined || v === null || v === '') return '—';
  return typeof v === 'number' ? dayjs(v).format('YYYY-MM-DD HH:mm') : String(v);
}

const smallPager = (rows: unknown[]) =>
  rows.length > 10 ? { pageSize: 10, size: 'small' as const, showSizeChanger: false } : false;

/** 「我的考试 / 我的问卷」：我有权限的项目 */
export function ProjectTable({
  rows,
  loading,
  label,
  canManage = true,
}: {
  rows: ProjectView[];
  loading: boolean;
  label: '考试' | '问卷';

  canManage?: boolean;
}) {
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const [data, setData] = useState(rows);
  const [togglingId, setTogglingId] = useState<string>();

  useEffect(() => setData(rows), [rows]);

  /** 切换发布状态：POST /api/project/update { id, settingKey: 'status', settingValue } */
  const toggleStatus = async (row: ProjectView) => {
    const next = row.status === 1 ? 0 : 1;
    setTogglingId(row.id);
    try {
      await updateProjectStatus({ id: row.id, status: next });
      message.success(next === 1 ? '已开启' : '已关闭');
      setData((prev) => prev.map((item) => (item.id === row.id ? { ...item, status: next } : item)));
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setTogglingId(undefined);
    }
  };

  if (isMobile) {
    return (
      <MobileCardList<ProjectView>
        items={data}
        rowKey={(row) => row.id}
        loading={loading}
        emptyText={`还没有${label}，去「我的项目」新建`}
        renderCard={(row) => (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <LinkAction
                style={{ fontSize: 15, fontWeight: 600, textAlign: 'left' }}
                onClick={() => navigate(`/survey/${row.id}`)}
              >
                {row.name || '(未命名)'}
              </LinkAction>
              <Tag color={row.status === 1 ? 'success' : 'default'} style={{ margin: 0, flexShrink: 0 }}>
                {row.status === 1 ? '已发布' : '未发布'}
              </Tag>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, ...SOFT }}>
              <span>{row.total ?? 0} 份答卷</span>
              <span>{fmtTime(row.createAt)}</span>
            </div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', justifyContent: 'flex-end', fontSize: 13 }}>
              {canManage ? (
                <>
                  <LinkAction onClick={() => navigate(`/survey/${row.id}/setting`)}>设置</LinkAction>
                  <LinkAction onClick={() => navigate(`/survey/${row.id}/edit`)}>编辑</LinkAction>
                  <LinkAction onClick={() => navigate(`/survey/${row.id}/data`)}>数据</LinkAction>
                </>
              ) : (
                <LinkAction onClick={() => navigate(`/s/${row.id}`)}>去答题 →</LinkAction>
              )}
            </div>
          </div>
        )}
      />
    );
  }

  return (
    <TableScrollRegion label={`${label}列表（可横向滚动）`}>
      <Table<ProjectView>
      rowKey="id"
      size="middle"
      loading={loading}
      dataSource={data}
      scroll={{ x: 640 }}
      pagination={smallPager(data)}
      locale={{
        emptyText: (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`还没有${label}，去「我的项目」新建`} />
        ),
      }}
      columns={[
        {
          title: `${label}名称`,
          dataIndex: 'name',
          render: (_: unknown, row) => (
            <>
              <LinkAction onClick={() => navigate(`/survey/${row.id}`)}>{row.name || '(未命名)'}</LinkAction>
              <span style={{ ...SOFT, fontSize: 11, marginLeft: 8 }}>{row.total ?? 0} 份答卷</span>
            </>
          ),
        },
        {
          title: '创建时间',
          dataIndex: 'createAt',
          width: 158,

          render: (v?: string) => <span style={{ whiteSpace: 'nowrap' }}>{fmtTime(v)}</span>,
        },
        {
          title: '状态',
          dataIndex: 'status',
          width: 84,
          render: (v?: number) => (
            <Tag color={v === 1 ? 'success' : 'default'}>{v === 1 ? '已发布' : '未发布'}</Tag>
          ),
        },
        {
          title: '操作',
          width: 190,
          render: (_: unknown, row) =>
            canManage ? (

              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <LinkAction onClick={() => navigate(`/survey/${row.id}/setting`)}>设置</LinkAction>
                {row.status === 1 ? (
                  <Popconfirm
                    title="关闭后学员将无法打开答题链接"
                    description="已收集的答卷不受影响，可随时重新开启。"
                    okText="关闭"
                    cancelText="取消"
                    onConfirm={() => toggleStatus(row)}
                  >
                    <LinkAction style={{ color: 'var(--bp-orange)' }}>
                      {togglingId === row.id ? '关闭中' : '关闭'}
                    </LinkAction>
                  </Popconfirm>
                ) : (
                  <LinkAction
                    onClick={() => (togglingId === row.id ? undefined : void toggleStatus(row))}
                  >
                    {togglingId === row.id ? '开启中' : '开启'}
                  </LinkAction>
                )}
                <LinkAction onClick={() => navigate(`/survey/${row.id}/edit`)}>编辑</LinkAction>
                <LinkAction onClick={() => navigate(`/survey/${row.id}/data`)}>数据</LinkAction>
              </div>
            ) : (
              <LinkAction onClick={() => navigate(`/s/${row.id}`)}>去答题</LinkAction>
            ),
        },
      ]}
    />
    </TableScrollRegion>
  );
}

/** 「问卷记录 / 考试记录」：自己交过的答卷，考试多显示得分 */
export function RecordTable({
  rows,
  loading,
  exam,
}: {
  rows: MyTask[];
  loading: boolean;
  exam?: boolean;
}) {
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <MobileCardList<MyTask>
        items={rows}
        rowKey={(row) => row.id}
        loading={loading}
        emptyText={`还没有作答过${exam ? '考试' : '问卷'}`}
        renderCard={(row) => (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>{row.name || '(未命名)'}</span>
              <Tag color="success" style={{ margin: 0, flexShrink: 0 }}>已完成</Tag>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12 }}>
              <span style={SOFT}>{fmtTime(row.startTime)}</span>
              {exam && (
                <span style={{ color: 'var(--bp-orange)', fontSize: 14, fontWeight: 600 }}>
                  {row.examScore ?? '—'}
                  {row.examTotal != null ? ` / ${row.examTotal}` : ''} 分
                </span>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <LinkAction
                onClick={() =>
                  navigate(
                    exam
                      ? `/s/${row.projectId}/exam-result/${row.answerId}`
                      : `/s/${row.projectId}/${row.answerId}`,
                  )
                }
              >
                {exam ? '查看结果 →' : '查看答案 →'}
              </LinkAction>
            </div>
          </div>
        )}
      />
    );
  }

  return (
    <TableScrollRegion label="记录列表（可横向滚动）">
      <Table<MyTask>
      rowKey="id"
      size="middle"
      loading={loading}
      dataSource={rows}
      scroll={{ x: 640 }}
      pagination={smallPager(rows)}
      locale={{
        emptyText: (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`还没有作答过${exam ? '考试' : '问卷'}`} />
        ),
      }}
      columns={[
        {
          title: exam ? '考试名称' : '问卷名称',
          dataIndex: 'name',
          render: (name?: string) => name || '(未命名)',
        },
        { title: '开始时间', dataIndex: 'startTime', width: 170, render: (v?: number) => fmtTime(v) },
        {
          title: '完成状态',
          width: exam ? 190 : 110,
          render: (_: unknown, row) => (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <Tag color="success">已完成</Tag>
              {exam && (
                <span style={{ color: 'var(--bp-orange)', fontSize: 13 }}>
                  {row.examScore ?? '—'}
                  {row.examTotal != null ? ` / ${row.examTotal}` : ''} 分
                </span>
              )}
            </div>
          ),
        },
        {
          title: '操作',
          width: 110,
          render: (_: unknown, row) => (
            <LinkAction
              onClick={() =>
                navigate(
                  exam
                    ? `/s/${row.projectId}/exam-result/${row.answerId}`
                    : `/s/${row.projectId}/${row.answerId}`,
                )
              }
            >
              {exam ? '查看结果' : '查看答案'}
            </LinkAction>
          ),
        },
      ]}
    />
    </TableScrollRegion>
  );
}
