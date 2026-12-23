// 系统设置「内容防护与导出」页签：聚合全站水印、防复制、导出密码与 PDF 渲染并发策略。
import { useEffect, useState } from 'react';
import { Alert, Button, Form, Input, InputNumber, Segmented, Spin, Switch } from 'antd';
import { appMessage as message, appModal } from '../../../utils/antdFeedback';
import { getSystem, post } from '../../../api';
import { notifyApiError } from '../../../api/request';
import { can, loadAuthorities } from '../../../auth/permissions';
import { PERMISSION_CODES } from '../../../auth/permission-codes';
import { COPY_PROTECT_EVENT } from '../../../components/CopyGuard';
import { WATERMARK_EVENT, type WatermarkMode } from '../../../components/Watermark';
import ExtensionSlot from '../../../extensions/ExtensionSlot';
import ActionGuard from '../../../extensions/ActionGuard';
import { ProtectionRow, SaveBar, type SettingTabProps } from './settingShared';

interface ProtectionSetting {
  watermarkEnabled: boolean;
  watermarkMode: WatermarkMode;
  copyProtected: boolean;
}

interface ExportPdfSetting {
  answerPdfConcurrency?: number;
  pauseAnswerPdfDuringExam?: boolean;
}

const DEFAULT_PROTECTION: ProtectionSetting = {
  watermarkEnabled: true,
  watermarkMode: 'name_phone',
  copyProtected: true,
};

function normalizeMode(value?: string | null): WatermarkMode {
  if (value === 'name' || value === 'phone' || value === 'name_phone') return value;
  return 'name_phone';
}

