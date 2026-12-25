import { appMessage as message } from '../../utils/antdFeedback';
import BackButton from '../../components/BackButton';
import WechatQrModal from '../../components/WechatQrModal';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Avatar, Button, Card, Form, Input, Popconfirm, Select, Space, Spin, Tag, Upload } from 'antd';
import { LinkOutlined, LogoutOutlined, MoonOutlined, SaveOutlined, SunOutlined, UploadOutlined } from '@ant-design/icons';
import ZoomControl from '../../components/ZoomControl';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import { useThemeMode } from '../../theme/ThemeProvider';
import { applyZoom, readZoom, snapZoom } from '../../utils/uiZoom';
import { get, getCurrentUser, logout, post } from '../../api';
import { can, loadAuthorities, notifyAuthChanged } from '../../auth/permissions';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import {
  formatOAuthError,
  listOAuthBindings,
  startOAuthBind,
  unbindOAuth,
  type OAuthBindingView,
  type OAuthStartResponse,
} from '../../api/oauth';
import type { SystemInfo, UserInfo } from '../../api/types';
import ActionGuard, { useRuntimeGuard } from '../../extensions/ActionGuard';


const PASSWORD_PATTERN = /^.{8,32}$/;
const PASSWORD_RULE = {
  pattern: PASSWORD_PATTERN,
  message: '密码长度需为 8-32 位',
};

