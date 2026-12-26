// 班级成员管理弹窗集合：跨班添加、归属调整、新增/编辑学员、批量操作与账号删除。
import type { Dispatch, SetStateAction } from 'react';
import { Alert, Button, Empty, Form, Input, Modal, Select, Space, Table } from 'antd';
import type { FormInstance } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { ClassNode } from './classTreeHelpers';
import ClassTreeSelect from '../../components/ClassTreeSelect';
import TableScrollRegion from '../../components/TableScrollRegion';

export interface ClassMemberItem {
  id: string;
  name?: string;
  username?: string;
  phone?: string;
  email?: string;
  status?: number | null;
  deptId?: string;
  primaryDeptName?: string;
  extraDeptNames?: string[];
  classCount?: number;
}

export interface ClassMemberModalsProps<T extends ClassMemberItem> {
  isMobile: boolean;
  tree: ClassNode[];
  selected?: ClassNode | null;
  addExistingOpen: boolean;
  setAddExistingOpen: (open: boolean) => void;
  addingExisting: boolean;
  candidateSelected: string[];
  setCandidateSelected: (keys: string[]) => void;
  submitAddExisting: () => Promise<void> | void;
  candidateSource?: string;
  setCandidateSource: (val: string) => void;
  candidateKeyword: string;
  setCandidateKeyword: (val: string) => void;
  candidateLoading: boolean;
  candidates: T[];
  candidateColumns: ColumnsType<T>;
  assignTarget: T | null;
  closeAssign: () => void;
  submitAssign: () => Promise<void> | void;
  assignSaving: boolean;
  assignPrimary?: string;
  setAssignPrimary: (val: string) => void;
  assignExtras: string[];
  setAssignExtras: Dispatch<SetStateAction<string[]>>;
  memberOpen: boolean;
  setMemberOpen: (open: boolean) => void;
  submitMember: () => Promise<void> | void;
  memberSaving: boolean;
  memberForm: FormInstance;
  editingMember: T | null;
  setEditingMember: (member: T | null) => void;
  submitEditMember: () => Promise<void> | void;
  memberEditSaving: boolean;
  memberEditForm: FormInstance;
  batchAction?: 'delete' | 'transfer' | 'add';
  setBatchAction: (action?: 'delete' | 'transfer' | 'add') => void;
  submitBatchMemberAction: () => Promise<void> | void;
  batchSaving: boolean;
  selectedMemberKeys: string[];
  batchDeleteInput: string;
  setBatchDeleteInput: (val: string) => void;
  batchTarget?: string;
  setBatchTarget: (val: string) => void;
  deleteMemberTarget: T | null;
  setDeleteMemberTarget: (member: T | null) => void;
  removeMember: () => Promise<void> | void;
  deleteMemberSaving: boolean;
  deleteMemberInput: string;
  setDeleteMemberInput: (val: string) => void;
}