export default function SettingProtectionTab({ canUpdate, onDirtyChange }: SettingTabProps) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [authorities, setAuthorities] = useState<string[]>([]);
  const [protection, setProtection] = useState<ProtectionSetting>(DEFAULT_PROTECTION);
  const [savingProtection, setSavingProtection] = useState(false);
  const [exportPassword, setExportPassword] = useState('');
  const [hasExportPassword, setHasExportPassword] = useState(false);
  const [savingExportPassword, setSavingExportPassword] = useState(false);

  const canProtect = can(authorities, PERMISSION_CODES.contentProtect);

  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
  }, []);

  useEffect(() => {
    let alive = true;
    getSystem()
      .then((sys) => {
        if (!alive) return;
        const pdf = (sys?.setting ?? {}) as unknown as ExportPdfSetting;
        setHasExportPassword(Boolean(sys?.setting?.exportPasswordEnabled));
        setProtection({
          watermarkEnabled: sys?.setting?.watermarkEnabled !== false,
          watermarkMode: normalizeMode(sys?.setting?.watermarkMode),
          copyProtected: sys?.setting?.copyProtected !== false,
        });
        form.setFieldsValue({
          answerPdfConcurrency: pdf.answerPdfConcurrency ?? 1,
          pauseAnswerPdfDuringExam: Boolean(pdf.pauseAnswerPdfDuringExam),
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

  const saveProtection = async (patch: Partial<ProtectionSetting>) => {
    const prev = protection;
    const next = { ...prev, ...patch };
    setProtection(next);
    setSavingProtection(true);
    try {
      await post('/api/system/protection', { setting: patch });
      message.success('已保存');
      window.dispatchEvent(new CustomEvent(COPY_PROTECT_EVENT, { detail: { copyProtected: next.copyProtected } }));
      window.dispatchEvent(
        new CustomEvent(WATERMARK_EVENT, {
          detail: { watermarkEnabled: next.watermarkEnabled, watermarkMode: next.watermarkMode },
        }),
      );
    } catch (e) {
      setProtection(prev);
      notifyApiError(e);
    } finally {
      setSavingProtection(false);
    }
  };

  const saveExportPassword = async () => {
    const value = exportPassword.trim();
    if (!value && hasExportPassword) {
      const confirmed = await new Promise<boolean>((resolve) => {
        appModal.confirm({
          title: '清空导出密码？',
          content: '清空后导出题库与答卷不再需要密码，任何人都能直接导出。',
          okText: '清空并关闭保护',
          cancelText: '取消',
          onOk: () => resolve(true),
          onCancel: () => resolve(false),
        });
      });
      if (!confirmed) return;
    }
    setSavingExportPassword(true);
    try {
      await post('/api/system/update', { setting: { exportPassword: value } });
      setExportPassword('');
      setHasExportPassword(Boolean(value));
      message.success(value ? '导出密码已保存' : '导出密码已清空');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSavingExportPassword(false);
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
        setting: {
          answerPdfConcurrency: Number(v.answerPdfConcurrency ?? 1),
          pauseAnswerPdfDuringExam: Boolean(v.pauseAnswerPdfDuringExam),
        },
      });
      onDirtyChange(false);
      message.success('导出策略已保存');
    } catch (e) {
      message.error((e as Error).message);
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
      <div data-setting-key="protection-watermark">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: 11, letterSpacing: '0.16em', color: 'var(--bp-text-soft)' }}>内容防护</span>
          <ExtensionSlot name="setting.section.badge" slotProps={{ section: 'protection' }} />
        </div>
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 14, lineHeight: 1.7 }}>
          水印与防复制改完即时保存并作用于全站（权限 content:protect）。
        </div>
        {!canProtect && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 14 }}
            title="你没有修改水印 / 防复制策略的权限"
            description="需要 content:protect 权限（管理员默认拥有）。"
          />
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <ProtectionRow label="全站水印" hint="登录后每页平铺淡色水印；登录、注册、公开答题等匿名页面不显示">
            <ActionGuard action="system.protection" tip="演示环境已锁定全站水印策略，正式部署可自由开关">
              <Switch
                checked={protection.watermarkEnabled}
                loading={savingProtection}
                disabled={!canProtect}
                checkedChildren="开启"
                unCheckedChildren="关闭"
                onChange={(checked) => void saveProtection({ watermarkEnabled: checked })}
              />
            </ActionGuard>
          </ProtectionRow>
          <ProtectionRow label="水印内容" hint="手机号默认中间四位打码，避免完整号码随截图流出">
            <ActionGuard action="system.protection" tip="演示环境已锁定水印内容策略，正式部署可自由配置">
              <Segmented
                value={protection.watermarkMode}
                disabled={!canProtect}
                onChange={(value) => void saveProtection({ watermarkMode: value as WatermarkMode })}
                options={[
                  { label: '姓名+手机号', value: 'name_phone' },
                  { label: '仅姓名', value: 'name' },
                  { label: '仅手机号', value: 'phone' },
                ]}
              />
            </ActionGuard>
          </ProtectionRow>
          <div data-setting-key="protection-copy">
            <ProtectionRow label="防复制" hint="拦截右键、复制、剪切与开发者工具快捷键；粘贴和输入框编辑不受影响">
              <ActionGuard action="system.protection" tip="演示环境已锁定防复制策略，正式部署可自由开关">
                <Switch
                  checked={protection.copyProtected}
                  loading={savingProtection}
                  disabled={!canProtect}
                  checkedChildren="开启"
                  unCheckedChildren="关闭"
                  onChange={(checked) => void saveProtection({ copyProtected: checked })}
                />
              </ActionGuard>
            </ProtectionRow>
          </div>
        </div>
      </div>

      <hr className="bp-dim" style={{ margin: '20px 0 14px' }} />

      <div data-setting-key="export-password" style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 18 }}>
        <div style={{ fontSize: 11, letterSpacing: '0.16em', color: 'var(--bp-text-soft)' }}>导出安全</div>
        <ProtectionRow
          label="导出密码"
          hint="设置后，导出题库或答卷都需要输入此密码；留空表示不启用。密码只保存不回显，重新输入并保存即可修改。"
        >
          <Input.Password
            value={exportPassword}
            onChange={(e) => setExportPassword(e.target.value)}
            disabled={!canUpdate}
            placeholder={hasExportPassword ? '已设置，输入新密码可修改' : '留空表示不启用'}
            autoComplete="new-password"
            style={{ width: 200 }}
          />
          {canUpdate && (
            <ActionGuard action="system.setting" tip="演示环境已锁定导出密码配置，正式部署可自由修改">
              <Button
                size="small"
                type="primary"
                loading={savingExportPassword}
                onClick={() => void saveExportPassword()}
              >
                保存密码
              </Button>
            </ActionGuard>
          )}
        </ProtectionRow>
      </div>

      <div data-setting-key="export-pdf">
        <Form
          form={form}
          layout="vertical"
          size="small"
          requiredMark={false}
          disabled={!canUpdate}
          onValuesChange={() => onDirtyChange(true)}
        >
          <Form.Item
            name="answerPdfConcurrency"
            label="PDF 渲染并发数"
            rules={[{ required: true, message: '请选择并发数' }]}
            extra="同时渲染的任务数，越大越快、越占资源（1~2，4 核机器别开大）"
          >
            <InputNumber min={1} max={2} style={{ width: 200 }} suffix="个任务" />
          </Form.Item>
          <Form.Item
            name="pauseAnswerPdfDuringExam"
            label="考试期间暂停 PDF 导出"
            valuePropName="checked"
            extra="考试进行中不接受新的导出任务；Excel 明细导出不受影响"
          >
            <Switch checkedChildren="暂停" unCheckedChildren="允许" />
          </Form.Item>
          {canUpdate && (
            <ActionGuard action="system.setting" tip="演示环境已锁定导出策略配置，正式部署可自由修改">
              <SaveBar loading={saving} onSave={() => void save()} />
            </ActionGuard>
          )}
        </Form>
      </div>
    </>
  );
}
