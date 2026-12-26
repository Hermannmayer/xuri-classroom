// 班级详情右栏主卡片：标题/Tab、操作按钮栏、成员列表（移动端卡片+桌面表格）与资源面板。
import type { Dispatch, SetStateAction } from 'react';
import { Alert, Button, Card, Checkbox, Empty, Popconfirm, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  DeleteOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  SettingOutlined,
  TeamOutlined,
  UploadOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import ExtensionSlot from '../../extensions/ExtensionSlot';
import MobileBatchBar from '../../components/MobileBatchBar';
import TableScrollRegion from '../../components/TableScrollRegion';
import ClassResourcesPanel from './ClassResourcesPanel';
import { isClassDisabled, MemberStatus, type ClassNode } from './classTreeHelpers';
import type { ClassMemberItem } from './ClassMemberModals';

export interface ClassDetailMember extends ClassMemberItem {
  primary?: boolean;
  roleNames?: string[];
  createAt?: string;
  canAssign?: boolean;
}

export interface ClassDetailCardProps<T extends ClassDetailMember> {
  isMobile: boolean;
  selected?: ClassNode | null;
  treeLoading: boolean;
  detailTab: string;
  setDetailTab: (tab: string) => void;
  members: T[];
  memberLoading: boolean;
  memberColumns: ColumnsType<T>;
  selectedMemberKeys: string[];
  setSelectedMemberKeys: Dispatch<SetStateAction<string[]>>;
  readOnlyClass: boolean;
  canCreateMember: boolean;
  canAssign: boolean;
  canGrant: boolean;
  canDeptUpdate: boolean;
  canDeptDelete: boolean;
  canDetail: boolean;
  canMemberUpdate: boolean;
  canMemberDelete: boolean;
  statusSaving: boolean;
  openMemberModal: () => void;
  openAddExisting: () => void;
  setImportOpen: (open: boolean) => void;
  openGrantModal: () => void;
  openClassSettings: () => void;
  switchClassStatus: (disabled: boolean) => Promise<void> | void;
  setDeleteTarget: (node: ClassNode) => void;
  loadMembers: (id: string) => Promise<void> | void;
  openEditMember: (row: T) => void;
  openAssign: (row: T) => void;
  removeExtraMember: (row: T) => Promise<void> | void;
  openDeleteMember: (row: T) => void;
  batchMemberStatus: (status: number) => Promise<void> | void;
  openBatchAction: (action: 'delete' | 'transfer' | 'add') => void;
}

export function ClassDetailCard<T extends ClassDetailMember>(props: ClassDetailCardProps<T>) {
  const {
    isMobile,
    selected,
    treeLoading,
    detailTab,
    setDetailTab,
    members,
    memberLoading,
    memberColumns,
    selectedMemberKeys,
    setSelectedMemberKeys,
    readOnlyClass,
    canCreateMember,
    canAssign,
    canGrant,
    canDeptUpdate,
    canDeptDelete,
    canDetail,
    canMemberUpdate,
    canMemberDelete,
    statusSaving,
    openMemberModal,
    openAddExisting,
    setImportOpen,
    openGrantModal,
    openClassSettings,
    switchClassStatus,
    setDeleteTarget,
    loadMembers,
    openEditMember,
    openAssign,
    removeExtraMember,
    openDeleteMember,
    batchMemberStatus,
    openBatchAction,
  } = props;

  return (
    <Card
      className="bp-card bp-corners"
      size="small"
      style={{
        width: isMobile ? '100%' : undefined,
        flex: '1 1 auto',
        minWidth: 0,
        display: isMobile && !selected ? 'none' : undefined,
      }}
      styles={{ body: { padding: 14 } }}
    >
      {!selected ? (
        <div style={{ padding: '40px 0' }}>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
                {treeLoading ? '正在读取班级…' : '从左侧选择一个班级'}
              </span>
            }
          />
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'flex',
              flexDirection: isMobile ? 'column' : 'row',
              alignItems: isMobile ? 'stretch' : 'flex-start',
              gap: 10,
            }}
          >
            <div style={{ minWidth: 0, flex: '1 1 auto' }}>
              <div className="bp-title" style={{ fontSize: 15 }}>
                {selected.name || '(未命名班级)'}
              </div>
              <div
                style={{
                  display: 'flex',
                  gap: 14,
                  flexWrap: 'wrap',
                  fontSize: 12,
                  color: 'var(--bp-text-soft)',
                  marginTop: 6,
                }}
              >
                <span>负责人：{selected.managerName || '未设置'}</span>
                <span>成员：{selected.memberCount ?? 0} 人</span>
              </div>
            </div>
          </div>

          <div className="sk-class-tabs">
            <button
              type="button"
              className={detailTab === 'members' ? 'is-active' : ''}
              onClick={() => setDetailTab('members')}
            >
              成员（{members.length}）
            </button>
            <button
              type="button"
              className={detailTab === 'exams' ? 'is-active' : ''}
              onClick={() => setDetailTab('exams')}
            >
              考试与资料
            </button>
            <ExtensionSlot
              name="class.detail.tab-buttons"
              slotProps={{
                classId: selected.id,
                className: selected.name,
                classKind: selected.classKind,
                manageable: selected.manageable === true,
                activeTab: detailTab,
                onSelectTab: setDetailTab,
              }}
            />
          </div>

          {selected.classKind === 'group' && (
            <Alert
              style={{ marginTop: 12 }}
              type="info"
              showIcon
              title="这是容器班，只做层级"
              description="容器班不直接收学员、不开放注册、不分配考试/题库；请从左侧选择下级的教学班。"
            />
          )}

          {readOnlyClass && (
            <Alert
              style={{ marginTop: 12 }}
              type="info"
              showIcon
              title="你对该班级只有查看权限"
              description="成员名单仍可查看；添加学员、批量导入、编辑和删除需要「可管理」级别的授权。"
            />
          )}

          {detailTab === 'members' && (
            <>
              <Space wrap style={{ marginBottom: 10 }}>
                {canCreateMember && !readOnlyClass && selected.classKind !== 'group' && (
                  <Button type="primary" icon={<UserAddOutlined />} onClick={openMemberModal}>
                    添加学员
                  </Button>
                )}
                {canAssign && !readOnlyClass && selected.classKind !== 'group' && (
                  <Button icon={<UserAddOutlined />} onClick={openAddExisting}>
                    从其他班级添加
                  </Button>
                )}
                {canCreateMember && !readOnlyClass && selected.classKind !== 'group' && (
                  <Button icon={<UploadOutlined />} onClick={() => setImportOpen(true)}>
                    批量导入
                  </Button>
                )}
                {canGrant && (
                  <Button icon={<TeamOutlined />} onClick={openGrantModal}>
                    任课老师
                  </Button>
                )}
                {(canDeptUpdate || selected.manageable === true) && (
                  <Button icon={<SettingOutlined />} onClick={openClassSettings}>
                    班级设置
                  </Button>
                )}
                {(canDeptUpdate || selected.manageable === true) &&
                  selected.classKind !== 'group' &&
                  (isClassDisabled(selected) ? (
                    <Popconfirm
                      title="启用这个班级？"
                      description="名下被停用的学员会重新启用（他自己还有别的在册班时不受影响）。"
                      okText="启用"
                      cancelText="取消"
                      onConfirm={() => void switchClassStatus(false)}
                    >
                      <Button icon={<PlayCircleOutlined />} loading={statusSaving}>
                        启用班级
                      </Button>
                    </Popconfirm>
                  ) : (
                    <Popconfirm
                      title="停用这个班级？"
                      description="班里没有其他在册班的学员会被一同停用（账号不能登录），启用班级后可恢复。"
                      okText="停用"
                      cancelText="取消"
                      onConfirm={() => void switchClassStatus(true)}
                    >
                      <Button danger icon={<PauseCircleOutlined />} loading={statusSaving}>
                        停用班级
                      </Button>
                    </Popconfirm>
                  ))}
                {canDeptDelete && (
                  <Button danger icon={<DeleteOutlined />} onClick={() => setDeleteTarget(selected)}>
                    {selected.classKind === 'group' ? '删除班级目录' : '删除班级'}
                  </Button>
                )}
              </Space>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                <span className="bp-title" style={{ fontSize: 13 }}>
                  班级成员
                </span>
                <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>共 {members.length} 人</span>
                {isClassDisabled(selected) && <Tag color="default">班级已停用</Tag>}
                <div style={{ flex: 1 }} />
                {canDetail && (
                  <Button
                    size="small"
                    icon={<ReloadOutlined />}
                    loading={memberLoading}
                    onClick={() => void loadMembers(selected.id)}
                  >
                    刷新成员
                  </Button>
                )}
              </div>

              {!canDetail ? (
                <div style={{ padding: '30px 0' }}>
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
                        没有查看班级成员的权限（需要 class:detail）
                      </span>
                    }
                  />
                </div>
              ) : isMobile ? (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {members.length ? members.map((row) => (
                      <div key={row.id || row.username || ''} className="bp-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          {(canMemberUpdate || canAssign || canMemberDelete) && (
                            <Checkbox
                              checked={selectedMemberKeys.includes(row.id || row.username || '')}
                              onChange={(e) => {
                                const key = row.id || row.username || '';
                                setSelectedMemberKeys((prev) =>
                                  e.target.checked ? [...prev, key] : prev.filter((item) => item !== key),
                                );
                              }}
                            />
                          )}
                          <span style={{ fontSize: 14, fontWeight: 600 }}>{row.name || row.username || '—'}</span>
                          <MemberStatus status={row.status} />
                          <div style={{ flex: 1 }} />
                          <Tag color={row.primary ? 'green' : 'default'}>{row.primary ? '主班' : '兼报'}</Tag>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
                          {row.phone || row.username || '—'} · {row.primaryDeptName || '未分班'}
                          {row.extraDeptNames?.length ? ' · 兼报：' + row.extraDeptNames.join('、') : ''}
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {(row.roleNames ?? []).map((name) => <Tag key={name} color="blue">{name}</Tag>)}
                          <span style={{ fontSize: 11, color: 'var(--bp-hint)' }}>共 {row.classCount ?? 1} 个班 · {row.createAt || '—'}</span>
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {row.primary && canMemberUpdate && <Button size="small" onClick={() => openEditMember(row)}>编辑</Button>}
                          {canAssign && row.canAssign && <Button size="small" onClick={() => openAssign(row)}>班级归属</Button>}
                          {!row.primary && canAssign && (
                            <Popconfirm title={`把「${row.name || row.username || '该学员'}」移出本班？`} description="只解除本班的兼报关系，不删除账号。" okText="移出本班" cancelText="取消" onConfirm={() => removeExtraMember(row)}>
                              <Button size="small" danger>移出本班</Button>
                            </Popconfirm>
                          )}
                          {row.primary && canMemberDelete && (
                            <Popconfirm title={`删除学员「${row.name || row.username || '该学员'}」？`} description="账号会被删除，无法再登录；不可恢复。" okText="删除账号" cancelText="取消" onConfirm={() => openDeleteMember(row)}>
                              <Button size="small" danger>删除账号</Button>
                            </Popconfirm>
                          )}
                        </div>
                      </div>
                    )) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="这个班级还没有学员" />}
                  </div>
                  <MobileBatchBar
                    allIds={members.map((row) => row.id || row.username || '')}
                    selected={selectedMemberKeys}
                    onChange={setSelectedMemberKeys}
                    unit="人"
                    actions={
                      <>
                        {canMemberUpdate && <Button size="small" onClick={() => void batchMemberStatus(1)}>批量启用</Button>}
                        {canMemberUpdate && <Button size="small" onClick={() => void batchMemberStatus(2)}>批量停用</Button>}
                        {canAssign && <Button size="small" onClick={() => openBatchAction('transfer')}>批量转移班级</Button>}
                        {canAssign && <Button size="small" onClick={() => openBatchAction('add')}>批量添加到班级</Button>}
                        {canMemberDelete && <Button size="small" danger onClick={() => openBatchAction('delete')}>批量删除账号</Button>}
                      </>
                    }
                  />
                </>
              ) : (
                <TableScrollRegion label="班级成员（可横向滚动）">
                  {selectedMemberKeys.length > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                      <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>已选 {selectedMemberKeys.length} 人</span>
                      {canMemberUpdate && <Button size="small" onClick={() => void batchMemberStatus(1)}>批量启用</Button>}
                      {canMemberUpdate && <Button size="small" onClick={() => void batchMemberStatus(2)}>批量停用</Button>}
                      {canAssign && <Button size="small" onClick={() => openBatchAction('transfer')}>批量转移班级</Button>}
                      {canAssign && <Button size="small" onClick={() => openBatchAction('add')}>批量添加到班级</Button>}
                      {canMemberDelete && <Button size="small" danger onClick={() => openBatchAction('delete')}>批量删除账号</Button>}
                    </div>
                  )}
                  <Table<T>
                    rowKey={(row) => row.id || row.username || ''}
                    size="small"
                    loading={memberLoading}
                    dataSource={members}
                    columns={memberColumns}
                    rowSelection={{
                      selectedRowKeys: selectedMemberKeys,
                      onChange: (keys) => setSelectedMemberKeys(keys as string[]),
                    }}
                    scroll={{ x: 1200 }}
                    pagination={{ pageSize: 10, hideOnSinglePage: true, size: 'small' }}
                    locale={{
                      emptyText: (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="这个班级还没有学员" />
                      ),
                    }}
                  />
                </TableScrollRegion>
              )}
            </>
          )}

          {detailTab === 'exams' && selected.classKind !== 'group' && (
            <ClassResourcesPanel classId={selected.id} manageable={selected.manageable === true} />
          )}

          {detailTab === 'exams' && selected.classKind === 'group' && (
            <div style={{ padding: '30px 0' }}>
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
                    分组不分配考试/问卷与资料
                  </span>
                }
              />
            </div>
          )}

          <ExtensionSlot
            name="class.detail.tab-panels"
            slotProps={{
              classId: selected.id,
              className: selected.name,
              classKind: selected.classKind,
              manageable: selected.manageable === true,
              activeTab: detailTab,
              onSelectTab: setDetailTab,
            }}
          />
        </>
      )}
    </Card>
  );
}