export function ClassMemberModals<T extends ClassMemberItem>(props: ClassMemberModalsProps<T>) {
  const {
    isMobile,
    tree,
    selected,
    addExistingOpen,
    setAddExistingOpen,
    addingExisting,
    candidateSelected,
    setCandidateSelected,
    submitAddExisting,
    candidateSource,
    setCandidateSource,
    candidateKeyword,
    setCandidateKeyword,
    candidateLoading,
    candidates,
    candidateColumns,
    assignTarget,
    closeAssign,
    submitAssign,
    assignSaving,
    assignPrimary,
    setAssignPrimary,
    assignExtras,
    setAssignExtras,
    memberOpen,
    setMemberOpen,
    submitMember,
    memberSaving,
    memberForm,
    editingMember,
    setEditingMember,
    submitEditMember,
    memberEditSaving,
    memberEditForm,
    batchAction,
    setBatchAction,
    submitBatchMemberAction,
    batchSaving,
    selectedMemberKeys,
    batchDeleteInput,
    setBatchDeleteInput,
    batchTarget,
    setBatchTarget,
    deleteMemberTarget,
    setDeleteMemberTarget,
    removeMember,
    deleteMemberSaving,
    deleteMemberInput,
    setDeleteMemberInput,
  } = props;

  return (
    <>
      <Modal
        title={'从其他班级添加' + (selected?.name ? '：' + selected.name : '')}
        open={addExistingOpen}
        onCancel={() => setAddExistingOpen(false)}
        footer={
          <Space>
            <Button onClick={() => setAddExistingOpen(false)}>取消</Button>
            <Button
              type="primary"
              loading={addingExisting}
              disabled={candidateSelected.length === 0}
              onClick={() => void submitAddExisting()}
            >
              加入本班（兼报）
              {candidateSelected.length > 0 ? ' · ' + candidateSelected.length + ' 人' : ''}
            </Button>
          </Space>
        }
        width={isMobile ? '100%' : 860}
        destroyOnHidden
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          title="把已有学员加入本班作为兼报班"
          description="不改变学员的主班；兼报班能看到本班分配的考试/题库，成绩仍记主班。每人最多 3 个班（1 主班 + 2 兼报）。"
        />
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <ClassTreeSelect
            nodes={tree}
            excludeIds={selected?.id ? [selected.id] : undefined}
            style={{ minWidth: 240, flex: '1 1 240px' }}
            placeholder="1. 选择来源班级"
            value={candidateSource}
            onChange={(value: string) => {
              setCandidateSource(value);
              setCandidateSelected([]);
            }}
            ariaLabel="选择来源班级"
          />
          <Input
            allowClear
            style={{ minWidth: 220, flex: '1 1 220px' }}
            placeholder="2. 按姓名/手机号搜索"
            value={candidateKeyword}
            onChange={(event) => setCandidateKeyword(event.target.value)}
            aria-label="搜索候选学员"
          />
        </div>
        <TableScrollRegion label="候选学员（可横向滚动）">
          <Table<T>
            rowKey="id"
            size="small"
            loading={candidateLoading}
            dataSource={candidates}
            columns={candidateColumns}
            pagination={false}
            scroll={{ x: 700 }}
            rowSelection={{
              selectedRowKeys: candidateSelected,
              onChange: (keys) => setCandidateSelected(keys.map(String)),
              getCheckboxProps: (row) => ({ disabled: (row.classCount ?? 1) >= 3 }),
            }}
            locale={{
              emptyText: (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={candidateSource ? '没有可加入的学员' : '先选择来源班级'}
                />
              ),
            }}
          />
        </TableScrollRegion>
        <div style={{ marginTop: 8, fontSize: 11, color: 'var(--bp-text-soft)' }}>
          已在当前班的学员不会重复出现；已满 3 个班的学员会置灰。
        </div>
      </Modal>

      <Modal
        title={'班级归属' + (assignTarget?.name ? '：' + assignTarget.name : '')}
        open={Boolean(assignTarget)}
        onCancel={closeAssign}
        onOk={() => void submitAssign()}
        confirmLoading={assignSaving}
        okText="保存"
        cancelText="取消"
        width={isMobile ? '94%' : 560}
        destroyOnHidden
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 14 }}
          title="1 个主班 + 最多 2 个兼报班"
          description="主班决定学籍、资料维护和成绩归属；兼报班能看到该班分配的考试/题库。只能选择你有管理权限的教学班。"
        />
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 6 }}>主班（必选）</div>
        <ClassTreeSelect
          nodes={tree}
          allowClear={false}
          style={{ width: '100%', marginBottom: 14 }}
          value={assignPrimary}
          placeholder="选择主班"
          onChange={(value: string) => {
            setAssignPrimary(value);
            setAssignExtras((prev) => prev.filter((deptId) => deptId !== value));
          }}
          ariaLabel="选择主班"
        />
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 6 }}>
          兼报班（最多 2 个，可不选）
        </div>
        <ClassTreeSelect
          nodes={tree}
          multiple
          excludeIds={assignPrimary ? [assignPrimary] : undefined}
          style={{ width: '100%', marginBottom: 14 }}
          value={assignExtras}
          placeholder="选择兼报班（最多 2 个）"
          onChange={(values: string[]) => setAssignExtras((values ?? []).slice(0, 2))}
          ariaLabel="选择兼报班"
        />
        {assignTarget && (
          <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
            当前：主班 {assignTarget.primaryDeptName || '未分班'}
            {assignTarget.extraDeptNames?.length
              ? '；兼报 ' + assignTarget.extraDeptNames.join('、')
              : '；没有兼报班'}
          </div>
        )}
      </Modal>

      <Modal
        title={'添加学员' + (selected?.name ? '：' + selected.name : '')}
        open={memberOpen}
        onCancel={() => setMemberOpen(false)}
        onOk={() => void submitMember()}
        confirmLoading={memberSaving}
        okText="添加"
        cancelText="取消"
        width={isMobile ? '94%' : 520}
        destroyOnHidden
      >
        <Form form={memberForm} layout="vertical" size="small" preserve={false} requiredMark={false}>
          <Form.Item name="name" label="姓名" rules={[{ required: true, whitespace: true, message: '请填写学员姓名' }]}>
            <Input placeholder="例如：张三" maxLength={40} autoComplete="off" />
          </Form.Item>
          <Form.Item
            name="phone"
            label="手机号"
            rules={[
              { required: true, message: '请填写手机号' },
              { pattern: /^1[3-9]\d{9}$/, message: '请输入 11 位手机号' },
            ]}
            extra="手机号即登录账号，学员用手机号登录；不能与已有账号重复"
          >
            <Input placeholder="11 位手机号" maxLength={11} autoComplete="off" />
          </Form.Item>
          <Form.Item
            name="password"
            label="初始密码"
            rules={[
              { required: true, message: '请填写初始密码' },
              { min: 8, message: '密码至少 8 位' },
            ]}
            extra="至少 8 位；学员登录后可在「账号设置」里自行修改"
          >
            <Input.Password placeholder="8-32 位" maxLength={32} autoComplete="new-password" />
          </Form.Item>
          <Form.Item name="email" label="邮箱" rules={[{ type: 'email', message: '请输入正确的邮箱' }]}>
            <Input placeholder="选填" maxLength={80} autoComplete="off" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={'编辑学员' + (editingMember?.name ? '：' + editingMember.name : '')}
        open={Boolean(editingMember)}
        onCancel={() => setEditingMember(null)}
        onOk={() => void submitEditMember()}
        confirmLoading={memberEditSaving}
        okText="保存"
        cancelText="取消"
        width={isMobile ? '94%' : 520}
        destroyOnHidden
      >
        <Form
          key={editingMember?.id || 'new'}
          form={memberEditForm}
          layout="vertical"
          size="small"
          preserve={false}
          requiredMark={false}
          initialValues={{
            name: editingMember?.name || '',
            phone: editingMember?.phone,
            email: editingMember?.email,
            status: editingMember?.status ?? 1,
            password: undefined,
          }}
        >
          <Form.Item name="name" label="姓名" rules={[{ required: true, whitespace: true, message: '请填写学员姓名' }]}>
            <Input placeholder="例如：张三" maxLength={40} autoComplete="off" />
          </Form.Item>
          <Form.Item
            name="phone"
            label="手机号"
            rules={[
              { required: true, message: '请填写手机号' },
              { pattern: /^1[3-9]\d{9}$/, message: '请输入 11 位手机号' },
            ]}
            extra="手机号即登录账号，修改手机号会同步修改登录账号"
          >
            <Input placeholder="11 位手机号" maxLength={11} autoComplete="off" />
          </Form.Item>
          <Form.Item name="email" label="邮箱" rules={[{ type: 'email', message: '请输入正确的邮箱' }]}>
            <Input placeholder="选填" maxLength={80} autoComplete="off" />
          </Form.Item>
          <Form.Item name="status" label="账号状态">
            <Select
              options={[
                { value: 1, label: '正常（可登录）' },
                { value: 2, label: '停用（不能登录）' },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="password"
            label="重置密码"
            rules={[{ min: 8, message: '密码至少 8 位' }]}
            extra="留空表示不修改；重置后请让学员用新密码登录"
          >
            <Input.Password placeholder="8-32 位，留空不改" maxLength={32} autoComplete="new-password" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={
          batchAction === 'delete'
            ? '批量删除学员账号'
            : batchAction === 'transfer'
              ? '批量转移到别的班'
              : '批量添加到别的班'
        }
        open={!!batchAction}
        onCancel={() => setBatchAction(undefined)}
        onOk={() => void submitBatchMemberAction()}
        confirmLoading={batchSaving}
        okText={batchAction === 'delete' ? '确认批量删除' : batchAction === 'transfer' ? '确认转移' : '确认添加'}
        okButtonProps={{ danger: batchAction === 'delete' }}
        cancelText="取消"
        width={isMobile ? '94%' : 480}
        destroyOnHidden
      >
        <p style={{ marginTop: 0 }}>
          已选 <b>{selectedMemberKeys.length}</b> 人。
        </p>
        {batchAction === 'delete' ? (
          <>
            <p style={{ color: 'var(--bp-orange)' }}>
              批量删除会删除学员账号，学员将无法登录，且不可恢复；兼报班关系也会一并清除。
            </p>
            <p>请输入「删除」两个字确认：</p>
            <Input
              value={batchDeleteInput}
              onChange={(e) => setBatchDeleteInput(e.target.value)}
              placeholder="删除"
              autoComplete="off"
            />
          </>
        ) : batchAction === 'transfer' ? (
          <>
            <p style={{ color: 'var(--bp-orange)' }}>只转移主班学员；兼报学员会被跳过。转移后原主班不再保留该学员。</p>
            <ClassTreeSelect
              nodes={tree}
              excludeIds={selected?.id ? [selected.id] : undefined}
              placeholder="选择目标班级"
              style={{ width: '100%' }}
              value={batchTarget}
              onChange={setBatchTarget}
            />
          </>
        ) : (
          <>
            <p>把选中的学员加入目标班作为<b>兼报班</b>，原主班不变；每人最多 1 个主班 + 2 个兼报班。</p>
            <ClassTreeSelect
              nodes={tree}
              excludeIds={selected?.id ? [selected.id] : undefined}
              placeholder="选择要添加到的班级"
              style={{ width: '100%' }}
              value={batchTarget}
              onChange={setBatchTarget}
            />
          </>
        )}
      </Modal>

      <Modal
        title="删除学员账号"
        open={!!deleteMemberTarget}
        onCancel={() => setDeleteMemberTarget(null)}
        onOk={() => void removeMember()}
        confirmLoading={deleteMemberSaving}
        okText="确认删除账号"
        okButtonProps={{ danger: true }}
        cancelText="取消"
        width={isMobile ? '94%' : 460}
        destroyOnHidden
      >
        <p style={{ marginTop: 0 }}>
          即将删除学员「{deleteMemberTarget?.name || deleteMemberTarget?.phone || '—'}」的账号，删除后无法登录，且不可恢复。
        </p>
        <p style={{ color: 'var(--bp-orange)' }}>这是第二步确认，请输入该学员的姓名或手机号后继续：</p>
        <Input
          value={deleteMemberInput}
          onChange={(e) => setDeleteMemberInput(e.target.value)}
          placeholder={deleteMemberTarget?.name || deleteMemberTarget?.phone || '姓名或手机号'}
          autoComplete="off"
        />
      </Modal>
    </>
  );
}
