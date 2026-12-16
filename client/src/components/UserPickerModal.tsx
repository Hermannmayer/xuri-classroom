import { useMemo, useState } from 'react';
import { Button, Checkbox, Empty, Input, Modal, Spin, Tag } from 'antd';
import { CloseOutlined, SearchOutlined } from '@ant-design/icons';

export interface PickerUser {
  userId: string;
  name?: string;
  username?: string;
  phone?: string;
  deptName?: string;
}

export interface UserPickerModalProps {
  open: boolean;
  title?: string;
  users: PickerUser[];
  loading?: boolean;
  existingIds?: Set<string> | string[];
  confirmLoading?: boolean;
  okText?: string;
  onCancel: () => void;
  onConfirm: (selectedIds: string[]) => void | Promise<void>;
}

const ALL_GROUP = '__ALL__';

export default function UserPickerModal({
  open,
  title = '选择系统用户',
  users,
  loading = false,
  existingIds,
  confirmLoading = false,
  okText = '确认添加',
  onCancel,
  onConfirm,
}: UserPickerModalProps) {
  const [activeGroup, setActiveGroup] = useState<string>(ALL_GROUP);
  const [keyword, setKeyword] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const existingSet = useMemo(() => {
    if (!existingIds) return new Set<string>();
    return existingIds instanceof Set ? existingIds : new Set(existingIds);
  }, [existingIds]);

  const userMap = useMemo(() => {
    const map = new Map<string, PickerUser>();
    users.forEach((u) => {
      if (u.userId) map.set(u.userId, u);
    });
    return map;
  }, [users]);

  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    users.forEach((u) => {
      const g = (u.deptName || '').trim() || '未分班 / 未分组';
      counts.set(g, (counts.get(g) ?? 0) + 1);
    });
    return Array.from(counts.entries()).sort(([a], [b]) => {
      if (a === '未分班 / 未分组') return 1;
      if (b === '未分班 / 未分组') return -1;
      return a.localeCompare(b, 'zh-Hans-CN');
    });
  }, [users]);

  const filteredUsers = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return users.filter((u) => {
      const g = (u.deptName || '').trim() || '未分班 / 未分组';
      if (activeGroup !== ALL_GROUP && g !== activeGroup) return false;
      if (!kw) return true;
      const hay = `${u.name || ''} ${u.username || ''} ${u.phone || ''} ${g}`.toLowerCase();
      return hay.includes(kw);
    });
  }, [users, activeGroup, keyword]);

  const selectableInView = useMemo(
    () => filteredUsers.filter((u) => !existingSet.has(u.userId)),
    [filteredUsers, existingSet],
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const allInViewSelected =
    selectableInView.length > 0 && selectableInView.every((u) => selectedSet.has(u.userId));
  const someInViewSelected =
    selectableInView.some((u) => selectedSet.has(u.userId)) && !allInViewSelected;

  const toggleOne = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      if (checked) return prev.includes(id) ? prev : [...prev, id];
      return prev.filter((item) => item !== id);
    });
  };

  const toggleAllInView = (checked: boolean) => {
    const viewIds = selectableInView.map((u) => u.userId);
    if (checked) {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...viewIds])));
    } else {
      const removeSet = new Set(viewIds);
      setSelectedIds((prev) => prev.filter((id) => !removeSet.has(id)));
    }
  };

  const handleClose = () => {
    setSelectedIds([]);
    setKeyword('');
    setActiveGroup(ALL_GROUP);
    onCancel();
  };

  const handleOk = async () => {
    if (!selectedIds.length) return;
    await onConfirm(selectedIds);
    setSelectedIds([]);
    setKeyword('');
    setActiveGroup(ALL_GROUP);
  };

  return (
    <Modal
      title={title}
      open={open}
      onCancel={handleClose}
      onOk={() => void handleOk()}
      okText={`${okText}${selectedIds.length ? `（${selectedIds.length}）` : ''}`}
      okButtonProps={{ disabled: selectedIds.length === 0 }}
      confirmLoading={confirmLoading}
      cancelText="取消"
      width="min(860px, 96vw)"
      destroyOnHidden
    >
      {loading ? (
        <div style={{ padding: 48, textAlign: 'center' }}>
          <Spin />
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(160px, 200px) minmax(240px, 1.4fr) minmax(180px, 1fr)',
            gap: 12,
            height: 420,
          }}
        >
          {/* 左栏：班级 / 部门筛选 */}
          <div
            style={{
              border: '1px solid var(--bp-line-soft)',
              borderRadius: 6,
              overflowY: 'auto',
              padding: 6,
            }}
          >
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', padding: '4px 8px 6px' }}>
              按班级 / 部门筛选
            </div>
            <div
              onClick={() => setActiveGroup(ALL_GROUP)}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '6px 8px',
                borderRadius: 4,
                cursor: 'pointer',
                fontSize: 13,
                background: activeGroup === ALL_GROUP ? 'var(--bp-blue-weak)' : 'transparent',
                color: activeGroup === ALL_GROUP ? 'var(--bp-blue)' : undefined,
                fontWeight: activeGroup === ALL_GROUP ? 500 : 400,
              }}
            >
              <span>全部人员</span>
              <span style={{ fontSize: 11, opacity: 0.75 }}>{users.length}</span>
            </div>
            {groups.map(([groupName, count]) => {
              const active = activeGroup === groupName;
              return (
                <div
                  key={groupName}
                  onClick={() => setActiveGroup(groupName)}
                  title={groupName}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '6px 8px',
                    borderRadius: 4,
                    cursor: 'pointer',
                    fontSize: 13,
                    marginTop: 2,
                    background: active ? 'var(--bp-blue-weak)' : 'transparent',
                    color: active ? 'var(--bp-blue)' : undefined,
                    fontWeight: active ? 500 : 400,
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {groupName}
                  </span>
                  <span style={{ fontSize: 11, opacity: 0.75, flexShrink: 0 }}>{count}</span>
                </div>
              );
            })}
          </div>

          {/* 中栏：搜索与多选列表 */}
          <div
            style={{
              border: '1px solid var(--bp-line-soft)',
              borderRadius: 6,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div style={{ padding: 8, borderBottom: '1px solid var(--bp-line-soft)' }}>
              <Input
                size="small"
                allowClear
                prefix={<SearchOutlined style={{ color: 'var(--bp-text-soft)' }} />}
                placeholder="搜姓名 / 账号 / 手机号"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: 8,
                  fontSize: 12,
                }}
              >
                <Checkbox
                  checked={allInViewSelected}
                  indeterminate={someInViewSelected}
                  disabled={selectableInView.length === 0}
                  onChange={(e) => toggleAllInView(e.target.checked)}
                >
                  全选当前列表（{selectableInView.length}）
                </Checkbox>
                <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>共 {filteredUsers.length} 人</span>
              </div>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: 6 }}>
              {filteredUsers.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配的人员" style={{ marginTop: 60 }} />
              ) : (
                filteredUsers.map((u) => {
                  const already = existingSet.has(u.userId);
                  const checked = already || selectedSet.has(u.userId);
                  const mainName = u.name || u.username || u.userId;
                  const meta = [u.username && u.username !== mainName ? u.username : '', u.phone || '']
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <div
                      key={u.userId}
                      onClick={() => {
                        if (!already) toggleOne(u.userId, !selectedSet.has(u.userId));
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 8px',
                        borderRadius: 4,
                        cursor: already ? 'not-allowed' : 'pointer',
                        opacity: already ? 0.6 : 1,
                      }}
                    >
                      <Checkbox
                        checked={checked}
                        disabled={already}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => toggleOne(u.userId, e.target.checked)}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {mainName}
                          {meta ? (
                            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginLeft: 6 }}>{meta}</span>
                          ) : null}
                        </div>
                        {u.deptName && (
                          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>{u.deptName}</div>
                        )}
                      </div>
                      {already && (
                        <Tag style={{ margin: 0, fontSize: 10 }}>已在名单</Tag>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* 右栏：已选清单 */}
          <div
            style={{
              border: '1px solid var(--bp-line-soft)',
              borderRadius: 6,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '8px 10px',
                borderBottom: '1px solid var(--bp-line-soft)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 12,
              }}
            >
              <span>已选 {selectedIds.length} 人</span>
              {selectedIds.length > 0 && (
                <Button type="link" size="small" style={{ padding: 0 }} onClick={() => setSelectedIds([])}>
                  清空
                </Button>
              )}
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: 6 }}>
              {selectedIds.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', textAlign: 'center', marginTop: 60 }}>
                  在左侧勾选要添加的人员
                </div>
              ) : (
                selectedIds.map((id) => {
                  const u = userMap.get(id);
                  const mainName = u?.name || u?.username || id;
                  return (
                    <div
                      key={id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        padding: '5px 8px',
                        borderRadius: 4,
                        fontSize: 12,
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {mainName}
                        {u?.deptName ? (
                          <span style={{ color: 'var(--bp-text-soft)', marginLeft: 4 }}>({u.deptName})</span>
                        ) : null}
                      </span>
                      <CloseOutlined
                        style={{ fontSize: 11, color: 'var(--bp-text-soft)', cursor: 'pointer', flexShrink: 0 }}
                        onClick={() => toggleOne(id, false)}
                      />
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
