import { useEffect, useMemo, useState } from 'react';
import { Alert, App, Modal, Radio, Space, Spin, TreeSelect } from 'antd';
import { get, post } from '../../api';


interface DeleteCheck {
  id: string;
  name?: string;
  childCount?: number;
  childNames?: string[];
  primaryMemberCount?: number;
  extraMemberCount?: number;
  memberNames?: string[];

  lastDept?: boolean;
}


interface DeptNode {
  id: string;
  name?: string;
  parentId?: string;
  children?: DeptNode[];
}

interface TreeOption {
  value: string;
  title: string;
  children?: TreeOption[];
}

type MemberAction = 'UNASSIGN' | 'MOVE';

function buildTree(list: DeptNode[]): DeptNode[] {

  if (list.some((node) => (node.children?.length ?? 0) > 0)) return list;
  const map = new Map<string, DeptNode & { children: DeptNode[] }>();
  list.forEach((node) => map.set(node.id, { ...node, children: [] }));
  const roots: DeptNode[] = [];
  map.forEach((node) => {
    const parent = node.parentId ? map.get(node.parentId) : undefined;
    if (parent && parent.id !== node.id) parent.children.push(node);
    else roots.push(node);
  });
  return roots;
}

function findNode(nodes: DeptNode[], id: string): DeptNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const hit = findNode(node.children ?? [], id);
    if (hit) return hit;
  }
  return undefined;
}

function collectSubtreeIds(node: DeptNode): string[] {
  return [node.id, ...(node.children ?? []).flatMap(collectSubtreeIds)];
}


function toTreeOptions(nodes: DeptNode[], exclude: Set<string>): TreeOption[] {
  return nodes
    .filter((node) => !exclude.has(node.id))
    .map((node) => ({
      value: node.id,
      title: node.name || '(未命名用户组)',
      children:
        node.children && node.children.length > 0 ? toTreeOptions(node.children, exclude) : undefined,
    }));
}

