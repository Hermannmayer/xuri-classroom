import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useMobileHeaderBack, useMobileHeaderTitle } from '../../navigation/mobileNav';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  App,
  Badge,
  Button,
  Form,
  Space,
} from 'antd';
import type { TreeDataNode } from 'antd';
import { PlusOutlined, ReloadOutlined, UserAddOutlined } from '@ant-design/icons';
import { get, post } from '../../api';
import { can, loadAuthorities } from '../../auth/permissions';
import { ClassTreeSidebar } from './ClassTreeSidebar';
import { ClassDetailCard } from './ClassDetailCard';
import { ClassMemberModals } from './ClassMemberModals';
import { ClassGrantPendingModals } from './ClassGrantPendingModals';
import { useClassTeacherGrant } from './useClassTeacherGrant';
import {
  buildCandidateColumns,
  buildMemberColumns,
  buildPendingColumns,
  buildTeacherColumns,
} from './classTableColumns';
import { runBatchMemberAction, runBatchMemberStatus } from './classBatchActions';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import {
  collectIds,
  filterTree,
  findNode,
  firstSelectable,
  normalizeTree,
  toTreeData,
  type ClassNode,
} from './classTreeHelpers';


interface ClassMember {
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

interface MemberFormValues {
  name: string;

  phone: string;
  password: string;
  email?: string;
}



/** 班级管理（老师 / 管理员视角） */
export default function TeachingClasses({ embedded = false }: { embedded?: boolean }) {
  const { message } = App.useApp();
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();

  const createFromQuery = useRef(false);


  const [authorities, setAuthorities] = useState<string[]>([]);
  const [authoritiesReady, setAuthoritiesReady] = useState(false);
  useEffect(() => {
    void loadAuthorities()
      .then((list) => setAuthorities(list))
      .finally(() => setAuthoritiesReady(true));
  }, []);

  const canList = can(authorities, PERMISSION_CODES.classList);
  const canDetail = can(authorities, PERMISSION_CODES.classDetail);
  const canGrant = can(authorities, PERMISSION_CODES.classGrant);
  const canCreateMember = can(authorities, PERMISSION_CODES.classMemberCreate);
  const canApprove = can(authorities, PERMISSION_CODES.classMemberApprove);
  const canAssign = can(authorities, PERMISSION_CODES.classMemberAssign);

  const canDeptUpdate = can(authorities, PERMISSION_CODES.systemDeptUpdate);
  const canDeptDelete = can(authorities, PERMISSION_CODES.systemDeptDelete);
  const canMemberUpdate = can(authorities, PERMISSION_CODES.classMemberUpdate);
  const canMemberDelete = can(authorities, PERMISSION_CODES.classMemberDelete);


  const [tree, setTree] = useState<ClassNode[]>([]);
  const [treeLoading, setTreeLoading] = useState(true);
  const [globalRegisterEnabled, setGlobalRegisterEnabled] = useState<boolean>();
  const [keyword, setKeyword] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);



  const routeParams = useParams<{ classId?: string }>();
  const [selectedId, setSelectedId] = useState<string | undefined>(
    () => routeParams.classId || searchParams.get('classId') || undefined,
  );
  useEffect(() => {
    setSelectedMemberKeys([]);
  }, [selectedId]);

  const selectedIdRef = useRef<string | undefined>(undefined);

