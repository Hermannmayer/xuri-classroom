// 班级管理页面表格列定义工厂：待审核学员、候选学员、班级成员与任课老师。
import type { Dispatch, SetStateAction } from 'react';
import { Button, Popconfirm, Space, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import ClassTreeSelect from '../../components/ClassTreeSelect';
import LinkAction from '../../components/LinkAction';
import { MemberStatus, type ClassNode } from './classTreeHelpers';
import type { ClassTeacherGrant } from './useClassTeacherGrant';

export interface ClassColumnMember {
  id: string;
  name?: string;
  username?: string;
  status?: number | null;
  deptId?: string;
  deptName?: string;
  primaryDeptId?: string;
  primaryDeptName?: string;
  extraDeptIds?: string[];
  extraDeptNames?: string[];
  primary?: boolean;
  classCount?: number;
  canAssign?: boolean;
  phone?: string;
  email?: string;
  createAt?: string;
  roleNames?: string[];
}

export function buildPendingColumns<T extends ClassColumnMember>(opts: {
  canApprove: boolean;
  tree: ClassNode[];
  classOptions: { value: string; label: string }[];
  pendingDept: Record<string, string>;
  setPendingDept: Dispatch<SetStateAction<Record<string, string>>>;
  approvingId?: string;
  approvePending: (row: T) => Promise<void> | void;
  rejectPending: (row: T) => Promise<void> | void;
}): ColumnsType<T> {
  const {
    canApprove,
    tree,
    classOptions,
    pendingDept,
    setPendingDept,
    approvingId,
    approvePending,
    rejectPending,
  } = opts;
  return [
    { title: '姓名', dataIndex: 'name', width: 110, render: (v?: string) => v || '—' },
    {
      title: '手机号 / 登录账号',
      key: 'account',
      width: 150,
      render: (_: unknown, row) => row.phone || row.username || '—',
    },
    { title: '注册时间', dataIndex: 'createAt', width: 150, render: (v?: string) => v || '—' },
    {
      title: '注册班级',
      key: 'dept',
      width: 220,
      render: (_: unknown, row) =>
        canApprove ? (
          <ClassTreeSelect
            size="small"
            nodes={tree}
            allowClear={false}
            value={
              pendingDept[row.id] ||
              (classOptions.some((option) => option.value === row.deptId) ? row.deptId : undefined)
            }
            placeholder={row.deptName ? '原申请：' + row.deptName + '（请改选教学班）' : '选择教学班'}
            style={{ width: '100%' }}
            onChange={(value: string) => setPendingDept((prev) => ({ ...prev, [row.id]: value }))}
            ariaLabel={'为 ' + (row.name || '该学员') + ' 选择班级'}
          />
        ) : (
          row.deptName || '—'
        ),
    },
    {
      title: '操作',
      key: 'ops',
      width: 170,
      render: (_: unknown, row) =>
        canApprove ? (
          <Space size={8}>
            <Button
              type="primary"
              size="small"
              loading={approvingId === row.id}
              onClick={() => void approvePending(row)}
            >
              通过
            </Button>
            <Popconfirm
              title={'拒绝「' + (row.name || row.phone || '该学员') + '」的注册申请？'}
              description="账号会被删除，手机号可以重新注册；不可恢复。已审核通过的学员不能在这里拒绝。"
              okText="拒绝并删除"
              okButtonProps={{ danger: true }}
              cancelText="取消"
              onConfirm={() => void rejectPending(row)}
            >
              <LinkAction style={{ color: 'var(--bp-orange)' }}>拒绝</LinkAction>
            </Popconfirm>
          </Space>
        ) : (
          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>只读</span>
        ),
    },
  ];
}

export function buildCandidateColumns<T extends ClassColumnMember>(): ColumnsType<T> {
  return [
    { title: '姓名', dataIndex: 'name', width: 110, render: (v?: string) => v || '—' },
    {
      title: '手机号 / 登录账号',
      key: 'account',
      width: 150,
      render: (_: unknown, row) => row.phone || row.username || '—',
    },
    { title: '主班', dataIndex: 'primaryDeptName', width: 150, render: (v?: string) => v || '未分班' },
    {
      title: '已加入',
      key: 'classCount',
      width: 110,
      render: (_: unknown, row) => {
        const count = row.classCount ?? 1;
        return <Tag color={count >= 3 ? 'orange' : 'blue'}>{count} / 3 个班</Tag>;
      },
    },
    { title: '状态', dataIndex: 'status', width: 90, render: (v?: number | null) => <MemberStatus status={v} /> },
  ];
}

export function buildMemberColumns<T extends ClassColumnMember>(opts: {
  canMemberUpdate: boolean;
  canMemberDelete: boolean;
  canAssign: boolean;
  readOnlyClass: boolean;
  openEditMember: (row: T) => void;
  openAssign: (row: T) => void;
  removeExtraMember: (row: T) => Promise<void> | void;
  openDeleteMember: (row: T) => void;
}): ColumnsType<T> {
  const {
    canMemberUpdate,
    canMemberDelete,
    canAssign,
    readOnlyClass,
    openEditMember,
    openAssign,
    removeExtraMember,
    openDeleteMember,
  } = opts;
  return [
    { title: '姓名', dataIndex: 'name', width: 120, render: (v?: string) => v || '—' },
    {
      title: '手机号 / 登录账号',
      key: 'account',
      width: 170,
      render: (_: unknown, row) => row.phone || row.username || '—',
    },
    { title: '状态', dataIndex: 'status', width: 100, render: (v?: number | null) => <MemberStatus status={v} /> },
    {
      title: '班级归属',
      key: 'classAssign',
      width: 250,
      render: (_: unknown, row) => (
        <Space size={4} wrap>
          <Tag color={row.primary ? 'green' : 'default'}>{row.primary ? '主班' : '兼报'}</Tag>
          <span>{row.primaryDeptName || '未分班'}</span>
          {row.extraDeptNames && row.extraDeptNames.length > 0 && (
            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
              兼报：{row.extraDeptNames.join('、')}
            </span>
          )}
          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>共 {row.classCount ?? 1} 个班</span>
        </Space>
      ),
    },
    {
      title: '角色',
      dataIndex: 'roleNames',
      width: 200,
      render: (names?: string[]) =>
        names && names.length ? (
          <Space size={4} wrap>
            {names.map((name) => (
              <Tag key={name} color="blue">
                {name}
              </Tag>
            ))}
          </Space>
        ) : (
          <span style={{ color: 'var(--bp-text-soft)' }}>—</span>
        ),
    },
    { title: '加入时间', dataIndex: 'createAt', width: 160, render: (v?: string) => v || '—' },
    ...((canMemberUpdate || canMemberDelete || canAssign) && !readOnlyClass
      ? [
          {
            title: '操作',
            key: 'memberOps',
            width: 220,
            render: (_: unknown, row: T) => (
              <Space size={8} wrap>
                {row.primary && canMemberUpdate && <LinkAction onClick={() => openEditMember(row)}>编辑</LinkAction>}
                {canAssign && row.canAssign && <LinkAction onClick={() => openAssign(row)}>班级归属</LinkAction>}
                {!row.primary && canAssign && (
                  <Popconfirm
                    title={`把「${row.name || row.username || '该学员'}」移出本班？`}
                    description="只解除本班的兼报关系，不删除账号；主班和其他班不受影响。"
                    okText="移出本班"
                    cancelText="取消"
                    onConfirm={() => removeExtraMember(row)}
                  >
                    <LinkAction style={{ color: 'var(--bp-orange)' }}>移出本班</LinkAction>
                  </Popconfirm>
                )}
                {row.primary && canMemberDelete && (
                  <Popconfirm
                    title={`删除学员「${row.name || row.username || '该学员'}」？`}
                    description="账号会被删除，无法再登录；不可恢复。"
                    okText="删除"
                    okButtonProps={{ danger: true }}
                    cancelText="取消"
                    onConfirm={() => openDeleteMember(row)}
                  >
                    <LinkAction style={{ color: 'var(--bp-orange)' }}>删除账号</LinkAction>
                  </Popconfirm>
                )}
              </Space>
            ),
          },
        ]
      : []),
  ];
}

export function buildTeacherColumns(opts: {
  updateTeacherLevel: (row: ClassTeacherGrant) => Promise<void> | void;
  removeTeacher: (row: ClassTeacherGrant) => Promise<void> | void;
}): ColumnsType<ClassTeacherGrant> {
  const { updateTeacherLevel, removeTeacher } = opts;
  return [
    { title: '老师', dataIndex: 'userName', render: (v?: string) => v || '—' },
    { title: '所属组', dataIndex: 'deptName', width: 130, render: (v?: string) => v || '—' },
    {
      title: '权限',
      dataIndex: 'accessLevel',
      width: 100,
      render: (v?: number) => <Tag color={v === 2 ? 'orange' : 'blue'}>{v === 2 ? '可管理' : '只读'}</Tag>,
    },
    { title: '授权时间', dataIndex: 'createAt', width: 160, render: (v?: string) => v || '—' },
    {
      title: '操作',
      key: 'ops',
      width: 170,
      render: (_: unknown, row) => (
        <Space size={12}>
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
        </Space>
      ),
    },
  ];
}
