/**
 * 权限与角色管理页面：三栏式能力卡配置、实时侧边栏菜单预览与专家模式底层权限树。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  Alert,
  App,
  Badge,
  Button,
  Drawer,
  Empty,
  Form,
  Grid,
  Input,
  Modal,
  Popconfirm,
  Radio,
  Segmented,
  Select,
  Spin,
  Switch,
  Tabs,
  Tag,
  Tooltip,
  Tree,
} from 'antd';
import type { TreeDataNode, TreeProps } from 'antd';
import {
  EyeOutlined,
  LockOutlined,
  PlusOutlined,
  SearchOutlined,
  SettingOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import LinkAction from '../../components/LinkAction';
import ActionGuard from '../../extensions/ActionGuard';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import { can, loadAuthorities, notifyAuthChanged } from '../../auth/permissions';
import { isAdminRole } from '../../auth/roles';
import {
  get,
  getWithPagination,
  post,
  type EffectivePermissionView,
  type PermissionGroup,
  type PermissionItem,
  type RoleView,
} from '../../api';
import {
  capabilityStateToCodes,
  codesToCapabilityState,
  EXPERT_ONLY_CODES,
  getStaffCardCodesAtLevel,
  IMPLICIT_BASE_CODES,
  previewSidebarMenus,
  STAFF_CAPABILITY_CARDS,
  STANDARD_ROLE_TEMPLATES,
  STUDENT_CAPABILITY_SWITCHES,
  type CapabilityState,
  type DataScope,
  type RoleCategory,
} from './permissionCapabilities';

const BUILTIN_CODES = new Set(['admin', 'teacher', 'student', 'xueyuan']);
const isBuiltin = (role: RoleView) => BUILTIN_CODES.has(role.code ?? '');

const authoritiesOf = (role: RoleView | undefined) =>
  (role?.authorities ?? []).map((code) => code.trim()).filter(Boolean);

const sameMembers = (a: Set<string>, b: Set<string>) => {
  if (a.size !== b.size) return false;
  for (const value of a) {
    if (!b.has(value)) return false;
  }
  return true;
};

const DATA_SCOPE_OPTIONS: { value: DataScope; label: string; desc: string }[] = [
  { value: 'all', label: '全部数据', desc: '可查看与管理全校/全站所有教学与业务数据' },
  { value: 'assigned', label: '负责班级与授权资源', desc: '仅限本人创建、担任教师或被协作者授权的资源' },
  { value: 'self', label: '仅本人', desc: '仅限个人学习记录、个人答卷与本人创建的数据' },
];

const ROLE_ITEM_BTN: CSSProperties = {
  display: 'block',
  width: '100%',
  padding: '8px 10px',
  background: 'transparent',
  border: 'none',
  textAlign: 'left',
  font: 'inherit',
  color: 'inherit',
  cursor: 'pointer',
};

type RoleFormValues = {
  name: string;
  code: string;
  remark?: string;
  templateId?: string;
  category?: RoleCategory;
  presetRoleId?: string;
};

type DraftState = {
  roleId?: string;
  codes: Set<string>;
  dataScope?: DataScope;
};

export default function SystemPermissions({ embedded = false }: { embedded?: boolean } = {}) {
  const { message, modal } = App.useApp();
  const [groups, setGroups] = useState<PermissionGroup[]>([]);
  const [roles, setRoles] = useState<RoleView[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeRoleId, setActiveRoleId] = useState<string>();
  const [draftState, setDraftState] = useState<DraftState>({ codes: new Set<string>() });
  const [diagInput, setDiagInput] = useState('');
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [diagResult, setDiagResult] = useState<EffectivePermissionView | null>(null);

  const [myAuthorities, setMyAuthorities] = useState<string[]>([]);
  const screens = Grid.useBreakpoint();
  const isDesktop = Boolean(screens.xl);
  const isTablet = Boolean(screens.md) && !screens.xl;
  const isMobile = !screens.md;
  const [previewDrawerOpen, setPreviewDrawerOpen] = useState(false);
  useEffect(() => {
    void loadAuthorities().then(setMyAuthorities);
  }, []);

  const canCreateRole = can(myAuthorities, PERMISSION_CODES.systemRoleCreate);
  const canUpdateRole = can(myAuthorities, PERMISSION_CODES.systemRoleUpdate);
  const canDeleteRole = can(myAuthorities, PERMISSION_CODES.systemRoleDelete);
  const operatorHasAllScope = useMemo(() => {
    if (isAdminRole(myAuthorities)) return true;
    const myRoleCodes = new Set(
      myAuthorities
        .filter((a) => a.toUpperCase().startsWith('ROLE_'))
        .map((a) => a.slice(5).toLowerCase()),
    );
    return roles.some((r) => r.code && myRoleCodes.has(r.code.toLowerCase()) && r.dataScope === 'all');
  }, [myAuthorities, roles]);

  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleView | null>(null);
  const [savingRole, setSavingRole] = useState(false);
  const [roleForm] = Form.useForm<RoleFormValues>();

  const [expertOpen, setExpertOpen] = useState(false);
  const [expertKeyword, setExpertKeyword] = useState('');
  const [expertExpanded, setExpertExpanded] = useState<string[]>([]);

  const load = useCallback(
    async (silent = false): Promise<RoleView[]> => {
      if (!silent) setLoading(true);
      try {
        const [catalog, rolePage] = await Promise.all([
          get<PermissionGroup[]>('/api/system/permission/list'),
          getWithPagination<RoleView>('/api/system/role/list', { current: 1, pageSize: 100 }),
        ]);
        const nextGroups = Array.isArray(catalog) ? catalog : [];
        const nextRoles = rolePage.data ?? [];
        setGroups(nextGroups);
        setRoles(nextRoles);
        setActiveRoleId((prev) => (prev && nextRoles.some((role) => role.id === prev) ? prev : nextRoles[0]?.id));
        return nextRoles;
      } catch (e) {
        message.error((e as Error).message || '加载权限配置失败');
        return [];
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [message],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const activeRole = useMemo(() => roles.find((role) => role.id === activeRoleId), [roles, activeRoleId]);
  const activeAuthorities = useMemo(() => authoritiesOf(activeRole), [activeRole]);
  const editorLocked = activeRole?.code === 'admin' || !canUpdateRole;

  const draft = useMemo(() => {
    if (activeRoleId && draftState.roleId === activeRoleId) return draftState.codes;
    return new Set(activeAuthorities);
  }, [activeRoleId, draftState, activeAuthorities]);

  const commitDraft = useCallback(
    (updater: (prev: Set<string>) => Set<string>) => {
      setDraftState((prev) => {
        const base = activeRoleId && prev.roleId === activeRoleId ? prev.codes : new Set(activeAuthorities);
        const keepScope = prev.roleId === activeRoleId ? prev.dataScope : undefined;
        return { roleId: activeRoleId, codes: updater(base), dataScope: keepScope };
      });
    },
    [activeRoleId, activeAuthorities],
  );

  const allItems = useMemo(() => groups.flatMap((group) => group.permissions ?? []), [groups]);
  const itemByCode = useMemo(() => {
    const map = new Map<string, PermissionItem>();
    for (const item of allItems) map.set(item.code, item);
    return map;
  }, [allItems]);

  const activeDataScope: DataScope = useMemo(() => {
    if (activeRole?.dataScope === 'all' || activeRole?.dataScope === 'assigned' || activeRole?.dataScope === 'self') {
      return activeRole.dataScope;
    }
    if (activeRole?.code === 'admin') return 'all';
    if (activeRole?.roleCategory === 'student' || activeRole?.code === 'student' || activeRole?.code === 'xueyuan') {
      return 'self';
    }
    return 'assigned';
  }, [activeRole]);

  const draftDataScope: DataScope = useMemo(() => {
    if (activeRoleId && draftState.roleId === activeRoleId && draftState.dataScope) {
      return draftState.dataScope;
    }
    return activeDataScope;
  }, [activeRoleId, draftState, activeDataScope]);

  const dirty = useMemo(() => {
    if (editorLocked) return false;
    return !sameMembers(draft, new Set(activeAuthorities)) || draftDataScope !== activeDataScope;
  }, [draft, activeAuthorities, editorLocked, draftDataScope, activeDataScope]);

  const changeCount = useMemo(() => {
    if (!dirty) return 0;
    const base = new Set(activeAuthorities);
    let diff = 0;
    for (const c of draft) if (!base.has(c)) diff += 1;
    for (const c of base) if (!draft.has(c)) diff += 1;
    return diff;
  }, [dirty, draft, activeAuthorities]);

  const capabilityState = useMemo<CapabilityState>(() => {
    const base = codesToCapabilityState([...draft], {
      roleCode: activeRole?.code,
    });
    const category = activeRole?.roleCategory ?? base.category;
    return { ...base, category, dataScope: draftDataScope };
  }, [draft, activeRole?.code, activeRole?.roleCategory, draftDataScope]);

  const groupedRoles = useMemo(() => {
    const staff: RoleView[] = [];
    const student: RoleView[] = [];
    for (const role of roles) {
      const cat = role.roleCategory ?? codesToCapabilityState(authoritiesOf(role), { roleCode: role.code }).category;
      if (cat === 'student') student.push(role);
      else staff.push(role);
    }
    return { staff, student };
  }, [roles]);

  const previewMenus = useMemo(
    () => previewSidebarMenus([...draft], activeRole?.code),
    [draft, activeRole?.code],
  );

  const implicitCodesInDraft = useMemo(
    () => [...draft].filter((c) => IMPLICIT_BASE_CODES.has(c)),
    [draft],
  );

  const updateCapabilityState = (nextState: CapabilityState) => {
    if (editorLocked) return;
    const nextCodes = capabilityStateToCodes(nextState);
    setDraftState({ roleId: activeRoleId, codes: new Set(nextCodes), dataScope: nextState.dataScope });
  };

  const handleStaffLevelChange = (cardId: string, level: number) => {
    updateCapabilityState({
      ...capabilityState,
      staffLevels: { ...capabilityState.staffLevels, [cardId]: level },
    });
  };

  const handleStudentSwitchChange = (switchId: string, enabled: boolean) => {
    updateCapabilityState({
      ...capabilityState,
      studentSwitches: { ...capabilityState.studentSwitches, [switchId]: enabled },
    });
  };

  const toggleExpertCode = (code: string, checked: boolean) => {
    if (editorLocked) return;
    commitDraft((prev) => {
      const next = new Set(prev);
      if (checked) next.add(code);
      else next.delete(code);
      return next;
    });
  };

  const expertKeywordNorm = expertKeyword.trim().toLowerCase();
  const expertTreeData = useMemo<TreeDataNode[]>(() => {
    const result: TreeDataNode[] = [];
    for (const group of groups) {
      const items = (group.permissions ?? []).filter(
        (item) =>
          !expertKeywordNorm ||
          item.name.toLowerCase().includes(expertKeywordNorm) ||
          item.code.toLowerCase().includes(expertKeywordNorm),
      );
      if (!items.length) continue;
      result.push({
        key: group.group,
        title: (
          <span style={{ fontWeight: 600, fontSize: 13 }}>
            {group.group}（{items.length}）
          </span>
        ),
        children: items.map((item) => ({
          key: item.code,
          title: (
            <span style={{ fontSize: 12 }}>
              <span>{item.name}</span>
              <span style={{ marginLeft: 6, color: 'var(--bp-hint)', fontSize: 11 }}>{item.code}</span>
              {EXPERT_ONLY_CODES.includes(item.code) && (
                <Tag color="purple" style={{ marginLeft: 6, fontSize: 10, lineHeight: '16px' }}>
                  字典专家码
                </Tag>
              )}
            </span>
          ),
        })),
      });
    }
    return result;
  }, [groups, expertKeywordNorm]);

  const handleExpertTreeCheck: TreeProps['onCheck'] = (_checkedKeys, info) => {
    if (editorLocked) return;
    const key = String(info.node.key);
    const group = groups.find((g) => g.group === key);
    if (group) {
      commitDraft((prev) => {
        const next = new Set(prev);
        for (const item of group.permissions ?? []) {
          if (info.checked) next.add(item.code);
          else next.delete(item.code);
        }
        return next;
      });
    } else {
      toggleExpertCode(key, info.checked);
    }
  };

  const resetDraft = () => {
    setDraftState({ roleId: activeRoleId, codes: new Set(activeAuthorities) });
  };

  const save = async () => {
    if (!activeRole || editorLocked) return;
    setSaving(true);
    try {
      await post('/api/system/role/update', {
        id: activeRole.id,
        roleCategory: capabilityState.category,
        dataScope: draftDataScope,
        authorities: [...draft].filter(Boolean),
      });
      notifyAuthChanged();
      void loadAuthorities(true).then(setMyAuthorities);
      await load(true);
      message.success('权限已实时生效，相关用户刷新页面即可更新菜单');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const selectRole = (role: RoleView) => {
    if (role.id === activeRoleId) return;
    if (dirty) {
      modal.confirm({
        title: '切换角色？',
        content: '当前角色的权限修改还没有保存，切换后会丢弃。',
        okText: '丢弃并切换',
        cancelText: '继续编辑',
        onOk: () => setActiveRoleId(role.id),
      });
      return;
    }
    setActiveRoleId(role.id);
  };

  const openCreateRole = () => {
    setEditingRole(null);
    roleForm.resetFields();
    roleForm.setFieldsValue({ category: 'staff', templateId: 'teacher' });
    setRoleModalOpen(true);
  };

  const openEditRole = (role: RoleView) => {
    setEditingRole(role);
    roleForm.setFieldsValue({ name: role.name ?? '', code: role.code ?? '', remark: role.remark });
    setRoleModalOpen(true);
  };

  const handleTemplateSelect = (templateId?: string) => {
    if (!templateId) return;
    const tpl = STANDARD_ROLE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const currentName = roleForm.getFieldValue('name');
    const currentCode = roleForm.getFieldValue('code');
    roleForm.setFieldsValue({
      category: tpl.state.category,
      presetRoleId: undefined,
      name: currentName || tpl.name,
      code: currentCode || tpl.suggestedCode,
    });
  };

  const submitRole = async () => {
    let values: RoleFormValues;
    try {
      values = await roleForm.validateFields();
    } catch {
      return;
    }
    setSavingRole(true);
    try {
      if (editingRole) {
        await post('/api/system/role/update', {
          id: editingRole.id,
          name: values.name,
          code: values.code,
          remark: values.remark,
        });
        message.success('角色信息已更新');
      } else {
        let initialAuthorities: string[] = [];
        if (values.presetRoleId) {
          const source = roles.find((r) => r.id === values.presetRoleId);
          initialAuthorities = authoritiesOf(source);
        } else if (values.templateId) {
          const tpl = STANDARD_ROLE_TEMPLATES.find((t) => t.id === values.templateId);
          if (tpl) initialAuthorities = capabilityStateToCodes(tpl.state);
        } else if (values.category === 'student') {
          initialAuthorities = [PERMISSION_CODES.portalStudent];
        } else {
          initialAuthorities = [PERMISSION_CODES.portalTeacher];
        }
        await post('/api/system/role/create', {
          name: values.name,
          code: values.code,
          remark: values.remark,
          authorities: initialAuthorities,
        });
        message.success('角色已创建，可在右侧继续微调能力卡');
      }
      setRoleModalOpen(false);
      const nextRoles = await load(true);
      if (!editingRole) {
        const created = nextRoles.find((role) => role.code === values.code);
        if (created) setActiveRoleId(created.id);
      }
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSavingRole(false);
    }
  };

  const removeRole = async (role: RoleView) => {
    try {
      await post('/api/system/role/delete', { id: role.id });
      message.success('角色已删除');
      await load(true);
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const renderRoleListGroup = (title: string, list: RoleView[], emptyText: string) => (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--bp-hint)', padding: '0 6px 6px' }}>
        {title}（{list.length}）
      </div>
      {list.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--bp-hint)', padding: '8px 6px' }}>{emptyText}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {list.map((role) => {
            const selected = role.id === activeRoleId;
            const builtin = isBuiltin(role);
            return (
              <div
                key={role.id}
                style={{
                  border: `1px solid ${selected ? 'var(--bp-orange)' : 'var(--bp-line)'}`,
                  background: selected ? 'var(--bp-orange-tint)' : 'var(--bp-panel)',
                  borderRadius: 6,
                }}
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => selectRole(role)}
                  style={ROLE_ITEM_BTN}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className="bp-title" style={{ fontSize: 13 }}>
                      {role.name || role.code || role.id}
                    </span>
                    {builtin && (
                      <Tag icon={<LockOutlined />} style={{ marginInlineEnd: 0, fontSize: 10, lineHeight: '16px' }}>
                        预设
                      </Tag>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 2 }}>{role.code || '—'}</div>
                </button>
                {(canUpdateRole || (canDeleteRole && !builtin)) && (
                  <div style={{ display: 'flex', gap: 10, padding: '0 10px 6px' }}>
                    {canUpdateRole && (
                      <LinkAction
                        style={{ fontSize: 11 }}
                        aria-label={`编辑角色 ${role.name || role.code || role.id}`}
                        onClick={() => openEditRole(role)}
                      >
                        编辑
                      </LinkAction>
                    )}
                    {canDeleteRole && !builtin && (
                      <ActionGuard action="system.role" tip="演示环境已锁定角色权限体系，不可删除角色">
                        <Popconfirm
                          title={`删除角色「${role.name || role.code || role.id}」？`}
                          description="已绑定该角色的用户会失去对应权限，请先确认。"
                          okText="删除"
                          okButtonProps={{ danger: true }}
                          cancelText="取消"
                          onConfirm={() => void removeRole(role)}
                        >
                          <LinkAction
                            style={{ fontSize: 11, color: 'var(--bp-orange)' }}
                            aria-label={`删除角色 ${role.name || role.code || role.id}`}
                          >
                            删除
                          </LinkAction>
                        </Popconfirm>
                      </ActionGuard>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  if (loading) {
    return (
      <div style={{ padding: 60, textAlign: 'center' }}>
        <Spin />
      </div>
    );
  }

  return (
    <div style={{ padding: embedded ? 0 : '0 4px' }}>
      <div
        style={
          isMobile
            ? {
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                height: 'auto',
                minHeight: 'auto',
              }
            : {
                display: 'grid',
                gridTemplateColumns: isDesktop ? '220px minmax(0, 1fr) 260px' : '210px minmax(0, 1fr)',
                gap: 14,
                alignItems: 'stretch',
                height: embedded ? 'calc(100vh - 210px)' : 'calc(100vh - 148px)',
                minHeight: 520,
                overflow: 'hidden',
              }
        }
      >
        {/* 左栏：角色与岗位模板列表 */}
        <aside
          className="bp-card"
          style={
            isMobile
              ? { display: 'none' }
              : {
                  height: '100%',
                  minHeight: 0,
                  minWidth: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  padding: 12,
                  overflow: 'hidden',
                }
          }
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span className="bp-title" style={{ fontSize: 14 }}>
              角色列表
            </span>
            {canCreateRole && (
              <ActionGuard action="system.role" tip="演示环境已锁定角色权限体系，正式部署可自由新建角色">
                <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openCreateRole}>
                  新建角色
                </Button>
              </ActionGuard>
            )}
          </div>
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', paddingRight: 2 }}>
            {renderRoleListGroup('教职工角色（Staff）', groupedRoles.staff, '暂无教职工角色')}
            {renderRoleListGroup('学员角色（Student）', groupedRoles.student, '暂无学员角色')}
          </div>
        </aside>

        {/* 中栏：能力卡配置主工作区 */}
        <main
          className="bp-card"
          style={{
            height: isMobile ? 'auto' : '100%',
            minHeight: 0,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            padding: isMobile ? 12 : 16,
            overflow: isMobile ? 'visible' : 'hidden',
          }}
        >
          {isMobile && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
              <Select
                style={{ flex: 1, minWidth: 160 }}
                placeholder="选择角色"
                value={activeRoleId ?? undefined}
                onChange={(val) => setActiveRoleId(val)}
                options={[
                  {
                    label: '教职工角色（Staff）',
                    options: groupedRoles.staff.map((r) => ({ label: r.name, value: r.id })),
                  },
                  {
                    label: '学员角色（Student）',
                    options: groupedRoles.student.map((r) => ({ label: r.name, value: r.id })),
                  },
                ]}
              />
              {canCreateRole && (
                <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openCreateRole}>
                  新建
                </Button>
              )}
              <Button size="small" onClick={() => setPreviewDrawerOpen(true)}>
                预览与推导
              </Button>
            </div>
          )}
          {isTablet && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
              <Button size="small" onClick={() => setPreviewDrawerOpen(true)}>
                预览与推导
              </Button>
            </div>
          )}
          {!activeRole ? (
            <div style={{ margin: 'auto' }}>
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="先在左侧选择一个角色，或者新建角色" />
            </div>
          ) : (
            <>
              {/* 顶部角色头信息 */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                  paddingBottom: 12,
                  borderBottom: '1px solid var(--bp-line)',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="bp-title" style={{ fontSize: 16 }}>
                      {activeRole.name || activeRole.code || activeRole.id}
                    </span>
                    <Tag style={{ marginInlineEnd: 0 }}>{activeRole.code || '—'}</Tag>
                    <Tag color={capabilityState.category === 'student' ? 'cyan' : 'blue'} style={{ marginInlineEnd: 0 }}>
                      {capabilityState.category === 'student' ? '学员角色' : '教职工角色'}
                    </Tag>
                    {activeRole.code === 'admin' && (
                      <Tag color="orange" style={{ marginInlineEnd: 0 }}>
                        内置超管只读
                      </Tag>
                    )}
                    {!canUpdateRole && activeRole.code !== 'admin' && (
                      <Tag color="default" style={{ marginInlineEnd: 0 }}>
                        只读权限
                      </Tag>
                    )}
                  </div>
                  {activeRole.remark && (
                    <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginTop: 4 }}>{activeRole.remark}</div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Button
                    size="small"
                    icon={<SettingOutlined />}
                    onClick={() => {
                      setExpertExpanded(
                        groups
                          .filter((g) => (g.permissions ?? []).some((item) => draft.has(item.code)))
                          .map((g) => g.group),
                      );
                      setExpertOpen(true);
                    }}
                  >
                    专家模式（{draft.size}）
                  </Button>
                  {dirty && (
                    <Button size="small" onClick={resetDraft}>
                      放弃修改
                    </Button>
                  )}
                  {canUpdateRole && activeRole.code !== 'admin' && (
                    <ActionGuard action="system.role" tip="演示环境已锁定角色权限修改，正式部署可自由调整">
                      <Badge count={changeCount} size="small" offset={[-4, 4]}>
                        <Button type="primary" size="small" loading={saving} disabled={!dirty} onClick={() => void save()}>
                          保存更改
                        </Button>
                      </Badge>
                    </ActionGuard>
                  )}
                </div>
              </div>

              <div style={{ flex: 1, overflowY: 'auto', paddingTop: 14, paddingRight: 4 }}>
                {capabilityState.extraCodes.length > 0 && (
                  <Alert
                    type="info"
                    showIcon
                    style={{ marginBottom: 14 }}
                    message={`包含 ${capabilityState.extraCodes.length} 项专家模式或自定义原子权限，调整能力卡保存时将原样保留`}
                  />
                )}

                {/* 区块 A：数据可见范围 */}
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, color: 'var(--bp-text-soft)' }}>
                    数据可见范围（Data Scope）
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                    {DATA_SCOPE_OPTIONS.filter(
                      (opt) => opt.value !== 'all' || operatorHasAllScope || draftDataScope === 'all',
                    ).map((opt) => {
                      const active = draftDataScope === opt.value;
                      const optionLocked = editorLocked || (opt.value === 'all' && !operatorHasAllScope);
                      return (
                        <div
                          key={opt.value}
                          role="button"
                          tabIndex={optionLocked ? -1 : 0}
                          onClick={() => {
                            if (optionLocked) return;
                            setDraftState((prev) => ({
                              roleId: activeRoleId,
                              codes: prev.roleId === activeRoleId ? prev.codes : new Set(activeAuthorities),
                              dataScope: opt.value,
                            }));
                          }}
                          style={{
                            padding: '8px 10px',
                            borderRadius: 6,
                            cursor: optionLocked ? 'not-allowed' : 'pointer',
                            border: `1px solid ${active ? 'var(--bp-orange)' : 'var(--bp-line)'}`,
                            background: active ? 'var(--bp-orange-tint)' : 'var(--bp-panel)',
                            opacity: optionLocked && !active ? 0.6 : 1,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <span style={{ fontSize: 13, fontWeight: 600 }}>{opt.label}</span>
                            {active && (
                              <Tag color="orange" style={{ marginInlineEnd: 0, fontSize: 10 }}>
                                当前选择
                              </Tag>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--bp-hint)', marginTop: 4 }}>{opt.desc}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 区块 B：业务能力卡网格 / 学员开关 */}
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, color: 'var(--bp-text-soft)' }}>
                  {capabilityState.category === 'student' ? '学员学习能力开关（5 项）' : '教职工业务能力卡（9 项）'}
                </div>

                {capabilityState.category === 'staff' ? (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
                      gap: 12,
                    }}
                  >
                    {STAFF_CAPABILITY_CARDS.map((card) => {
                      const currentLevel = activeRole.code === 'admin'
                        ? card.tiers[card.tiers.length - 1].level
                        : capabilityState.staffLevels[card.id] ?? 0;
                      const currentTier = card.tiers.find((t) => t.level === currentLevel) ?? card.tiers[0];
                      const activeCodes = getStaffCardCodesAtLevel(card, currentLevel);
                      return (
                        <div
                          key={card.id}
                          style={{
                            border: '1px solid var(--bp-line)',
                            borderRadius: 8,
                            padding: 12,
                            background: 'var(--bp-panel)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                            <div>
                              <div className="bp-title" style={{ fontSize: 14 }}>
                                {card.title}
                              </div>
                              <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginTop: 2 }}>{card.summary}</div>
                            </div>
                            {activeCodes.length > 0 && (
                              <Tooltip
                                title={
                                  <div style={{ fontSize: 11 }}>
                                    {activeCodes.map((c) => (
                                      <div key={c}>
                                        {itemByCode.get(c)?.name ?? c} ({c})
                                      </div>
                                    ))}
                                  </div>
                                }
                              >
                                <Tag style={{ marginInlineEnd: 0, cursor: 'help' }}>{activeCodes.length} 码</Tag>
                              </Tooltip>
                            )}
                          </div>

                          <Segmented
                            block
                            size="small"
                            disabled={editorLocked}
                            value={currentLevel}
                            onChange={(val) => handleStaffLevelChange(card.id, Number(val))}
                            options={card.tiers.map((tier) => ({
                              label: tier.label,
                              value: tier.level,
                            }))}
                          />

                          <div style={{ fontSize: 11, color: 'var(--bp-hint)' }}>{currentTier.description}</div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {STUDENT_CAPABILITY_SWITCHES.map((sw) => {
                      const enabled = Boolean(capabilityState.studentSwitches[sw.id]);
                      return (
                        <div
                          key={sw.id}
                          style={{
                            border: '1px solid var(--bp-line)',
                            borderRadius: 8,
                            padding: '12px 14px',
                            background: 'var(--bp-panel)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 12,
                          }}
                        >
                          <div>
                            <div className="bp-title" style={{ fontSize: 14 }}>
                              {sw.title}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginTop: 2 }}>{sw.summary}</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                              {sw.codes.map((c) => (
                                <Tag key={c} style={{ marginInlineEnd: 0, fontSize: 11 }}>
                                  {itemByCode.get(c)?.name ?? c}
                                </Tag>
                              ))}
                            </div>
                          </div>
                          <Switch
                            disabled={editorLocked}
                            checked={enabled}
                            onChange={(checked) => handleStudentSwitchChange(sw.id, checked)}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </main>

        {/* 右栏：侧边栏实时预览与底层说明 */}
        <aside
          className="bp-card"
          style={{
            height: '100%',
            minHeight: 0,
            minWidth: 0,
            display: isDesktop ? 'flex' : 'none',
            flexDirection: 'column',
            padding: 12,
            overflow: 'hidden',
          }}
        >
          <Tabs
            className="perm-side-tabs"
            size="small"
            style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
            items={[
              {
                key: 'preview',
                label: (
                  <span>
                    <EyeOutlined /> 菜单预览
                  </span>
                ),
                children: !activeRole ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="未选择角色" />
                ) : (
                  <div style={{ maxHeight: 'calc(100vh - 260px)', overflowY: 'auto', paddingRight: 4 }}>
                    <div style={{ fontSize: 11, color: 'var(--bp-hint)', marginBottom: 8 }}>
                      该角色登录后可见的侧边栏菜单：
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {previewMenus.map((item) => (
                        <div
                          key={item.key}
                          style={{
                            padding: '6px 10px',
                            borderRadius: 6,
                            border: '1px solid var(--bp-line)',
                            background: 'var(--bp-panel)',
                          }}
                        >
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{item.label}</div>
                          {item.children && item.children.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                              {item.children.map((child) => (
                                <Tag key={child.key} color="blue" style={{ marginInlineEnd: 0, fontSize: 11 }}>
                                  {child.label}
                                </Tag>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ),
              },
              {
                key: 'meta',
                label: (
                  <span>
                    <TeamOutlined /> 底层推导
                  </span>
                ),
                children: !activeRole ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="未选择角色" />
                ) : (
                  <div style={{ maxHeight: 'calc(100vh - 260px)', overflowY: 'auto', fontSize: 12 }}>
                    <div style={{ fontWeight: 600, marginBottom: 6 }}>自动推导基础码（{implicitCodesInDraft.length}）</div>
                    <div style={{ fontSize: 11, color: 'var(--bp-hint)', marginBottom: 8 }}>
                      根据能力卡档位自动维护，无需手动勾选：
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 14 }}>
                      {implicitCodesInDraft.length === 0 ? (
                        <span style={{ color: 'var(--bp-hint)', fontSize: 11 }}>无</span>
                      ) : (
                        implicitCodesInDraft.map((c) => (
                          <Tag key={c} style={{ marginInlineEnd: 0, fontSize: 11 }}>
                            {c}
                          </Tag>
                        ))
                      )}
                    </div>
                    <div style={{ fontWeight: 600, marginBottom: 6 }}>
                      专家/自定义保留码（{capabilityState.extraCodes.length}）
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {capabilityState.extraCodes.length === 0 ? (
                        <span style={{ color: 'var(--bp-hint)', fontSize: 11 }}>无</span>
                      ) : (
                        capabilityState.extraCodes.map((c) => (
                          <Tag key={c} color="purple" style={{ marginInlineEnd: 0, fontSize: 11 }}>
                            {itemByCode.get(c)?.name ?? c}
                          </Tag>
                        ))
                      )}
                    </div>
                  </div>
                ),
              },
              {
                key: 'diagnostic',
                label: (
                  <span>
                    <SearchOutlined /> 生效诊断
                  </span>
                ),
                children: (
                  <div style={{ maxHeight: 'calc(100vh - 260px)', overflowY: 'auto', fontSize: 12 }}>
                    <Input.Search
                      placeholder="输入用户名或用户 ID"
                      value={diagInput}
                      onChange={(e) => setDiagInput(e.target.value)}
                      loading={diagLoading}
                      enterButton="诊断"
                      size="small"
                      style={{ marginBottom: 10 }}
                      onSearch={async (val) => {
                        const key = val.trim();
                        if (!key) return;
                        setDiagLoading(true);
                        setDiagError(null);
                        try {
                          const res = await get<EffectivePermissionView>(
                            `/api/system/user/${encodeURIComponent(key)}/effective-permissions`,
                          );
                          setDiagResult(res);
                        } catch (e) {
                          setDiagResult(null);
                          setDiagError((e as Error).message || '查询失败');
                        } finally {
                          setDiagLoading(false);
                        }
                      }}
                    />
                    {diagError && <Alert type="error" showIcon message={diagError} style={{ marginBottom: 8 }} />}
                    {!diagResult ? (
                      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="输入任意用户名或 ID 查看最终生效权限与来源" />
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{ padding: '6px 8px', borderRadius: 6, background: 'var(--bp-panel)', border: '1px solid var(--bp-line)' }}>
                          <div style={{ fontWeight: 600 }}>
                            {diagResult.name || diagResult.username} ({diagResult.username})
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--bp-hint)', marginTop: 2 }}>
                            生效数据范围：<Tag color="orange" style={{ marginInlineEnd: 0, fontSize: 10 }}>{diagResult.effectiveDataScope}</Tag>
                          </div>
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, marginBottom: 4 }}>直授角色（{diagResult.directRoles.length}）</div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {diagResult.directRoles.length === 0 ? (
                              <span style={{ color: 'var(--bp-hint)', fontSize: 11 }}>无</span>
                            ) : (
                              diagResult.directRoles.map((r) => (
                                <Tag key={r.id} color="blue" style={{ marginInlineEnd: 0, fontSize: 11 }}>
                                  {r.name} ({r.dataScope || 'assigned'})
                                </Tag>
                              ))
                            )}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, marginBottom: 4 }}>部门继承角色（{diagResult.inheritedRoles.length}）</div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {diagResult.inheritedRoles.length === 0 ? (
                              <span style={{ color: 'var(--bp-hint)', fontSize: 11 }}>无</span>
                            ) : (
                              diagResult.inheritedRoles.map((r, idx) => (
                                <Tag key={`${r.id}-${idx}`} color="cyan" style={{ marginInlineEnd: 0, fontSize: 11 }}>
                                  {r.name} ← {r.deptName}
                                </Tag>
                              ))
                            )}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, marginBottom: 4 }}>
                            最终生效权限（{diagResult.effectiveAuthorities.length}）
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {diagResult.effectiveAuthorities.map((code) => (
                              <div
                                key={code}
                                style={{
                                  padding: '4px 6px',
                                  borderRadius: 4,
                                  border: '1px solid var(--bp-line)',
                                  background: 'var(--bp-panel)',
                                }}
                              >
                                <div style={{ fontWeight: 500, fontSize: 11 }}>
                                  {itemByCode.get(code)?.name ? `${itemByCode.get(code)?.name} (${code})` : code}
                                </div>
                                <div style={{ fontSize: 10, color: 'var(--bp-hint)' }}>
                                  来源：{(diagResult.authoritySources?.[code] ?? []).join('、') || '未知'}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </aside>
      </div>

      <Drawer
        title="菜单预览与底层推导"
        width={isMobile ? '100vw' : 320}
        open={previewDrawerOpen}
        onClose={() => setPreviewDrawerOpen(false)}
      >
        <div style={{ fontSize: 12, color: 'var(--bp-muted)', marginBottom: 8 }}>
          当前角色「{activeRole?.name || activeRole?.code || '未选择'}」可见菜单项：
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {previewMenus.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无可见菜单" />
          ) : (
            previewMenus.map((m) => (
              <Tag key={m.key || m.label} style={{ margin: 0, padding: '4px 8px' }}>
                {m.label}
              </Tag>
            ))
          )}
        </div>
      </Drawer>

      {/* 专家模式：底层原子权限树抽屉 */}
      <Drawer
        title={`专家模式 · 底层原子权限（${activeRole?.name || activeRole?.code || ''}）`}
        open={expertOpen}
        onClose={() => setExpertOpen(false)}
        width={Math.min(560, typeof window !== 'undefined' ? window.innerWidth - 32 : 560)}
      >
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message="字典维护码等底层原子权限在此调整；常规能力请优先使用中栏能力卡。"
        />
        <Input
          allowClear
          size="small"
          prefix={<SearchOutlined />}
          placeholder="搜索权限名称或权限码（如 system:dict）"
          value={expertKeyword}
          onChange={(e) => setExpertKeyword(e.target.value)}
          style={{ marginBottom: 10 }}
        />
        <Tree
          checkable
          selectable={false}
          disabled={editorLocked}
          treeData={expertTreeData}
          expandedKeys={expertExpanded}
          onExpand={(keys) => setExpertExpanded(keys.map(String))}
          checkedKeys={
            activeRole?.code === 'admin'
              ? allItems.map((i) => i.code)
              : allItems.filter((i) => draft.has(i.code)).map((i) => i.code)
          }
          onCheck={handleExpertTreeCheck}
        />
      </Drawer>

      {/* 新建 / 编辑角色弹窗 */}
      <Modal
        title={editingRole ? `编辑角色：${editingRole.name || editingRole.code || editingRole.id}` : '新建角色'}
        open={roleModalOpen}
        onCancel={() => setRoleModalOpen(false)}
        onOk={() => void submitRole()}
        confirmLoading={savingRole}
        okText={editingRole ? '保存' : '创建'}
        cancelText="取消"
        width="min(520px, 96vw)"
      >
        <Form form={roleForm} layout="vertical" size="small" requiredMark={false}>
          {!editingRole && (
            <>
              <Form.Item name="templateId" label="从岗位模板快速创建（推荐）">
                <Select
                  allowClear
                  placeholder="选择标准岗位模板（可选）"
                  onChange={handleTemplateSelect}
                  options={STANDARD_ROLE_TEMPLATES.map((t) => ({
                    value: t.id,
                    label: `${t.name} — ${t.description}`,
                  }))}
                />
              </Form.Item>
              <Form.Item name="category" label="角色类别" rules={[{ required: true }]}>
                <Radio.Group>
                  <Radio.Button value="staff">教职工角色</Radio.Button>
                  <Radio.Button value="student">学员角色</Radio.Button>
                </Radio.Group>
              </Form.Item>
            </>
          )}
          <Form.Item
            name="name"
            label="角色名称"
            rules={[{ required: true, message: '请输入角色名称，例如：教研组长' }]}
          >
            <Input placeholder="例如：教研组长 / 校区负责人" />
          </Form.Item>
          <Form.Item
            name="code"
            label="角色编码"
            rules={[
              { required: true, message: '请输入编码' },
              { pattern: /^[a-z][a-z0-9_-]{1,31}$/, message: '小写字母开头，可含数字、下划线、短横线' },
            ]}
            extra="admin / teacher / student 是内置编码，不要复用"
          >
            <Input placeholder="例如：research_lead" disabled={Boolean(editingRole && isBuiltin(editingRole))} />
          </Form.Item>
          {!editingRole && (
            <Form.Item
              name="presetRoleId"
              label="或直接复制已有角色权限"
              extra="若选择了已有角色，将忽略上方岗位模板，完整复制其当前权限"
            >
              <Select
                allowClear
                placeholder="不复制"
                options={roles.map((role) => ({
                  value: role.id,
                  label: `${role.name || role.code || role.id}（${role.code || role.id}）`,
                }))}
              />
            </Form.Item>
          )}
          <Form.Item name="remark" label="说明">
            <Input.TextArea rows={2} placeholder="这个角色是干什么的（可选）" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
