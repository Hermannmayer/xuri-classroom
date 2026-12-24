import { appMessage as message } from '../../../utils/antdFeedback';
/**
 * 系统设置「基础与页脚」页签：站点基础信息、Logo/Favicon 与底栏配置。
 */
import { useEffect, useState } from 'react';
import { Button, Checkbox, Form, Input, Spin, Switch, Upload } from 'antd';
import { DeleteOutlined, FolderOpenOutlined, PlusOutlined, UploadOutlined } from '@ant-design/icons';
import FilePickerModal from '../../../components/FilePickerModal';
import { getSystem, post } from '../../../api';
import { notifyApiError } from '../../../api/request';
import { can, loadAuthorities } from '../../../auth/permissions';
import { PERMISSION_CODES } from '../../../auth/permission-codes';
import { SaveBar, type SettingTabProps } from './settingShared';
import ExtensionSlot from '../../../extensions/ExtensionSlot';
import ActionGuard from '../../../extensions/ActionGuard';
import { ExtensionRegistry } from '../../../extensions/registry';

export default function SettingBasicTab({ canUpdate, onDirtyChange }: SettingTabProps) {
  const hasWhiteLabel = ExtensionRegistry.getSettingTabs().some((t) => t.key === 'white-label');
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [logoPickerOpen, setLogoPickerOpen] = useState(false);
  const [authorities, setAuthorities] = useState<string[]>([]);

  const logo = Form.useWatch<string | undefined>('avatar', form);
  const canUploadLogo = can(authorities, PERMISSION_CODES.fileUpload) || can(authorities, PERMISSION_CODES.fileImport);

  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
  }, []);

  useEffect(() => {
    let alive = true;
    getSystem()
      .then((sys) => {
        if (!alive) return;
        form.setFieldsValue({
          name: sys?.name,
          description: sys?.description,
          avatar: sys?.avatar,
          copyright: sys?.setting?.copyright,
          recordNum: sys?.setting?.recordNum,
          footerEnabled: sys?.setting?.footerEnabled !== false,
          footerScopes: Array.isArray(sys?.setting?.footerScopes)
            ? sys.setting.footerScopes
            : ['app', 'admin', 'answer', 'result'],
          footerTagline: sys?.setting?.footerTagline,
          policeRecordNum: sys?.setting?.policeRecordNum,
          footerNote: sys?.setting?.footerNote,
          footerLinks: sys?.setting?.footerLinks ?? [],
          favicon: sys?.setting?.favicon,
        });
        onDirtyChange(false);
      })
      .catch((e: Error) => {
        if (alive) message.error(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [form, onDirtyChange]);

  const uploadLogo = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('publicRead', 'true');
    setUploading(true);
    try {
      const uploaded = await post<{ id?: string }>('/api/file/create', fd);
      if (!uploaded?.id) throw new Error('上传失败：未返回文件 id');
      form.setFieldValue('avatar', '/api/public/preview/' + uploaded.id);
      onDirtyChange(true);
      message.success('Logo 已上传，记得点保存');
    } catch (e) {
      notifyApiError(e);
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    let v: Record<string, unknown>;
    try {
      v = await form.validateFields();
    } catch {
      return;
    }
    setSaving(true);
    try {
      await post('/api/system/update', {
        name: v.name,
        description: v.description,
        avatar: v.avatar,
        setting: {
          copyright: v.copyright,
          recordNum: v.recordNum,
          footerEnabled: v.footerEnabled !== false,
          footerScopes: Array.isArray(v.footerScopes) ? v.footerScopes : ['app', 'admin', 'answer', 'result'],
          footerTagline: v.footerTagline,
          policeRecordNum: v.policeRecordNum,
          footerNote: v.footerNote,
          footerLinks: v.footerLinks ?? [],
          favicon: v.favicon,
        },
      });
      onDirtyChange(false);
      message.success('基本设置已保存');
      window.dispatchEvent(new CustomEvent('sk-system-updated'));
    } catch (e) {
      notifyApiError(e);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: 40, textAlign: 'center' }}>
        <Spin />
      </div>
    );
  }

  return (
    <>
      <div data-setting-key="basic-info" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 11, letterSpacing: '0.16em', color: 'var(--bp-text-soft)' }}>基础信息</span>
        <ExtensionSlot name="setting.section.badge" slotProps={{ section: 'basic' }} />
      </div>
      <Form
        form={form}
        layout="vertical"
        size="small"
        requiredMark={false}
        disabled={!canUpdate}
        onValuesChange={() => onDirtyChange(true)}
      >
        <Form.Item name="name" label="系统名称" rules={[{ required: true, message: '请输入系统名称' }]}>
          <Input placeholder="显示在浏览器标题、登录页与侧栏" />
        </Form.Item>
        <Form.Item name="description" label="系统简称（副标题）" extra="登录页标题下方的副标题">
          <Input placeholder="例如：让问卷与考试更简单高效" allowClear />
        </Form.Item>
        <Form.Item name="avatar" label="Logo" extra="填图片 URL，或上传本地图片；登录页与侧栏共用这一个 Logo">
          <Input placeholder="https://… 或 /api/public/preview/<id>" allowClear />
        </Form.Item>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: -10, marginBottom: 18 }}>
          {canUploadLogo && canUpdate && (
            <>
              <Upload
                accept="image/*"
                showUploadList={false}
                beforeUpload={(file) => {
                  void uploadLogo(file);
                  return false;
                }}
              >
                <Button size="small" icon={<UploadOutlined />} loading={uploading}>
                  上传图片
                </Button>
              </Upload>
              <Button size="small" icon={<FolderOpenOutlined />} onClick={() => setLogoPickerOpen(true)}>
                从文件库选择
              </Button>
            </>
          )}
          {logo ? (
            <img
              src={logo}
              alt="Logo 预览"
              style={{ height: 36, maxWidth: 180, objectFit: 'contain', border: '1px solid var(--bp-line)' }}
            />
          ) : (
            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>未设置 Logo</span>
          )}
        </div>
        <Form.Item name="copyright" label="版权信息">
          <Input placeholder="例如 © 2025 某某机构" allowClear />
        </Form.Item>
        <Form.Item name="recordNum" label="备案号">
          <Input placeholder="例如 京ICP备00000000号" allowClear />
        </Form.Item>
        <Form.Item name="favicon" label="Favicon" extra="浏览器标签页图标 URL，留空则用 Logo">
          <Input placeholder="https://…/favicon.ico" allowClear />
        </Form.Item>
        <hr className="bp-dim" style={{ margin: '18px 0 14px' }} />
        <div data-setting-key="basic-footer" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: 11, letterSpacing: '0.16em', color: 'var(--bp-text-soft)' }}>
            底栏（页脚）
          </span>
        </div>
        {hasWhiteLabel ? (
          <div style={{ fontSize: 13, color: 'var(--bp-text-soft)', marginBottom: 14 }}>
            站点底栏、备案与链接已由「品牌与白标」统一管理，请前往该页签配置。
          </div>
        ) : (
        <>
        <Form.Item name="footerEnabled" label="显示底栏" valuePropName="checked">
          <Switch checkedChildren="开启" unCheckedChildren="关闭" />
        </Form.Item>
        <Form.Item name="footerScopes" label="展示场景">
          <Checkbox.Group
            options={[
              { label: '登录页', value: 'app' },
              { label: '后台工作台', value: 'admin' },
              { label: '答题页', value: 'answer' },
              { label: '成绩结果页', value: 'result' },
            ]}
          />
        </Form.Item>
        <Form.Item name="footerTagline" label="底栏标语">
          <Input maxLength={120} allowClear placeholder="留空时使用系统简称" />
        </Form.Item>
        <Form.Item name="policeRecordNum" label="公安备案号">
          <Input maxLength={64} allowClear placeholder="例如：京公网安备 11010502000000号" />
        </Form.Item>
        <Form.Item name="footerNote" label="底栏补充说明">
          <Input maxLength={120} allowClear placeholder="技术支持或内部说明" />
        </Form.Item>
        <Form.Item label="底栏链接（最多 4 个）">
          <Form.List name="footerLinks">
            {(fields, { add, remove }) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {fields.map((field) => (
                  <div key={field.key} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <Form.Item name={[field.name, 'label']} style={{ margin: 0, width: 180 }}>
                      <Input maxLength={24} placeholder="链接名称" />
                    </Form.Item>
                    <Form.Item name={[field.name, 'url']} style={{ margin: 0, flex: 1 }}>
                      <Input maxLength={500} placeholder="https://… 或 /path" />
                    </Form.Item>
                    <Button
                      type="text"
                      danger
                      icon={<DeleteOutlined />}
                      aria-label="删除链接"
                      onClick={() => remove(field.name)}
                    />
                  </div>
                ))}
                <div>
                  <Button
                    size="small"
                    icon={<PlusOutlined />}
                    disabled={!canUpdate || fields.length >= 4}
                    onClick={() => add({ label: '', url: '' })}
                  >
                    添加链接
                  </Button>
                </div>
              </div>
            )}
          </Form.List>
        </Form.Item>
        </>
        )}
        {canUpdate && (
          <ActionGuard action="system.setting" tip="演示环境已锁定系统基础配置，正式部署可自由修改">
            <SaveBar loading={saving} onSave={() => void save()} />
          </ActionGuard>
        )}
      </Form>
      <FilePickerModal
        open={logoPickerOpen}
        title="选择系统 Logo"
        contextKey="setting:basic:logo"
        multiple={false}
        accept="image/*"
        publicRead
        onCancel={() => setLogoPickerOpen(false)}
        onOk={(ids) => {
          setLogoPickerOpen(false);
          if (ids[0]) {
            form.setFieldValue('avatar', '/api/public/preview/' + ids[0]);
            onDirtyChange(true);
            message.success('已选择 Logo，记得点保存');
          }
        }}
      />
    </>
  );
}