  const isMobileRef = useRef(isMobile);
  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);
  useEffect(() => {
    isMobileRef.current = isMobile;
  }, [isMobile]);








  useEffect(() => {
    if (treeLoading) return;
    const inTree = selectedId && findNode(tree, selectedId) ? selectedId : undefined;
    if (inTree === (searchParams.get('classId') || undefined)) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (inTree) next.set('classId', inTree);
        else next.delete('classId');
        return next;
      },
      { replace: true },
    );
  }, [selectedId, tree, treeLoading, searchParams, setSearchParams]);

  const loadTree = useCallback(async (): Promise<string | undefined> => {
    setTreeLoading(true);
    try {
      const list = await get<ClassNode[]>('/api/teaching/classes/tree');
      const nodes = normalizeTree(Array.isArray(list) ? list : []);
      setTree(nodes);
      const keep = selectedIdRef.current;


      const nextId = keep && findNode(nodes, keep) ? keep : isMobileRef.current ? undefined : firstSelectable(nodes)?.id;
      setSelectedId(nextId);
      return nextId;
    } catch (e) {
      message.error((e as Error).message || '读取班级列表失败');
      setTree([]);
      setSelectedId(undefined);
      return undefined;
    } finally {
      setTreeLoading(false);
    }
  }, [message]);

  useEffect(() => {
    void loadTree();
    get<{ globalEnabled: boolean }>('/api/public/registerOptions')
      .then((options) => setGlobalRegisterEnabled(Boolean(options?.globalEnabled)))
      .catch(() => setGlobalRegisterEnabled(undefined));
  }, [loadTree]);

  // 搜索/换树之后默认展开全部（班级树不该折叠，多层班级找不到）
  const visibleTree = useMemo(() => filterTree(tree, keyword), [tree, keyword]);
  useEffect(() => {
    setExpandedKeys(collectIds(visibleTree));
  }, [visibleTree]);

  const treeData = useMemo<TreeDataNode[]>(() => toTreeData(visibleTree), [visibleTree]);
  /** 手机端班级卡片：容器班当分组标题，教学班一张卡一行，点击进详情 */
  const mobileClassList = useMemo(() => {
    const out: Array<{ node: ClassNode; depth: number }> = [];
    const walk = (nodes: ClassNode[], depth: number) => {
      for (const node of nodes) {
        out.push({ node, depth });
        if (node.children?.length) walk(node.children, depth + 1);
      }
    };
    walk(visibleTree, 0);
    return out;
  }, [visibleTree]);

  const hasOpenRegisterClass = useMemo(() => {
    const walk = (nodes: ClassNode[]): boolean =>
      nodes.some((node) => Boolean(node.allowRegister) || walk(node.children ?? []));
    return walk(tree);
  }, [tree]);

  const selected = useMemo(() => (selectedId ? findNode(tree, selectedId) : undefined), [tree, selectedId]);
  useMobileHeaderTitle(isMobile && selectedId ? selected?.name || '班级详情' : undefined);
  useMobileHeaderBack(isMobile && selectedId ? () => setSelectedId(undefined) : null);





  const readOnlyClass = selected?.manageable === false;


  const [members, setMembers] = useState<ClassMember[]>([]);
  const [selectedMemberKeys, setSelectedMemberKeys] = useState<string[]>([]);

  const [detailTab, setDetailTab] = useState<string>('members');
  const [batchAction, setBatchAction] = useState<'transfer' | 'add' | 'delete'>();
  const [batchTarget, setBatchTarget] = useState<string>();
  const [batchDeleteInput, setBatchDeleteInput] = useState('');
  const [batchSaving, setBatchSaving] = useState(false);
  const [memberLoading, setMemberLoading] = useState(false);

  const loadMembers = useCallback(
    async (deptId?: string) => {
      if (!deptId || !canDetail || selected?.classKind === 'group') {
        setMembers([]);
        setMemberLoading(false);
        return;
      }
      setMemberLoading(true);
      try {
        const list = await get<ClassMember[]>('/api/teaching/classes/members', { deptId });
        setMembers(Array.isArray(list) ? list : []);
      } catch (e) {
        message.error((e as Error).message || '读取班级成员失败');
        setMembers([]);
      } finally {
        setMemberLoading(false);
      }
    },
    [canDetail, message, selected?.classKind],
  );

  useEffect(() => {
    void loadMembers(selectedId);
  }, [loadMembers, selectedId]);

  const refreshAll = async () => {
    const before = selectedId;
    const nextId = await loadTree();

    if (nextId && nextId === before) await loadMembers(nextId);
  };


  const [pendingOpen, setPendingOpen] = useState(false);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pending, setPending] = useState<ClassMember[]>([]);

  const [pendingDept, setPendingDept] = useState<Record<string, string>>({});
  const [approvingId, setApprovingId] = useState<string>();

  const classOptions = useMemo(() => {
    const result: { value: string; label: string }[] = [];
    const walk = (nodes: ClassNode[], prefix: string) => {
      nodes.forEach((node) => {
        const name = node.name || '(未命名班级)';
        const label = prefix ? `${prefix} / ${name}` : name;

        if (node.classKind !== 'group') result.push({ value: node.id, label });
        if (node.children?.length) walk(node.children, label);
      });
    };
    walk(tree, '');
    return result;
  }, [tree]);

  const loadPending = useCallback(async () => {
    if (!canDetail) {
      setPending([]);
      return;
    }
    setPendingLoading(true);
    try {
      const list = await get<ClassMember[]>('/api/teaching/classes/pending-students');
      const rows = Array.isArray(list) ? list : [];
      setPending(rows);
      setPendingDept((prev) => {
        const next = { ...prev };
        rows.forEach((row) => {
          if (!next[row.id]) next[row.id] = row.deptId || selected?.id || '';
        });
        return next;
      });
    } catch (e) {
      message.error((e as Error).message || '读取待审核学员失败');
      setPending([]);
    } finally {
      setPendingLoading(false);
    }
  }, [canDetail, message, selected?.id]);

  useEffect(() => {
    if (canDetail) void loadPending();
  }, [canDetail, loadPending]);

  const openPending = () => {
    setPendingOpen(true);
    void loadPending();
  };

  const approvePending = async (row: ClassMember) => {
    if (!canApprove) return;

    const currentValid = classOptions.some((option) => option.value === row.deptId);
    const deptId = pendingDept[row.id] || (currentValid ? row.deptId : undefined);
    if (!deptId) {
      message.warning('请先为这个学员选择教学班');
      return;
    }
    setApprovingId(row.id);
    try {
      await post('/api/teaching/classes/pending-students/approve', { userId: row.id, deptId });
      message.success('已通过 ' + (row.name || row.phone || '该学员') + ' 的注册申请');
      setPending((prev) => prev.filter((item) => item.id !== row.id));
      await loadTree();
      if (selected?.id === deptId) await loadMembers(deptId);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setApprovingId(undefined);
    }
  };

  const rejectPending = async (row: ClassMember) => {
    try {
      await post('/api/teaching/classes/pending-students/reject', { userId: row.id });
      message.success('已拒绝 ' + (row.name || row.phone || '该学员') + ' 的注册申请');
      setPending((prev) => prev.filter((item) => item.id !== row.id));
      await loadTree();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const pendingColumns = buildPendingColumns<ClassMember>({
    canApprove,
    tree,
    classOptions,
    pendingDept,
    setPendingDept,
    approvingId,
    approvePending,
    rejectPending,
  });



  const [assignTarget, setAssignTarget] = useState<ClassMember | null>(null);
  const [assignPrimary, setAssignPrimary] = useState<string>();
  const [assignExtras, setAssignExtras] = useState<string[]>([]);
  const [assignSaving, setAssignSaving] = useState(false);

  const openAssign = (row: ClassMember) => {
    setAssignTarget(row);
    setAssignPrimary(row.primaryDeptId || row.deptId || '');
    setAssignExtras(row.extraDeptIds ?? []);
  };

  const closeAssign = () => {
    setAssignTarget(null);
    setAssignPrimary(undefined);
    setAssignExtras([]);
  };

  const submitAssign = async () => {
    if (!assignTarget || !assignPrimary || assignSaving) return;
    if (assignExtras.length > 2) {
      message.warning('兼报班最多 2 个，加上主班一共最多 3 个班');
      return;
    }
    if (assignExtras.includes(assignPrimary)) {
      message.warning('兼报班不能和主班相同');
      return;
    }
    setAssignSaving(true);
    try {
      await post('/api/teaching/classes/member/assign', {
        userId: assignTarget.id,
        primaryDeptId: assignPrimary,
        extraDeptIds: assignExtras,
      });
      message.success('已更新班级归属');
      closeAssign();
      await Promise.all([loadMembers(selected?.id), loadTree()]);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setAssignSaving(false);
    }
  };

  const removeExtraMember = async (row: ClassMember) => {
    if (!selected) return;
    try {
      await post('/api/teaching/classes/member/remove-extra', { deptId: selected.id, id: row.id });
      message.success('已把「' + (row.name || row.username || '该学员') + '」移出本班');
      await Promise.all([loadMembers(selected.id), loadTree()]);
    } catch (e) {
      message.error((e as Error).message);
    }
  };


  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsMode, setSettingsMode] = useState<'create' | 'edit'>('create');
  const [settingsNode, setSettingsNode] = useState<ClassNode | null>(null);

  const [settingsParentId, setSettingsParentId] = useState<string>();

  const [deleteTarget, setDeleteTarget] = useState<ClassNode | null>(null);

  const openCreateClass = (parentId?: string) => {
    setSettingsMode('create');
    setSettingsNode(null);
    setSettingsParentId(parentId);
    setSettingsOpen(true);
  };

  const openClassSettings = () => {
    if (!selected) return;
    setSettingsMode('edit');
    setSettingsNode(selected);
    setSettingsOpen(true);
  };

  const [statusSaving, setStatusSaving] = useState(false);

  /** 停用/启用当前班级：后端会把没有其他在册班的学员账号一并停用或恢复 */
  const switchClassStatus = async (disabled: boolean) => {
    if (!selected) return;
    setStatusSaving(true);
    try {
      await post('/api/teaching/classes/status', { deptId: selected.id, disabled });
      message.success(disabled ? '已停用班级，班里没有其他在册班的学员已一并停用' : '已启用班级，相关学员账号已恢复');
      await refreshAll();
      if (!disabled) {
        await loadMembers(selected.id);
      }
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setStatusSaving(false);
    }
  };






  useEffect(() => {
    if (createFromQuery.current) return;
    if (searchParams.get('create') !== '1') return;
    if (!authoritiesReady || treeLoading) return;
    createFromQuery.current = true;

    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('create');
        return next;
      },
      { replace: true },
    );
    if (canList) openCreateClass();
  }, [searchParams, setSearchParams, authoritiesReady, treeLoading, canList]);

  /** 删除成功后刷新树和成员；选中项由 loadTree 重新挑，选中没变时它会补刷成员 */
  const handleClassDeleted = () => {
    void refreshAll();
  };


  const [memberOpen, setMemberOpen] = useState(false);
  const [memberSaving, setMemberSaving] = useState(false);
  const [memberForm] = Form.useForm<MemberFormValues>();
  const [importOpen, setImportOpen] = useState(false);


  const [editingMember, setEditingMember] = useState<ClassMember | null>(null);
  const [memberEditSaving, setMemberEditSaving] = useState(false);
  const [deleteMemberTarget, setDeleteMemberTarget] = useState<ClassMember | null>(null);
  const [deleteMemberInput, setDeleteMemberInput] = useState('');
  const [deleteMemberSaving, setDeleteMemberSaving] = useState(false);
  const [memberEditForm] = Form.useForm<{
    name: string;
    phone: string;
    email?: string;
    status: number;
    password?: string;
  }>();

  // 弹窗里的 Form 要等 open=true 才会挂载；在挂载之前 resetFields 既会触发 antd 的 「Instance created by useForm is not connected to any Form element」告警，也清不掉上一轮的残留值。

  const openMemberModal = () => {
    setMemberOpen(true);
  };

  useEffect(() => {
    if (memberOpen) {
      memberForm.resetFields();
    }
  }, [memberOpen, memberForm]);

  const submitMember = async () => {
    if (!selected || memberSaving) return;
    let values: MemberFormValues;
    try {
      values = await memberForm.validateFields();
    } catch {
      return;
    }
    setMemberSaving(true);
    try {
      await post('/api/teaching/classes/member/create', {
        deptId: selected.id,
        name: values.name.trim(),

        phone: values.phone.trim(),
        password: values.password,
        email: values.email?.trim() || undefined,
      });
      message.success('已添加学员 ' + values.name.trim());
      setMemberOpen(false);
      await Promise.all([loadMembers(selected.id), loadTree()]);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setMemberSaving(false);
    }
  };



  const [addExistingOpen, setAddExistingOpen] = useState(false);
  const [candidateSource, setCandidateSource] = useState<string>();
  const [candidateKeyword, setCandidateKeyword] = useState('');
  const [candidates, setCandidates] = useState<ClassMember[]>([]);
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [candidateSelected, setCandidateSelected] = useState<string[]>([]);
  const [addingExisting, setAddingExisting] = useState(false);

  const openAddExisting = () => {
    setAddExistingOpen(true);
    setCandidateSource(undefined);
    setCandidateKeyword('');
    setCandidates([]);
    setCandidateSelected([]);
  };

  const loadCandidates = useCallback(async () => {
    if (!selected || !candidateSource) {
      setCandidates([]);
      return;
    }
    setCandidateLoading(true);
    try {
      const list = await get<ClassMember[]>('/api/teaching/classes/member/candidates', {
        targetDeptId: selected.id,
        sourceDeptId: candidateSource,
        keyword: candidateKeyword.trim() || undefined,
      });
      setCandidates(Array.isArray(list) ? list : []);
    } catch (e) {
      message.error((e as Error).message || '读取候选学员失败');
      setCandidates([]);
    } finally {
      setCandidateLoading(false);
    }
  }, [candidateKeyword, candidateSource, message, selected]);

  useEffect(() => {
    if (!addExistingOpen || !candidateSource) {
      setCandidates([]);
      return;
    }
    const timer = window.setTimeout(() => void loadCandidates(), 250);
    return () => window.clearTimeout(timer);
  }, [addExistingOpen, candidateSource, candidateKeyword, loadCandidates]);

  const submitAddExisting = async () => {
    if (!selected || !candidateSource || candidateSelected.length === 0 || addingExisting) return;
    setAddingExisting(true);
    try {
      const result = await post<{ added: number; skipped?: { name?: string; reason?: string }[] }>(
        '/api/teaching/classes/member/add-existing',
        { deptId: selected.id, sourceDeptId: candidateSource, userIds: candidateSelected },
      );
      if (result.added > 0) {
        message.success('已把 ' + result.added + ' 名学员加入本班（兼报）');
      }
      if (result.skipped?.length) {
        message.warning(
          '跳过 ' + result.skipped.length + ' 人：' +
            result.skipped.map((item) => (item.name || '') + '（' + (item.reason || '') + '）').join('、'),
        );
      }
      setCandidateSelected([]);
      setAddExistingOpen(false);
      await Promise.all([loadMembers(selected.id), loadTree()]);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setAddingExisting(false);
    }
  };

  const candidateColumns = buildCandidateColumns<ClassMember>();

  const openEditMember = (row: ClassMember) => {
    setEditingMember(row);
  };

  const submitEditMember = async () => {
    if (!selected || !editingMember || memberEditSaving) return;
    let values: { name: string; phone: string; email?: string; status: number; password?: string };
    try {
      values = await memberEditForm.validateFields();
    } catch {
      return;
    }
    setMemberEditSaving(true);
    try {
      await post('/api/teaching/classes/member/update', {
        deptId: selected.id,
        id: editingMember.id,
        name: values.name.trim(),
        phone: values.phone.trim(),
        email: values.email?.trim() || undefined,
        status: values.status,
        password: values.password || undefined,
      });
      message.success('已保存学员信息');
      setEditingMember(null);
      await Promise.all([loadMembers(selected.id), loadTree()]);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setMemberEditSaving(false);
    }
  };

  const openDeleteMember = (row: ClassMember) => {
    setDeleteMemberTarget(row);
    setDeleteMemberInput('');
  };

  const removeMember = async () => {
    if (!selected || !deleteMemberTarget) return;
    const typed = deleteMemberInput.trim();
    const name = (deleteMemberTarget.name || '').trim();
    const phone = (deleteMemberTarget.phone || '').trim();
    if (!typed || (typed !== name && typed !== phone)) {
      message.warning('请输入该学员的姓名或手机号确认删除');
      return;
    }
    setDeleteMemberSaving(true);
    try {
      await post('/api/teaching/classes/member/delete', { deptId: selected.id, id: deleteMemberTarget.id });
      message.success('已删除学员 ' + (deleteMemberTarget.name || ''));
      setDeleteMemberTarget(null);
      setDeleteMemberInput('');
      await Promise.all([loadMembers(selected.id), loadTree()]);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setDeleteMemberSaving(false);
    }
  };


  const {
    grantOpen,
    grantSaving,
    teacherPickerOpen,
    setTeacherPickerOpen,
    teachers,
    teacherLoading,
    options,
    optionLoading,
    selectedUserIds,
    setSelectedUserIds,
    grantAccessLevel,
    setGrantAccessLevel,
    searchTeacherOptions,
    openGrantModal,
    closeGrantModal,
    removeTeacher,
    submitGrant,
    updateTeacherLevel,
  } = useClassTeacherGrant(selected, message);

  // 已授权的老师不再出现在候选里，避免重复提交

  const selectedMembers = members.filter((row) => selectedMemberKeys.includes(row.id || row.username || ''));

  const batchMemberStatus = async (status: number) => {
    if (!selected || !selectedMembers.length) return;
    await runBatchMemberStatus({
      selected,
      selectedMembers,
      status,
      message,
      onDone: async () => {
        setSelectedMemberKeys([]);
        await Promise.all([loadMembers(selected.id), loadTree()]);
      },
    });
  };

  const openBatchAction = (action: 'transfer' | 'add' | 'delete') => {
    setBatchAction(action);
    setBatchTarget(undefined);
    setBatchDeleteInput('');
  };

  const submitBatchMemberAction = async () => {
    if (!selected || !batchAction || !selectedMembers.length || batchSaving) return;
    setBatchSaving(true);
    try {
      await runBatchMemberAction({
        selected,
        batchAction,
        selectedMembers,
        batchTarget,
        batchDeleteInput,
        message,
        onSuccess: async () => {
          setBatchAction(undefined);
          setSelectedMemberKeys([]);
          await Promise.all([loadMembers(selected.id), loadTree()]);
        },
      });
    } finally {
      setBatchSaving(false);
    }
  };

  const memberColumns = buildMemberColumns<ClassMember>({
    canMemberUpdate,
    canMemberDelete,
    canAssign,
    readOnlyClass,
    openEditMember,
    openAssign,
    removeExtraMember,
    openDeleteMember,
  });

  const teacherColumns = buildTeacherColumns({
    updateTeacherLevel,
    removeTeacher,
  });

  return (
    <div>

      <div
        style={{
          display: 'flex',
          alignItems: isMobile ? 'flex-start' : 'flex-end',
          justifyContent: embedded ? 'flex-end' : 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: embedded ? 12 : 14,
        }}
      >
        {!embedded && (
          <div style={{ minWidth: 0, flex: '1 1 auto' }}>
            <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>
              CLASS / 班级管理
            </div>
            <h2 className="bp-title" style={{ fontSize: 18, margin: '6px 0 0', letterSpacing: '0.06em' }}>
              班级管理
            </h2>
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 4 }}>
              班级是学员的教学单位：维护学员、任课老师；题库/考试/问卷在资源授权里分配
            </div>
          </div>
        )}
        <Space wrap>
          {canList && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => openCreateClass(selected?.classKind === 'group' ? selected.id : undefined)}
            >
              新建班级
            </Button>
          )}
          {canDetail && (
            <Badge count={pending.length} size="small" offset={[-2, 2]}>
              <Button icon={<UserAddOutlined />} onClick={openPending}>
                待审核学员
              </Button>
            </Badge>
          )}
          <Button icon={<ReloadOutlined />} loading={treeLoading} onClick={() => void refreshAll()}>
            刷新
          </Button>
        </Space>
      </div>

      {canList && globalRegisterEnabled && !hasOpenRegisterClass && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          title={tree.length === 0 ? '还没有班级，学员暂时无法注册' : '全局注册已开启，但你的班级还没有开放注册'}
          description={
            tree.length === 0
              ? '先新建教学班，并在班级设置里打开「开放注册」，登录页才会出现注册入口。'
              : '学员登录页不会出现你的班；请选中教学班 → 班级设置 → 打开「开放注册」。'
          }
        />
      )}

      <div
        style={{
          display: 'flex',
          flexDirection: isMobile ? 'column' : 'row',
          alignItems: isMobile ? 'flex-start' : 'stretch',
          gap: 12,
        }}
      >
        <ClassTreeSidebar
          isMobile={isMobile}
          selectedId={selectedId}
          setSelectedId={setSelectedId}
          keyword={keyword}
          setKeyword={setKeyword}
          treeLoading={treeLoading}
          treeLength={tree.length}
          visibleTreeLength={visibleTree.length}
          mobileClassList={mobileClassList}
          treeData={treeData}
          expandedKeys={expandedKeys}
          setExpandedKeys={setExpandedKeys}
        />

        <ClassDetailCard
          isMobile={isMobile}
          selected={selected}
          treeLoading={treeLoading}
          detailTab={detailTab}
          setDetailTab={setDetailTab}
          members={members}
          memberLoading={memberLoading}
          memberColumns={memberColumns}
          selectedMemberKeys={selectedMemberKeys}
          setSelectedMemberKeys={setSelectedMemberKeys}
          readOnlyClass={readOnlyClass}
          canCreateMember={canCreateMember}
          canAssign={canAssign}
          canGrant={canGrant}
          canDeptUpdate={canDeptUpdate}
          canDeptDelete={canDeptDelete}
          canDetail={canDetail}
          canMemberUpdate={canMemberUpdate}
          canMemberDelete={canMemberDelete}
          statusSaving={statusSaving}
          openMemberModal={openMemberModal}
          openAddExisting={openAddExisting}
          setImportOpen={setImportOpen}
          openGrantModal={openGrantModal}
          openClassSettings={openClassSettings}
          switchClassStatus={switchClassStatus}
          setDeleteTarget={setDeleteTarget}
          loadMembers={loadMembers}
          openEditMember={openEditMember}
          openAssign={openAssign}
          removeExtraMember={removeExtraMember}
          openDeleteMember={openDeleteMember}
          batchMemberStatus={batchMemberStatus}
          openBatchAction={openBatchAction}
        />
      </div>



      <ClassMemberModals
        isMobile={isMobile}
        tree={tree}
        selected={selected}
        addExistingOpen={addExistingOpen}
        setAddExistingOpen={setAddExistingOpen}
        addingExisting={addingExisting}
        candidateSelected={candidateSelected}
        setCandidateSelected={setCandidateSelected}
        submitAddExisting={submitAddExisting}
        candidateSource={candidateSource}
        setCandidateSource={setCandidateSource}
        candidateKeyword={candidateKeyword}
        setCandidateKeyword={setCandidateKeyword}
        candidateLoading={candidateLoading}
        candidates={candidates}
        candidateColumns={candidateColumns}
        assignTarget={assignTarget}
        closeAssign={closeAssign}
        submitAssign={submitAssign}
        assignSaving={assignSaving}
        assignPrimary={assignPrimary}
        setAssignPrimary={setAssignPrimary}
        assignExtras={assignExtras}
        setAssignExtras={setAssignExtras}
        memberOpen={memberOpen}
        setMemberOpen={setMemberOpen}
        submitMember={submitMember}
        memberSaving={memberSaving}
        memberForm={memberForm}
        editingMember={editingMember}
        setEditingMember={setEditingMember}
        submitEditMember={submitEditMember}
        memberEditSaving={memberEditSaving}
        memberEditForm={memberEditForm}
        batchAction={batchAction}
        setBatchAction={setBatchAction}
        submitBatchMemberAction={submitBatchMemberAction}
        batchSaving={batchSaving}
        selectedMemberKeys={selectedMemberKeys}
        batchDeleteInput={batchDeleteInput}
        setBatchDeleteInput={setBatchDeleteInput}
        batchTarget={batchTarget}
        setBatchTarget={setBatchTarget}
        deleteMemberTarget={deleteMemberTarget}
        setDeleteMemberTarget={setDeleteMemberTarget}
        removeMember={removeMember}
        deleteMemberSaving={deleteMemberSaving}
        deleteMemberInput={deleteMemberInput}
        setDeleteMemberInput={setDeleteMemberInput}
      />

      <ClassGrantPendingModals
        isMobile={isMobile}
        tree={tree}
        selected={selected}
        grantOpen={grantOpen}
        closeGrantModal={closeGrantModal}
        teachers={teachers}
        teacherLoading={teacherLoading}
        teacherColumns={teacherColumns}
        updateTeacherLevel={updateTeacherLevel}
        removeTeacher={removeTeacher}
        setTeacherPickerOpen={setTeacherPickerOpen}
        teacherPickerOpen={teacherPickerOpen}
        grantAccessLevel={grantAccessLevel}
        setGrantAccessLevel={setGrantAccessLevel}
        options={options}
        optionLoading={optionLoading}
        selectedUserIds={selectedUserIds}
        setSelectedUserIds={setSelectedUserIds}
        searchTeacherOptions={searchTeacherOptions}
        grantSaving={grantSaving}
        submitGrant={submitGrant}
        importOpen={importOpen}
        setImportOpen={setImportOpen}
        refreshAll={refreshAll}
        deleteTarget={deleteTarget}
        setDeleteTarget={setDeleteTarget}
        handleClassDeleted={handleClassDeleted}
        pendingOpen={pendingOpen}
        setPendingOpen={setPendingOpen}
        pending={pending}
        pendingLoading={pendingLoading}
        pendingColumns={pendingColumns}
        classOptions={classOptions}
        pendingDept={pendingDept}
        setPendingDept={setPendingDept}
        approvingId={approvingId}
        approvePending={approvePending}
        rejectPending={rejectPending}
        loadPending={loadPending}
        settingsOpen={settingsOpen}
        setSettingsOpen={setSettingsOpen}
        settingsMode={settingsMode}
        settingsNode={settingsNode}
        settingsParentId={settingsParentId}
        canDeptDelete={canDeptDelete}
      />
    </div>
  );
}