/** 删除用户组 / 班级的统一弹窗 */
export default function DeleteDeptDialog({
  open,
  deptId,
  deptName,

  deptType,
  onClose,
  onDeleted,
}: {
  open: boolean;
  deptId: string;
  deptName?: string;
  deptType?: 'org' | 'class';
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { message } = App.useApp();
  const [check, setCheck] = useState<DeleteCheck>();
  const [checkLoading, setCheckLoading] = useState(false);
  const [checkError, setCheckError] = useState<string>();
  const [deptTree, setDeptTree] = useState<DeptNode[]>([]);
  const [deptError, setDeptError] = useState<string>();
  const [action, setAction] = useState<MemberAction>('UNASSIGN');
  const [moveToDeptId, setMoveToDeptId] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !deptId) return;

    let alive = true;
    setCheck(undefined);
    setCheckError(undefined);
    setCheckLoading(true);
    setDeptTree([]);
    setDeptError(undefined);
    setAction('UNASSIGN');
    setMoveToDeptId(undefined);
    setSubmitting(false);

    get<DeleteCheck>('/api/system/dept/delete-check', { id: deptId })
      .then((res) => {
        if (alive) setCheck(res);
      })
      .catch((e: Error) => {
        if (!alive) return;
        const text = e.message || '读取删除预检信息失败';
        setCheckError(text);
        message.error(text);
      })
      .finally(() => {
        if (alive) setCheckLoading(false);
      });

    get<DeptNode[]>('/api/system/dept/list', deptType ? { deptType } : undefined)
      .then((list) => {
        if (alive) setDeptTree(buildTree(Array.isArray(list) ? list : []));
      })
      .catch((e: Error) => {
        if (!alive) return;
        const text = e.message || '读取用户组失败';
        setDeptError(text);
        message.error(text);
      });

    return () => {
      alive = false;
    };
  }, [open, deptId, deptType, message]);

  const childCount = check?.childCount ?? 0;
  const memberCount = (check?.primaryMemberCount ?? 0) + (check?.extraMemberCount ?? 0);
  const childNames = check?.childNames ?? [];
  const memberNames = check?.memberNames ?? [];
  const blockedByChildren = childCount > 0;
  const ready = Boolean(check) && !checkLoading && !checkError && !blockedByChildren;

  const moveTree = useMemo(() => {
    if (deptTree.length === 0) return [];
    const self = findNode(deptTree, deptId);
    const exclude = new Set(self ? collectSubtreeIds(self) : [deptId]);
    return toTreeOptions(deptTree, exclude);
  }, [deptTree, deptId]);

  const submit = async () => {
    if (!check || !ready || submitting) return;
    if (memberCount > 0 && action === 'MOVE' && !moveToDeptId) {
      message.warning('请选择要迁移到的目标组');
      return;
    }
    setSubmitting(true);
    try {
      await post('/api/system/dept/delete', {
        id: deptId,

        memberAction: memberCount > 0 ? action : 'UNASSIGN',
        moveToDeptId: memberCount > 0 && action === 'MOVE' ? moveToDeptId : undefined,
      });
      message.success('已删除' + (deptType === 'class' ? '班级' : '用户组') + '「' + (check.name || deptName || '') + '」');
      onDeleted();
      onClose();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const isClass = deptType === 'class';
  const noun = isClass ? '班级' : '用户组';
  const childNoun = isClass ? '子班级' : '子分组';
  const memberNoun = isClass ? '学员' : '成员';

  return (
    <Modal
      title={'删除' + noun + '：' + (deptName || check?.name || '')}
      open={open}
      onCancel={onClose}
      onOk={() => void submit()}
      okText="删除"
      okButtonProps={{ danger: true, disabled: !ready }}
      confirmLoading={submitting}
      cancelText="取消"
      width="min(560px, 94vw)"
      destroyOnHidden
    >
      {checkLoading ? (
        <div style={{ padding: '30px 0', textAlign: 'center' }}>
          <Spin />
          <div style={{ marginTop: 8, fontSize: 12, color: 'var(--bp-text-soft)' }}>
            正在检查{childNoun}与{memberNoun}…
          </div>
        </div>
      ) : checkError ? (
        <Alert type="error" showIcon title="无法删除：预检失败" description={checkError} />
      ) : check ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {blockedByChildren && (
            <Alert
              type="error"
              showIcon
              title={'「' + (check.name || deptName || '该' + noun) + '」下面还有 ' + childCount + ' 个' + childNoun}
              description={
                childNames.slice(0, 8).join('、') +
                (childNames.length > 8 ? ' 等' : '') +
                '；请先把' + childNoun + '迁移或删除，再删本' + noun + '。'
              }
            />
          )}

          <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', lineHeight: 1.9 }}>
            <div>{childNoun}：{childCount} 个</div>
            <div>
              {memberNoun}：{isClass ? '主班' : '主组'} {check.primaryMemberCount ?? 0} 人 · {isClass ? '兼报' : '附加组'} {check.extraMemberCount ?? 0} 人
            </div>
            {memberCount > 0 ? (
              <div>
                {memberNoun}名单：{memberNames.slice(0, 8).join('、')}
                {memberNames.length > 8 ? ' 等 ' + memberNames.length + ' 人' : ''}
              </div>
            ) : (
              <div>这个{noun}里没有{memberNoun}，删除不会影响任何账号。</div>
            )}
          </div>

          {check.lastDept && (
            <Alert
              type="warning"
              showIcon
              title={'这是最后一个' + noun + '，删除后大家会变成未分' + (isClass ? '班' : '组')}
              description={'仍可继续删除；建议先新建一个' + noun + '，再把' + memberNoun + '迁移过去。'}
            />
          )}

          {memberCount > 0 && (
            <div>
              <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 6 }}>
                这些{memberNoun}怎么处理？
              </div>
              <Radio.Group
                value={action}
                onChange={(event) => {
                  const next = event.target.value as MemberAction;
                  setAction(next);
                  if (next !== 'MOVE') setMoveToDeptId(undefined);
                }}
              >
                <Space orientation="vertical">
                  <Radio value="UNASSIGN">移出{noun}（变成未分{isClass ? '班' : '组'}，账号仍可登录）</Radio>
                  <Radio value="MOVE" disabled={Boolean(deptError)}>
                    迁移到其他{noun}（{isClass ? '主班' : '主组'}改成目标{noun}）
                  </Radio>
                </Space>
              </Radio.Group>

              {action === 'MOVE' && (
                <div style={{ marginTop: 8 }}>
                  {deptError ? (
                    <Alert
                      type="warning"
                      showIcon
                      title={'读取' + noun + '失败，暂时不能迁移'}
                      description={deptError}
                    />
                  ) : (
                    <TreeSelect
                      style={{ width: '100%' }}
                      value={moveToDeptId}
                      onChange={(value) =>
                        setMoveToDeptId(typeof value === 'string' ? value : undefined)
                      }
                      treeData={moveTree}
                      treeDefaultExpandAll
                      showSearch
                      treeNodeFilterProp="title"
                      allowClear
                      placeholder="选择要迁移到的目标组（不能是本组或子组）"
                      notFoundContent="没有可迁移的目标组"
                    />
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  );
}
