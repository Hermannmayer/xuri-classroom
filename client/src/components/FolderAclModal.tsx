// 文件夹级单独授权管理弹窗（支持授权给个人/学员、部门/班级、角色）。
import { useCallback, useEffect, useState } from 'react';
import { Button, Input, Modal, Popconfirm, Select, Space, Switch, Table, Tag } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { appMessage as message } from '../utils/antdFeedback';
import { get, http, post } from '../api/request';

interface FolderAclItem {
  id: string;
  folderId: string;
  subjectType: 'user' | 'dept' | 'role' | string;
  subjectId: string;
  permission: 'read' | 'upload' | 'manage' | string;
  inheritChildren?: number | boolean;
}

const SUBJECT_LABEL: Record<string, string> = {
  user: '个人/学员',
  dept: '部门/班级',
  role: '角色',
};

const PERM_LABEL: Record<string, string> = {
  read: '查看下载',
  upload: '可上传',
  manage: '可管理',
};

export default function FolderAclModal({
  open,
  folderId,
  folderName,
  onCancel,
}: {
  open: boolean;
  folderId?: string;
  folderName?: string;
  onCancel: () => void;
}) {
  const [rows, setRows] = useState<FolderAclItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [subjectType, setSubjectType] = useState<'user' | 'dept' | 'role'>('user');
  const [subjectId, setSubjectId] = useState('');
  const [permission, setPermission] = useState<'read' | 'upload' | 'manage'>('read');
  const [inheritChildren, setInheritChildren] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!folderId) return;
    setLoading(true);
    try {
      const list = await get<FolderAclItem[]>(`/api/file/folder/${folderId}/acl`);
      setRows(Array.isArray(list) ? list : []);
    } catch (e) {
      message.error(e instanceof Error ? e.message : '加载授权列表失败');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [folderId]);

  useEffect(() => {
    if (open && folderId) {
      void load();
    }
  }, [open, folderId, load]);

  const handleAdd = async () => {
    if (!folderId || !subjectId.trim()) {
      message.warning('请输入目标 ID');
      return;
    }
    setSaving(true);
    try {
      await post(`/api/file/folder/${folderId}/acl`, {
        subjectType,
        subjectId: subjectId.trim(),
        permission,
        inheritChildren,
      });
      setSubjectId('');
      message.success('已添加授权');
      void load();
    } catch (e) {
      message.error(e instanceof Error ? e.message : '添加授权失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (aclId: string) => {
    if (!folderId) return;
    try {
      await http<null>('DELETE', `/api/file/folder/${folderId}/acl/${aclId}`);
      message.success('已移除授权');
      void load();
    } catch (e) {
      message.error(e instanceof Error ? e.message : '移除授权失败');
    }
  };

  return (
    <Modal
      centered
      open={open}
      title={folderName ? `文件夹授权 · ${folderName}` : '文件夹授权'}
      footer={null}
      width="min(680px, 94vw)"
      onCancel={onCancel}
      destroyOnHidden
    >
      <Space direction="vertical" style={{ width: '100%' }} size={12}>
        <Space wrap size={8}>
          <Select
            style={{ width: 120 }}
            value={subjectType}
            onChange={(v) => setSubjectType(v)}
            options={[
              { label: '个人/学员', value: 'user' },
              { label: '部门/班级', value: 'dept' },
              { label: '角色', value: 'role' },
            ]}
          />
          <Input
            style={{ width: 180 }}
            placeholder="输入用户 / 部门 / 角色 ID"
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
          />
          <Select
            style={{ width: 110 }}
            value={permission}
            onChange={(v) => setPermission(v)}
            options={[
              { label: '查看下载', value: 'read' },
              { label: '可上传', value: 'upload' },
              { label: '可管理', value: 'manage' },
            ]}
          />
          <Space size={4}>
            <span style={{ fontSize: 12 }}>继承子目录</span>
            <Switch size="small" checked={inheritChildren} onChange={setInheritChildren} />
          </Space>
          <Button type="primary" icon={<PlusOutlined />} loading={saving} onClick={() => void handleAdd()}>
            授权
          </Button>
        </Space>

        <Table<FolderAclItem>
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={rows}
          pagination={false}
          columns={[
            {
              title: '类型',
              dataIndex: 'subjectType',
              width: 100,
              render: (v: string) => <Tag>{SUBJECT_LABEL[v] || v}</Tag>,
            },
            { title: '目标 ID', dataIndex: 'subjectId' },
            {
              title: '权限',
              dataIndex: 'permission',
              width: 100,
              render: (v: string) => <Tag color="blue">{PERM_LABEL[v] || v}</Tag>,
            },
            {
              title: '继承',
              dataIndex: 'inheritChildren',
              width: 72,
              render: (v: number | boolean | undefined) => (v === 0 || v === false ? '仅本层' : '含子目录'),
            },
            {
              title: '操作',
              width: 72,
              render: (_, r) => (
                <Popconfirm title="确认移除该授权？" onConfirm={() => void handleDelete(r.id)}>
                  <Button size="small" type="text" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              ),
            },
          ]}
        />
      </Space>
    </Modal>
  );
}
