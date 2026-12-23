import { appMessage as message, appModal } from '../../../utils/antdFeedback';
/**
 * 系统设置「登录与注册」页签：验证码、开放注册总闸、默认角色与匿名答卷清理策略。
 */
import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Form, InputNumber, Select, Spin, Switch } from 'antd';
import dayjs from 'dayjs';
import { get, getSystem, post, type RegisterOptions } from '../../../api';
import { SaveBar, type SettingTabProps } from './settingShared';
import ActionGuard from '../../../extensions/ActionGuard';

interface Role {
  id: string;
  name?: string;
  code?: string;
}

interface AnonymousCleanupSetting {
  anonymousCleanupEnabled?: boolean;
  anonymousRetentionDays?: number;
  anonymousLastCleanupAt?: string | number;
  anonymousLastCleanupCount?: number;
  anonymousPurgeEnabled?: boolean;
  anonymousPurgeDelayDays?: number;
}

export default function SettingAccessTab({ canUpdate, onDirtyChange }: SettingTabProps) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [roleOptions, setRoleOptions] = useState<Role[]>([]);
  const [openClassCount, setOpenClassCount] = useState(0);
  const [lastCleanupAt, setLastCleanupAt] = useState<string | number>();
  const [lastCleanupCount, setLastCleanupCount] = useState<number>();

  const registerEnabled = Form.useWatch<boolean | undefined>('registerEnabled', form);
  const roles = Form.useWatch<string[] | undefined>('roles', form) ?? [];

  const load = useCallback(async () => {
    const [sys, roleRes, registerOptions] = await Promise.all([
      getSystem(),
      get<{ list?: Role[] }>('/api/system/role/list', { current: 1, pageSize: 100 }).catch(
        (): { list?: Role[] } => ({ list: [] }),
      ),
      get<RegisterOptions>('/api/public/registerOptions').catch(() => undefined),
    ]);
    setRoleOptions(roleRes?.list ?? []);
    setOpenClassCount(registerOptions?.classes?.length ?? 0);
    const anonymous = (sys?.setting ?? {}) as unknown as AnonymousCleanupSetting;
    setLastCleanupAt(anonymous.anonymousLastCleanupAt);
    setLastCleanupCount(anonymous.anonymousLastCleanupCount);

    form.setFieldsValue({
      captchaEnabled: Boolean(sys?.setting?.captchaEnabled),
      registerEnabled: Boolean(sys?.registerInfo?.registerEnabled),
      roles: sys?.registerInfo?.roles ?? [],
      anonymousCleanupEnabled: anonymous.anonymousCleanupEnabled ?? false,
      anonymousRetentionDays: anonymous.anonymousRetentionDays ?? 30,
      anonymousPurgeEnabled: anonymous.anonymousPurgeEnabled ?? false,
      anonymousPurgeDelayDays: anonymous.anonymousPurgeDelayDays ?? 30,
    });
    onDirtyChange(false);
  }, [form, onDirtyChange]);

  useEffect(() => {
    let alive = true;
    load()
      .catch((e: Error) => {
        if (alive) message.error(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [load]);

  const confirmCleanup = () => {
    const days = Number(form.getFieldValue('anonymousRetentionDays') ?? 30);
    appModal.confirm({
      title: '立即清理匿名答卷？',
      content: `将把 ${days} 天前的未登录访客答卷移入回收站，登录用户答卷不受影响。`,
      okText: '清理',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        setCleaning(true);
        try {
          const res = await post<{ deleted?: number }>('/api/system/anonymous/cleanup', { days });
          message.success(`已清理 ${res?.deleted ?? 0} 份过期匿名答卷`);
          await load();
        } catch (e) {
          message.error((e as Error).message);
        } finally {
          setCleaning(false);
        }
      },
    });
  };

  const save = async () => {
    let v: Record<string, unknown>;
    try {
      v = await form.validateFields();
    } catch {
      return;
    }
    const selectedRoles = Array.isArray(v.roles) ? (v.roles as string[]) : [];
    if (v.registerEnabled && selectedRoles.length === 0) {
      message.warning('已开启注册但未选择默认角色：注册用户登录后将看不到任何菜单');
    }
    setSaving(true);
    try {
      await post('/api/system/update', {
        setting: {
          captchaEnabled: Boolean(v.captchaEnabled),
          anonymousCleanupEnabled: Boolean(v.anonymousCleanupEnabled),
          anonymousRetentionDays: Number(v.anonymousRetentionDays),
          anonymousPurgeEnabled: Boolean(v.anonymousPurgeEnabled),
          anonymousPurgeDelayDays: Number(v.anonymousPurgeDelayDays ?? 7),
        },
        registerInfo: {
          registerEnabled: Boolean(v.registerEnabled),
          roles: selectedRoles,
        },
      });
      onDirtyChange(false);
      message.success('登录与注册设置已保存');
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
    <Form
      form={form}
      layout="vertical"
      size="small"
      requiredMark={false}
      disabled={!canUpdate}
      onValuesChange={() => onDirtyChange(true)}
    >
      <Form.Item name="captchaEnabled" label="登录验证码" valuePropName="checked" extra="开启后登录需要图形验证码">
        <Switch checkedChildren="开启" unCheckedChildren="关闭" />
      </Form.Item>
      <Form.Item
        name="registerEnabled"
        label="开放注册（全局总闸）"
        valuePropName="checked"
        extra="总闸；关闭后所有班级的开放注册都不生效，登录页不显示注册入口。老师还需要在班级设置里打开具体教学班"
      >
        <Switch checkedChildren="开启" unCheckedChildren="关闭" />
      </Form.Item>
      {registerEnabled && openClassCount === 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title="全局已开启，但还没有班级开放注册"
          description="学员登录页不会显示「注册」入口。请让班主任/管理员在「教学 → 班级 → 选中教学班 → 班级设置 → 开放注册」里打开至少一个班。"
        />
      )}
      <Form.Item
        name="roles"
        label="注册默认角色"
        extra="注册用户自动获得这些角色；不选角色时注册用户无法访问任何菜单"
      >
        <Select
          mode="multiple"
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="选择注册后默认赋予的角色"
          options={roleOptions.map((role) => ({
            value: role.id,
            label: role.name || role.code || role.id,
          }))}
        />
      </Form.Item>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        title="学员注册时自己选班级"
        description="在「教学 → 班级 → 班级设置 → 开放注册」里打开某个班，注册页才会出现它；注册学员会先进入该班并保持「待审核」，通过后才能登录。"
      />
      {registerEnabled && roles.length === 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title="已开启注册但未选择默认角色"
          description="注册用户登录后将看不到任何菜单，请在上面选择至少一个默认角色。"
        />
      )}

      <hr className="bp-dim" style={{ margin: '4px 0 14px' }} />
      <div data-setting-key="access-anonymous" style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 12, lineHeight: 1.7 }}>
        匿名答卷只处理未登录访客提交的答卷：自动清理与「谁能注册」是同一类设置——都决定陌生人能往系统里留下什么。
      </div>
      <Form.Item
        name="anonymousCleanupEnabled"
        label="自动清理匿名答卷"
        valuePropName="checked"
        extra="每日 03:30 清理超过保留天数的匿名答卷"
      >
        <Switch checkedChildren="开启" unCheckedChildren="关闭" />
      </Form.Item>
      <Form.Item
        name="anonymousRetentionDays"
        label="保留天数"
        rules={[{ required: true, message: '请填写保留天数' }]}
        extra="只清理匿名答卷，不影响登录用户/班级成绩"
      >
        <InputNumber min={1} max={3650} suffix="天" style={{ width: 200 }} />
      </Form.Item>
      <Form.Item
        name="anonymousPurgeEnabled"
        label="物理清理已删除的匿名答卷"
        valuePropName="checked"
        extra="满保留天数后真正删除，含附件，不可恢复"
      >
        <Switch checkedChildren="开启" unCheckedChildren="关闭" />
      </Form.Item>
      <Form.Item
        name="anonymousPurgeDelayDays"
        label="进回收站后保留"
        rules={[{ required: true, message: '请填写保留天数' }]}
        extra="给一个后悔窗口：这段时间内还能在回收站里恢复"
      >
        <InputNumber min={1} max={3650} suffix="天" style={{ width: 200 }} />
      </Form.Item>
      <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 16 }}>
        {lastCleanupAt
          ? '上次清理：' + dayjs(lastCleanupAt).format('YYYY-MM-DD HH:mm') + '，共 ' + (lastCleanupCount ?? 0) + ' 份'
          : '还没有清理记录'}
      </div>
      {canUpdate && (
        <Button loading={cleaning} danger onClick={confirmCleanup} style={{ marginBottom: 16 }}>
          立即清理
        </Button>
      )}
      {canUpdate && (
        <ActionGuard action="system.setting" tip="演示环境已锁定登录与注册策略配置，正式部署可自由修改">
          <SaveBar loading={saving} onSave={() => void save()} />
        </ActionGuard>
      )}
    </Form>
  );
}
