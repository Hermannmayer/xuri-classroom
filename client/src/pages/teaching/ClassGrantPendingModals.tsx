// 班级任课老师授权、待审核学员与设置/删除/导入弹窗集合。
import type { Dispatch, SetStateAction } from 'react';
import { Alert, Button, Empty, Modal, Popconfirm, Radio, Space, Spin, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { ClassNode } from './classTreeHelpers';
import ClassTreeSelect from '../../components/ClassTreeSelect';
import DeleteDeptDialog from '../../features/teaching/DeleteDeptDialog';
import LinkAction from '../../components/LinkAction';
import StaffSelect from '../../components/StaffSelect';
import TableScrollRegion from '../../components/TableScrollRegion';
import UserPickerModal from '../../components/UserPickerModal';
import ClassSettingsModal from './ClassSettingsModal';
import ImportMembersModal from './ImportMembersModal';
import type { ClassMemberItem } from './ClassMemberModals';

export interface ClassTeacherItem {
  id: string;
  userId?: string;
  userName?: string;
  deptName?: string;
  accessLevel?: number;
  createAt?: string;
}

export interface TeacherOptionItem {
  id: string;
  name?: string;
  username?: string;
  deptName?: string;
}

export interface ClassGrantPendingModalsProps<T extends ClassMemberItem> {
  isMobile: boolean;
  tree: ClassNode[];
  selected?: ClassNode | null;
  grantOpen: boolean;
  closeGrantModal: () => void;
  teachers: ClassTeacherItem[];
  teacherLoading: boolean;
  teacherColumns: ColumnsType<ClassTeacherItem>;
  updateTeacherLevel: (row: ClassTeacherItem) => Promise<void> | void;
  removeTeacher: (row: ClassTeacherItem) => Promise<void> | void;
  setTeacherPickerOpen: (open: boolean) => void;
  teacherPickerOpen: boolean;
  grantAccessLevel: number;
  setGrantAccessLevel: (level: number) => void;
  options: TeacherOptionItem[];
  optionLoading: boolean;
  selectedUserIds: string[];
  setSelectedUserIds: Dispatch<SetStateAction<string[]>>;
  searchTeacherOptions: (keyword: string) => void;
  grantSaving: boolean;
  submitGrant: () => Promise<void> | void;
  importOpen: boolean;
  setImportOpen: (open: boolean) => void;
  refreshAll: () => Promise<void> | void;
  deleteTarget: ClassNode | null;
  setDeleteTarget: (node: ClassNode | null) => void;
  handleClassDeleted: () => void;
  pendingOpen: boolean;
  setPendingOpen: (open: boolean) => void;
  pending: T[];
  pendingLoading: boolean;
  pendingColumns: ColumnsType<T>;
  classOptions: { value: string; label: string }[];
  pendingDept: Record<string, string>;
  setPendingDept: Dispatch<SetStateAction<Record<string, string>>>;
  approvingId?: string;
  approvePending: (row: T) => Promise<void> | void;
  rejectPending: (row: T) => Promise<void> | void;
  loadPending: () => Promise<void> | void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  settingsMode: 'create' | 'edit';
  settingsNode?: ClassNode | null;
  settingsParentId?: string;
  canDeptDelete: boolean;
}

export function ClassGrantPendingModals<T extends ClassMemberItem>(props: ClassGrantPendingModalsProps<T>) {
  const {
    isMobile,
    tree,
    selected,
    grantOpen,
    closeGrantModal,
    teachers,
    teacherLoading,
    teacherColumns,
    updateTeacherLevel,
    removeTeacher,
    setTeacherPickerOpen,
    teacherPickerOpen,
    grantAccessLevel,
    setGrantAccessLevel,
    options,
    optionLoading,
    selectedUserIds,
    setSelectedUserIds,
    searchTeacherOptions,
    grantSaving,
    submitGrant,
    importOpen,
    setImportOpen,
    refreshAll,
    deleteTarget,
    setDeleteTarget,
    handleClassDeleted,
    pendingOpen,
    setPendingOpen,
    pending,
    pendingLoading,
    pendingColumns,
    classOptions,
    pendingDept,
    setPendingDept,
    approvingId,
    approvePending,
    rejectPending,
    loadPending,
    settingsOpen,
    setSettingsOpen,
    settingsMode,
    settingsNode,
    settingsParentId,
    canDeptDelete,
  } = props;

  return (
    <>
      <Modal
        title={'任课老师' + (selected?.name ? '：' + selected.name : '')}
        open={grantOpen}
        onCancel={closeGrantModal}
        footer={null}
        width={isMobile ? 'calc(100vw - 16px)' : 680}
        style={{ top: isMobile ? 8 : undefined }}
        destroyOnHidden
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 10 }}>
          只读：可以查看本班（含下级班）的成员名单；可管理：还能添加、编辑学员。两种级别都不能修改班级设置。
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <span className="bp-title" style={{ fontSize: 13 }}>
            已授权任课老师
          </span>
          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>共 {teachers.length} 人</span>
        </div>
        {isMobile ? (
          <div className="sk-teacher-list">
            {teacherLoading ? (
              <div style={{ padding: 20, textAlign: 'center' }}>
                <Spin />
              </div>
            ) : teachers.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="这个班级还没有任课老师" />
            ) : (
              teachers.map((row) => (
                <div className="sk-teacher-row" key={row.id}>
                  <div className="sk-teacher-row-head">
                    <span>{row.userName || '—'}</span>
                    <Tag color={row.accessLevel === 2 ? 'orange' : 'blue'}>
                      {row.accessLevel === 2 ? '可管理' : '只读'}
                    </Tag>
                  </div>
                  <div className="sk-teacher-row-meta">
                    <span>{row.deptName || '—'}</span>
                    <span>{row.createAt || '—'}</span>
                  </div>
                  <div className="sk-teacher-row-actions">
                    <LinkAction onClick={() => void updateTeacherLevel(row)}>
                      {row.accessLevel === 2 ? '设为只读' : '设为可管理'}
                    </LinkAction>
                    <Popconfirm
                      title={'取消「' + (row.userName || '该老师') + '」的查看权限？'}
                      okText="取消授权"
                      okButtonProps={{ danger: true }}
                      cancelText="保留"
                      onConfirm={() => removeTeacher(row)}
                    >
                      <LinkAction style={{ color: 'var(--bp-orange)' }}>取消授权</LinkAction>
                    </Popconfirm>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <TableScrollRegion label="已授权任课老师（可横向滚动）">
            <Table<ClassTeacherItem>
              rowKey="id"
              size="small"
              loading={teacherLoading}
              dataSource={teachers}
              columns={teacherColumns}
              pagination={false}
              scroll={{ x: 620 }}
              locale={{
                emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="这个班级还没有任课老师" />,
              }}
            />
          </TableScrollRegion>
        )}

        <hr className="bp-dim" style={{ margin: '14px 0' }} />

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 8,
            flexWrap: 'wrap',
            gap: 6,
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>添加任课老师</span>
          <Button size="small" onClick={() => setTeacherPickerOpen(true)}>
            从教职工分组列表批量选择
          </Button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 6 }}>
          权限级别（本次授权的老师都使用这个级别）
        </div>
        <Radio.Group
          value={grantAccessLevel}
          onChange={(event) => setGrantAccessLevel(Number(event.target.value))}
          style={{ marginBottom: 10 }}
        >
          <Space size={16} wrap>
            <Radio value={1}>只读</Radio>
            <Radio value={2}>可管理</Radio>
          </Space>
        </Radio.Group>
        <StaffSelect
          multiple
          users={options.map((item) => ({
            id: item.id,
            name: item.name,
            username: item.username,
            deptName: item.deptName,
            disabled: teachers.some((t) => t.userId === item.id),
          }))}
          style={{ width: '100%' }}
          placeholder="输入姓名搜索老师，可多选"
          value={selectedUserIds}
          onChange={(value: string[]) => setSelectedUserIds(value ?? [])}
          onSearch={searchTeacherOptions}
          filterOption={false}
          loading={optionLoading}
          notFoundContent={optionLoading ? <Spin size="small" /> : '没有匹配的老师'}
          ariaLabel="选择要授权的老师"
        />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <Button onClick={closeGrantModal}>关闭</Button>
          <Button
            type="primary"
            loading={grantSaving}
            disabled={selectedUserIds.length === 0}
            onClick={() => void submitGrant()}
          >
            授权{selectedUserIds.length > 0 ? '（' + selectedUserIds.length + '）' : ''}
          </Button>
        </div>
      </Modal>

      <UserPickerModal
        open={teacherPickerOpen}
        title="从教职工分组选择任课老师"
        users={options.map((item) => ({
          userId: item.id,
          name: item.name,
          username: item.username,
          deptName: item.deptName,
        }))}
        loading={optionLoading}
        existingIds={teachers.map((t) => t.userId).filter((id): id is string => Boolean(id))}
        okText="加入待授权列表"
        onCancel={() => setTeacherPickerOpen(false)}
        onConfirm={(ids) => {
          setSelectedUserIds((prev) => Array.from(new Set([...prev, ...ids])));
          setTeacherPickerOpen(false);
        }}
      />

      <ImportMembersModal
        open={importOpen}
        deptId={selected?.id ?? ''}
        deptName={selected?.name}
        onClose={() => setImportOpen(false)}
        onImported={() => void refreshAll()}
      />

      <DeleteDeptDialog
        open={Boolean(deleteTarget)}
        deptId={deleteTarget?.id ?? ''}
        deptName={deleteTarget?.name}
        deptType="class"
        onClose={() => setDeleteTarget(null)}
        onDeleted={handleClassDeleted}
      />

      <Modal
        title="待审核学员"
        open={pendingOpen}
        onCancel={() => setPendingOpen(false)}
        footer={null}
        width={isMobile ? '100%' : 820}
        destroyOnHidden
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          title="学员自己注册后会出现在这里"
          description="确认班级无误后点「通过」，学员就能用手机号 + 注册时设置的密码登录。需要换班时先改下拉里的班级再通过。"
        />
        {classOptions.length === 0 && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            title="还没有可分配的班级"
            description="请先在左侧新建班级，并在「班级设置 → 开放注册」里打开，学员注册页才会出现这个班。"
          />
        )}
        {isMobile ? (
          pending.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无待审核学员" />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {pending.map((row) => {
                const currentValid = classOptions.some((option) => option.value === row.deptId);
                const picked = pendingDept[row.id] ?? (currentValid ? row.deptId : undefined);
                return (
                  <div key={row.id} className="bp-card" style={{ padding: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                      <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600 }}>
                        {row.name || '(未填姓名)'}
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--bp-text-soft)', fontVariantNumeric: 'tabular-nums' }}>
                        {row.phone || row.username || '—'}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 4 }}>
                      注册时间 {(row as { createAt?: string }).createAt || '—'}
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                      <ClassTreeSelect
                        nodes={tree}
                        allowClear={false}
                        style={{ flex: 1, minWidth: 140 }}
                        placeholder="选择教学班"
                        value={picked}
                        onChange={(v: string) => setPendingDept((prev) => ({ ...prev, [row.id]: v }))}
                      />
                      <Button
                        type="primary"
                        loading={approvingId === row.id}
                        onClick={() => void approvePending(row)}
                      >
                        通过
                      </Button>
                      <Popconfirm
                        title={'拒绝「' + (row.name || row.phone || '该学员') + '」的注册申请？'}
                        description="账号会被删除，手机号可以重新注册；不可恢复。"
                        okText="拒绝"
                        okButtonProps={{ danger: true }}
                        cancelText="取消"
                        onConfirm={() => void rejectPending(row)}
                      >
                        <Button danger>拒绝</Button>
                      </Popconfirm>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <TableScrollRegion label="待审核学员（可横向滚动）">
            <Table<T>
              rowKey="id"
              size="small"
              loading={pendingLoading}
              dataSource={pending}
              columns={pendingColumns}
              pagination={false}
              scroll={{ x: 720 }}
              locale={{
                emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无待审核学员" />,
              }}
            />
          </TableScrollRegion>
        )}
        <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button onClick={() => void loadPending()} loading={pendingLoading}>
            刷新
          </Button>
          <Button type="primary" onClick={() => setPendingOpen(false)}>
            完成
          </Button>
        </div>
      </Modal>

      <ClassSettingsModal
        open={settingsOpen}
        mode={settingsMode}
        node={settingsNode}
        defaultParentId={settingsParentId}
        tree={tree}
        canDelete={canDeptDelete}
        onClose={() => setSettingsOpen(false)}
        onSaved={() => void refreshAll()}
      />
    </>
  );
}
