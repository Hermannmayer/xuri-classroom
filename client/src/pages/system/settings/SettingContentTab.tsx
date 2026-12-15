import { appMessage as message, appModal } from '../../../utils/antdFeedback';
/**
 * 系统设置「内容与导出」页签：导出密码与 PDF 渲染并发策略。
 */
import { useEffect, useState } from 'react';
import { Button, Form, Input, InputNumber, Spin, Switch } from 'antd';
import { getSystem, post } from '../../../api';
import { ProtectionRow, SaveBar, type SettingTabProps } from './settingShared';
import ActionGuard from '../../../extensions/ActionGuard';

interface ExportPdfSetting {
  answerPdfConcurrency?: number;
  pauseAnswerPdfDuringExam?: boolean;
}

export default function SettingContentTab({ canUpdate, onDirtyChange }: SettingTabProps) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exportPassword, setExportPassword] = useState('');
  const [hasExportPassword, setHasExportPassword] = useState(false);
  const [savingExportPassword, setSavingExportPassword] = useState(false);

  useEffect(() => {
    let alive = true;
    getSystem()
      .then((sys) => {
        if (!alive) return;
        const pdf = (sys?.setting ?? {}) as unknown as ExportPdfSetting;
        setHasExportPassword(Boolean(sys?.setting?.exportPasswordEnabled));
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
      message.success('内容与导出设置已保存');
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
      <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 14, lineHeight: 1.7 }}>
        导出密码用于导出题库/答卷前的二次确认（改完点「保存密码」）；PDF 并发与暂停属于导出策略，跟着底部「保存」一起提交。
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 18 }}>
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
          <ActionGuard action="system.setting" tip="演示环境已锁定内容与导出策略配置，正式部署可自由修改">
            <SaveBar loading={saving} onSave={() => void save()} />
          </ActionGuard>
        )}
      </Form>
    </>
  );
}