/** 账号设置：个人资料 + 修改密码 */
export default function AccountSettings() {
  const { isProtectedAccount } = useRuntimeGuard();
  const navigate = useNavigate();
  const { mode: themeMode, toggle: toggleTheme } = useThemeMode();
  const [zoom, setZoom] = useState<number>(() => readZoom());
  const [searchParams, setSearchParams] = useSearchParams();
  const [profileForm] = Form.useForm();
  const [pwdForm] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [bindings, setBindings] = useState<OAuthBindingView[]>([]);
  const [oauthProviders, setOauthProviders] = useState<Record<string, boolean>>({});
  const [canConfigOAuth, setCanConfigOAuth] = useState(false);
  const [bindingBusy, setBindingBusy] = useState<string | null>(null);
  const [wechatQr, setWechatQr] = useState<OAuthStartResponse['qr']>();

  const [profile, setProfile] = useState<UserInfo>();

  const loadBindings = useCallback(async () => {
    try {
      const list = await listOAuthBindings();
      setBindings(Array.isArray(list) ? list : []);
    } catch {
      setBindings([]);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      getCurrentUser(),
      get<SystemInfo>('/api/system').catch(() => undefined),
      listOAuthBindings().catch(() => [] as OAuthBindingView[]),
      loadAuthorities().catch(() => [] as string[]),
    ])
      .then(([u, sys, list, authorities]) => {
        if (!alive) return;
        setProfile(u);
        setOauthProviders(sys?.oauthProviders || {});
        setBindings(Array.isArray(list) ? list : []);
        setCanConfigOAuth(can(authorities, PERMISSION_CODES.systemRoleList));
      })
      .catch((e: Error) => message.error(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const status = searchParams.get('oauthBind');
    const err = searchParams.get('oauthError');
    if (!status && !err) return;
    if (status === 'success') {
      message.success('第三方账号绑定成功');
      void loadBindings();
    } else if (err || status === 'error') {
      message.error(formatOAuthError(err));
    }
    const next = new URLSearchParams(searchParams);
    next.delete('oauthBind');
    next.delete('oauthError');
    next.delete('tab');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, loadBindings]);




  useEffect(() => {
    if (loading || !profile) return;
    profileForm.setFieldsValue({
      name: profile.name,
      phone: profile.phone,
      email: profile.email,
      gender: profile.gender,
    });
  }, [loading, profile, profileForm]);

  const saveProfile = async () => {
    let v: Record<string, unknown>;
    try {
      v = await profileForm.validateFields();
    } catch {
      return;
    }
    setSavingProfile(true);
    try {
      await post('/api/user', { name: v.name, phone: v.phone, email: v.email, gender: v.gender });
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              name: String(v.name ?? prev.name ?? ''),
              phone: v.phone ? String(v.phone) : undefined,
              email: v.email ? String(v.email) : undefined,
              gender: v.gender ? String(v.gender) : undefined,
            }
          : prev,
      );
      notifyAuthChanged();
      message.success('已保存');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async () => {
    let v: Record<string, unknown>;
    try {
      v = await pwdForm.validateFields();
    } catch {
      return;
    }
    setSavingPwd(true);
    try {
      await post('/api/user', { oldPassword: v.oldPassword, password: v.password });
      message.success('密码已修改，请重新登录');
      pwdForm.resetFields();
      window.dispatchEvent(new Event('sk:logout'));
      setTimeout(() => {
        window.location.href = '/user/login';
      }, 600);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSavingPwd(false);
    }
  };

  const handleBind = async (provider: string) => {
    setBindingBusy(provider);
    try {
      const res = await startOAuthBind(provider, '/account/settings');
      if (res?.mode === 'wechat_qr' && res.qr) {
        setWechatQr(res.qr);
        return;
      }
      if (res?.authorizationUrl) {
        window.location.href = res.authorizationUrl;
        return;
      }
      message.error('未能获取第三方绑定链接');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBindingBusy(null);
    }
  };

  const handleUnbind = async (binding: OAuthBindingView) => {
    setBindingBusy(binding.id);
    try {
      await unbindOAuth(binding.id);
      message.success('解绑成功');
      await loadBindings();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBindingBusy(null);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: 60, textAlign: 'center' }}>
        <Spin />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 640 }}>
      <BackButton label="返回" style={{ marginBottom: 4 }} />
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>ACCOUNT / 账号</div>
        <div className="bp-title" style={{ fontSize: 16, marginTop: 4 }}>
          个人资料与密码
        </div>
      </div>

      <Card
        className="bp-corners"
        title={<span className="bp-title">个人资料</span>}
        style={{ border: '1px solid var(--bp-line)', background: 'var(--bp-panel)' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
          <Avatar
            size={56}
            src={profile?.avatar || undefined}
            style={{ background: 'var(--bp-blue-weak)', border: '1px solid var(--bp-line)', flex: '0 0 auto' }}
          >
            {(profile?.name || profile?.userId || '?').slice(0, 1).toUpperCase()}
          </Avatar>
          <Upload
            accept="image/*"
            showUploadList={false}
            customRequest={async ({ file, onSuccess, onError }) => {
              const form = new FormData();
              form.append('file', file as File);
              setUploadingAvatar(true);
              try {
                const res = await post<{ url: string }>('/api/user/avatar', form);
                if (res?.url) {
                  setProfile((prev) => (prev ? { ...prev, avatar: res.url } : prev));
                  notifyAuthChanged();
                }
                message.success('头像已更新');
                onSuccess?.({});
              } catch (e) {
                message.error((e as Error).message);
                onError?.(e as Error);
              } finally {
                setUploadingAvatar(false);
              }
            }}
          >
            <Button size="small" icon={<UploadOutlined />} loading={uploadingAvatar}>
              更换头像
            </Button>
          </Upload>
        </div>
        <Form form={profileForm} layout="vertical" size="small" requiredMark={false}>
          <Form.Item name="name" label="姓名" rules={[{ required: true, message: '请输入姓名' }]}>
            <Input placeholder="真实姓名" />
          </Form.Item>
          <Form.Item name="phone" label="手机" rules={[{ pattern: /^1\d{10}$/, message: '手机号格式不正确' }]}>
            <Input placeholder="选填" allowClear />
          </Form.Item>
          <Form.Item name="email" label="邮箱" rules={[{ type: 'email', message: '邮箱格式不正确' }]}>
            <Input placeholder="选填" allowClear />
          </Form.Item>
          <Form.Item name="gender" label="性别">
            <Select
              allowClear
              placeholder="选填"
              options={[
                { value: 'M', label: '男' },
                { value: 'F', label: '女' },
              ]}
            />
          </Form.Item>
          <hr className="bp-dim" style={{ margin: '4px 0 16px' }} />
          <Button type="primary" icon={<SaveOutlined />} loading={savingProfile} onClick={() => void saveProfile()}>
            保存资料
          </Button>
        </Form>
      </Card>

      <Card
        className="bp-corners"
        title={<span className="bp-title">修改密码</span>}
        style={{ border: '1px solid var(--bp-line)', background: 'var(--bp-panel)', marginTop: 14 }}
      >
        <Form form={pwdForm} layout="vertical" size="small" requiredMark={false}>
          <Form.Item name="oldPassword" label="原密码" rules={[{ required: true, message: '请输入原密码' }]}>
            <Input.Password placeholder="当前登录密码" autoComplete="current-password" />
          </Form.Item>
          <Form.Item name="password" label="新密码" rules={[{ required: true, message: '请输入新密码' }, PASSWORD_RULE]}>
            <Input.Password placeholder="8-32 位字符" autoComplete="new-password" />
          </Form.Item>
          <Form.Item
            name="confirmPassword"
            label="确认新密码"
            dependencies={['password']}
            rules={[
              { required: true, message: '请再次输入新密码' },
              ({ getFieldValue }) => ({
                validator(_, value: string) {
                  if (!value || getFieldValue('password') === value) return Promise.resolve();
                  return Promise.reject(new Error('两次输入的密码不一致'));
                },
              }),
            ]}
          >
            <Input.Password placeholder="再输一次" autoComplete="new-password" />
          </Form.Item>
          <hr className="bp-dim" style={{ margin: '4px 0 16px' }} />
          <ActionGuard
            action="account.password"
            when={isProtectedAccount(profile)}
            tip="演示体验账号密码已锁定，请勿修改"
          >
            <Button type="primary" icon={<SaveOutlined />} loading={savingPwd} onClick={() => void savePassword()}>
              修改密码
            </Button>
          </ActionGuard>
        </Form>
      </Card>

      {(() => {
        const allOAuthItems = [
          {
            key: 'wechat',
            label: '微信',
            enabled: Boolean(oauthProviders.wechatWeb || oauthProviders.wechatOfficial),
            desc: '用于微信扫码登录或公众号内一键登录',
          },
          {
            key: 'wecom',
            label: '企业微信',
            enabled: Boolean(oauthProviders.wecom),
            desc: '用于企业微信扫码登录或工作台免登',
          },
          {
            key: 'dingtalk',
            label: '钉钉',
            enabled: Boolean(oauthProviders.dingtalk),
            desc: '用于钉钉扫码或工作台免登',
          },
          {
            key: 'qq',
            label: 'QQ',
            enabled: Boolean(oauthProviders.qq),
            desc: '用于 QQ 账号快捷登录',
          },
          {
            key: 'feishu',
            label: '飞书',
            enabled: Boolean(oauthProviders.feishu),
            desc: '用于飞书扫码或客户端内快捷登录',
          },
        ];
        const visibleOAuthItems = canConfigOAuth
          ? allOAuthItems
          : allOAuthItems.filter((item) => item.enabled || bindings.some((b) => b.provider?.toLowerCase() === item.key));
        if (visibleOAuthItems.length === 0) return null;
        return (
      <Card
        className="bp-corners"
        title={<span className="bp-title">第三方账号绑定</span>}
        style={{ border: '1px solid var(--bp-line)', background: 'var(--bp-panel)', marginTop: 14 }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {visibleOAuthItems.map((item) => {
            const bound = bindings.find((b) => b.provider?.toLowerCase() === item.key);
            return (
              <div
                key={item.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '10px 12px',
                  border: '1px solid var(--bp-line)',
                  borderRadius: 6,
                }}
              >
                <div>
                  <Space size={8}>
                    <LinkOutlined />
                    <span style={{ fontWeight: 500 }}>{item.label}</span>
                    {bound ? (
                      <Tag color="success">
                        已绑定
                        {item.key === 'wechat'
                          ? `（PC：${bound.coversWeb ? '是' : '否'}，微信内：${bound.coversOfficial ? '是' : '否'}）`
                          : ''}
                      </Tag>
                    ) : item.enabled ? (
                      <Tag>未绑定</Tag>
                    ) : (
                      <Tag color="default">未开启</Tag>
                    )}
                  </Space>
                  <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginTop: 4 }}>{item.desc}</div>
                </div>
                <div>
                  {bound ? (
                    <Popconfirm
                      title={`确认解绑${item.label}账号？`}
                      onConfirm={() => void handleUnbind(bound)}
                    >
                      <Button size="small" danger loading={bindingBusy === bound.id}>
                        解绑
                      </Button>
                    </Popconfirm>
                  ) : item.enabled ? (
                    <Button
                      size="small"
                      type="primary"
                      loading={bindingBusy === item.key}
                      onClick={() => void handleBind(item.key)}
                    >
                      绑定
                    </Button>
                  ) : canConfigOAuth ? (
                    <Button size="small" onClick={() => navigate('/system/setting?tab=oauth')}>
                      去配置
                    </Button>
                  ) : (
                    <Button size="small" disabled>
                      暂未配置
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
        );
      })()}
      <WechatQrModal open={Boolean(wechatQr)} title="微信扫码绑定" qr={wechatQr} onClose={() => setWechatQr(undefined)} />
      <Card
        className="bp-corners"
        title={<span className="bp-title">显示与偏好</span>}
        style={{ border: '1px solid var(--bp-line)', background: 'var(--bp-panel)', marginTop: 14 }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 500 }}>界面字号</div>
              <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>调节阅读与做题字体大小</div>
            </div>
            <ZoomControl
              value={zoom}
              hideLabel
              compact
              onChange={(val) => {
                const next = snapZoom(val);
                setZoom(next);
                applyZoom(next);
                void post('/api/user/ui-zoom', { uiZoom: next }).catch(() => undefined);
              }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 500 }}>外观模式</div>
              <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>切换亮色或暗色主题</div>
            </div>
            <Button
              size="small"
              icon={themeMode === 'dark' ? <SunOutlined /> : <MoonOutlined />}
              onClick={() => {
                const next = themeMode === 'dark' ? 'light' : 'dark';
                toggleTheme();
                void post('/api/user/ui-theme', { uiTheme: next }).catch(() => undefined);
              }}
            >
              {themeMode === 'dark' ? '切换到亮色' : '切换到暗色'}
            </Button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 500 }}>界面语言</div>
              <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>切换系统显示语言</div>
            </div>
            <LanguageSwitcher
              compact
              onChange={(next) => {
                void post('/api/user/ui-locale', { uiLocale: next }).catch(() => undefined);
              }}
            />
          </div>
        </div>
      </Card>
      <Card
        className="bp-corners"
        style={{ border: '1px solid var(--bp-line)', background: 'var(--bp-panel)', marginTop: 14 }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>当前账号：{profile?.name || profile?.userId}</span>
          <Popconfirm
            title="确认退出当前账号？"
            onConfirm={async () => {
              await logout().catch(() => undefined);
              notifyAuthChanged();
              navigate('/user/login', { replace: true });
            }}
          >
            <Button danger icon={<LogoutOutlined />}>
              退出登录
            </Button>
          </Popconfirm>
        </div>
      </Card>
    </div>
  );
}
