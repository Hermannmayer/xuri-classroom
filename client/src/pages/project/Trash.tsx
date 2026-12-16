import { appMessage as message } from '../../utils/antdFeedback';
import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Empty, Popconfirm, Space, Table, Tag } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import BackButton from '../../components/BackButton';
import LinkAction from '../../components/LinkAction';
import { get, post } from '../../api';
import { can, loadAuthorities } from '../../auth/permissions';
import type { Project } from '../../schema/project';
import { TABLE_COMPONENTS } from '../../components/DataTable';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import MobileCardList from '../../components/MobileCardList';
import { useIsMobile } from '../../hooks/useIsMobile';

/** 项目回收站：软删除的试卷/问卷在这里，可恢复或彻底删除 */
export default function ProjectTrash() {
  const isMobile = useIsMobile();
  const [rows, setRows] = useState<Project[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [authorities, setAuthorities] = useState<string[]>([]);

  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
  }, []);



  const canRestore = can(authorities, PERMISSION_CODES.projectCreate);
  const canDestroy = can(authorities, PERMISSION_CODES.projectDelete);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await get<Project[]>('/api/project/trash');
      const list = Array.isArray(res) ? res : [];
      setRows(list);
      setTotal(list.length);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const restore = async (row: Project) => {
    try {

      await post('/api/project/restore', { ids: [row.id] });
      message.success('已恢复');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const destroy = async (row: Project) => {
    try {
      await post('/api/project/destroy', { ids: [row.id] });
      message.success('已彻底删除，无法再恢复');
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <BackButton label="返回" fallback="/project" style={{ paddingLeft: 0 }} />
        <div>
          <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>TRASH / 回收站</div>
          <div className="bp-title" style={{ fontSize: 16, marginTop: 4 }}>
            共 {total} 个已删除项目
          </div>
        </div>
        <div style={{ flex: 1 }} />
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>
          刷新
        </Button>
      </div>

      <Card className="bp-corners" style={{ border: '1px solid var(--bp-line)', background: 'var(--bp-panel)' }}>
        {isMobile ? (
          <MobileCardList<Project>
            items={rows}
            rowKey={(row) => row.id}
            loading={loading}
            emptyText="回收站是空的"
            renderCard={(row) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{row.name || '未命名'}</span>
                  {row.mode === 'exam' ? <Tag style={{ margin: 0, flexShrink: 0 }}>考试</Tag> : <Tag color="blue" style={{ margin: 0, flexShrink: 0 }}>问卷</Tag>}
                </div>
                <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>删除时间：{row.updateAt || '—'}</div>
                {(canRestore || canDestroy) && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 14 }}>
                    {canRestore && <LinkAction onClick={() => void restore(row)}>恢复</LinkAction>}
                    {canDestroy && (
                      <Popconfirm title="彻底删除后无法恢复，确认？" okText="彻底删除" cancelText="取消" onConfirm={() => void destroy(row)}>
                        <LinkAction style={{ color: 'var(--bp-orange)' }}>彻底删除</LinkAction>
                      </Popconfirm>
                    )}
                  </div>
                )}
              </div>
            )}
          />
        ) : (
        <Table<Project>
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={rows}
          components={TABLE_COMPONENTS}
          locale={{ emptyText: <Empty description="回收站是空的" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            onChange: (p, ps) => {
              setPage(p);
              setPageSize(ps);
            },
            showTotal: (t) => `共 ${t} 条`,
          }}
          columns={[
            { title: '名称', dataIndex: 'name', render: (v: string) => v || '未命名' },
            {
              title: '类型',
              dataIndex: 'mode',
              width: 90,
              render: (v: string) => (v === 'exam' ? <Tag>考试</Tag> : <Tag color="blue">问卷</Tag>),
            },
            { title: '删除时间', dataIndex: 'updateAt', width: 180, render: (v?: string) => v || '—' },

            ...(canRestore || canDestroy
              ? [
                  {
                    title: '操作',
                    key: 'ops',
                    width: canRestore && canDestroy ? 180 : 110,
                    render: (_: unknown, row: Project) => (
                      <Space size={12} wrap>
                        {canRestore && <LinkAction onClick={() => restore(row)}>恢复</LinkAction>}
                        {canDestroy && (
                          <Popconfirm
                            title="彻底删除后无法恢复，确认？"
                            okText="彻底删除"
                            okButtonProps={{ danger: true }}
                            cancelText="取消"
                            onConfirm={() => destroy(row)}
                          >
                            <LinkAction style={{ color: 'var(--bp-orange)' }}>彻底删除</LinkAction>
                          </Popconfirm>
                        )}
                      </Space>
                    ),
                  },
                ]
              : []),
          ]}
        />
        )}
      </Card>
    </div>
  );
}
