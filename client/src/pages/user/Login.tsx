import { useEffect, useState } from 'react';
import { Button, Form, Input, message } from 'antd';
import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import LinkAction from '../../components/LinkAction';
import WechatQrModal from '../../components/WechatQrModal';
import { get, getCurrentUser, getSystem, login } from '../../api';
import { formatOAuthError, startOAuthLogin, type OAuthStartResponse } from '../../api/oauth';
import type { RegisterOptions, SystemInfo } from '../../api';
import { notifyAuthChanged } from '../../auth/permissions';
import { encryptPassword } from '../../utils/crypto';
import { t } from '../../i18n';
import LoginCaptcha from '../../components/LoginCaptcha';
import BrandFooter from '../../components/BrandFooter';
import ExtensionSlot from '../../extensions/ExtensionSlot';

const OAUTH_PROVIDERS = [
  { key: 'wechat', label: '微信' },
  { key: 'wecom', label: '企业微信' },
  { key: 'dingtalk', label: '钉钉' },
  { key: 'qq', label: 'QQ' },
  { key: 'feishu', label: '飞书' },
] as const;

function versionTag(version?: string) {
  return version && /^\d/.test(version) ? `v${version}` : 'BUILD DEV';
}

export default function Login() {
  const [system, setSystem] = useState<SystemInfo>();
  const [form] = Form.useForm();
  const [registerOptions, setRegisterOptions] = useState<RegisterOptions>();
  const [loading, setLoading] = useState(false);
  const [captchaVerification, setCaptchaVerification] = useState<string>();

  const [captchaKey, setCaptchaKey] = useState(0);
  const [oauthBusy, setOauthBusy] = useState<string | null>(null);
  const [wechatQr, setWechatQr] = useState<OAuthStartResponse['qr']>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const captchaEnabled = Boolean(system?.setting?.captchaEnabled);

  useEffect(() => {
    const err = searchParams.get('oauthError');
    if (!err) return;
    message.error(formatOAuthError(err));
    const next = new URLSearchParams(searchParams);
    next.delete('oauthError');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const availableOAuth = OAUTH_PROVIDERS.filter((item) => {
    const p = system?.oauthProviders;
    if (!p) return false;
    if (item.key === 'wechat') return Boolean(p.wechatWeb || p.wechatOfficial);
    return Boolean(p[item.key]);
  });

  const handleOAuthLogin = async (provider: string) => {
    setOauthBusy(provider);
    try {
      const redirect = searchParams.get('redirect') || '/home';
      const res = await startOAuthLogin(provider, redirect);
      if (res?.mode === 'wechat_qr' && res.qr) {
        setWechatQr(res.qr);
        return;
      }
      if (res?.authorizationUrl) {
        window.location.href = res.authorizationUrl;
        return;
      }
      message.error('未能获取第三方授权链接');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setOauthBusy(null);
    }
  };

  useEffect(() => {
    get<{ initialized?: boolean }>('/api/public/setup/status')
      .then((res) => {
        if (res && res.initialized === false) {
          navigate('/setup', { replace: true });
        }
      })
      .catch(() => undefined);

    getSystem()
      .then(setSystem)
      .catch(() => message.error('系统信息加载失败，请确认后端已启动'));

    get<RegisterOptions>('/api/public/registerOptions')
      .then(setRegisterOptions)
      .catch(() => setRegisterOptions(undefined));
  }, [navigate]);

  const onFinish = async (values: { username: string; password: string }) => {
    if (!system?.publicKey) {
      message.error('系统信息未就绪，请刷新页面');
      return;
    }
    if (captchaEnabled && !captchaVerification) {
      message.error('请先完成滑块验证');
      return;
    }
    setLoading(true);
    try {
      await login({
        username: values.username,
        password: encryptPassword(values.password, system.publicKey),
        captchaVerification: captchaEnabled ? captchaVerification : undefined,
      });
      await getCurrentUser();

      notifyAuthChanged();
      const rawRedirect = searchParams.get('redirect') || '';
      const target =
        rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') && !rawRedirect.startsWith('/user/login')
          ? rawRedirect
          : '/home';
      navigate(target, { replace: true });
    } catch (e) {
      if (captchaEnabled) {
        setCaptchaVerification(undefined);
        setCaptchaKey((k) => k + 1);
      }
      message.error(e instanceof Error ? e.message : t('pages.login.failure', '登录失败，请重试！'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{

        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <div style={{ width: '100%', maxWidth: 420 }}>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            fontSize: 10,
            letterSpacing: '0.16em',
            color: 'var(--bp-text-soft)',
            marginBottom: 8,
          }}
        >
          <span>{system?.name || '考试与学习平台'}</span>
          <span>{(system?.description || 'EXAM & PRACTICE').toUpperCase()}</span>
        </div>

        <div
          className="bp-corners"
          style={{
            border: '1px solid var(--bp-line)',
            background: 'var(--bp-panel)',
            backdropFilter: 'blur(2px)',
            padding: 32,
            boxShadow: 'inset 0 0 0 1px var(--bp-fill-soft)',
          }}
        >
          <div
            style={{
              fontSize: 11,
              letterSpacing: '0.2em',
              color: 'var(--bp-text-soft)',
              textTransform: 'uppercase',
            }}
          >
            Sign in / 登录
          </div>
          <h1
            className="bp-title"
            style={{
              fontSize: 20,
              fontWeight: 600,
              margin: '10px 0 10px',
              lineHeight: 1.3,
              letterSpacing: '0.06em',
            }}
          >
            {system?.name || '考试与学习平台'}
          </h1>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 20 }}>
            <span className="bp-tag">{versionTag(system?.version)}</span>
            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
              {t('pages.login.slogan', '让问卷与考试更简单高效')}
            </span>
          </div>

          <hr className="bp-dim" style={{ margin: '0 0 22px' }} />

          <Form form={form} layout="vertical" onFinish={onFinish} requiredMark={false} size="large">
            <Form.Item name="username" label="用户名" rules={[{ required: true, message: '请输入用户名' }]}>
              <Input prefix={<UserOutlined />} placeholder="请输入用户名" autoComplete="username" />
            </Form.Item>
            <Form.Item
              name="password"
              label="密码"
              rules={[{ required: true, message: t('pages.login.password.required', '请输入密码！') }]}
            >
              <Input.Password
                prefix={<LockOutlined />}
                placeholder={t('pages.login.password.placeholder', '密码')}
                autoComplete="current-password"
              />
            </Form.Item>

            {captchaEnabled && (
              <div style={{ marginBottom: 16 }}>
                <LoginCaptcha key={captchaKey} onVerified={setCaptchaVerification} />
              </div>
            )}
            <Button
              type="primary"
              htmlType="submit"
              block
              loading={loading}
              disabled={captchaEnabled && !captchaVerification}
              style={{ marginTop: 4 }}
            >
              {t('pages.login.submit', '登录')}
            </Button>
            {registerOptions?.enabled && (
              <div style={{ marginTop: 12, textAlign: 'center', fontSize: 12 }}>
                还没有账号？
                <LinkAction onClick={() => navigate('/user/register')} style={{ marginLeft: 4 }}>
                  注册
                </LinkAction>
              </div>
            )}
            <div style={{ marginTop: 10, textAlign: 'center', fontSize: 12, color: 'var(--bp-text-soft)' }}>
              忘记密码？请联系管理员在系统管理中重置
            </div>
          </Form>

          {system?.demoMode && (
            <div
              style={{
                marginTop: 16,
                padding: '10px 12px',
                borderRadius: 8,
                background: 'var(--bp-surface-2, rgba(0, 0, 0, 0.03))',
                border: '1px dashed var(--bp-border, #d9d9d9)',
              }}
            >
              <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 8, textAlign: 'center' }}>
                演示体验账号（密码统一为 123456）
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                {[
                  { label: '管理员 (demo_admin)', username: 'demo_admin' },
                  { label: '讲师 (demo_teacher)', username: 'demo_teacher' },
                  { label: '学员 (demo_student)', username: 'demo_student' },
                ].map((acc) => (
                  <Button
                    key={acc.username}
                    size="small"
                    onClick={() => form.setFieldsValue({ username: acc.username, password: '123456' })}
                  >
                    {acc.label}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {availableOAuth.length > 0 && (
            <>
              <hr className="bp-dim" style={{ margin: '18px 0 14px' }} />
              <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', textAlign: 'center', marginBottom: 10 }}>
                第三方账号登录
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                {availableOAuth.map((item) => (
                  <Button
                    key={item.key}
                    size="small"
                    loading={oauthBusy === item.key}
                    onClick={() => void handleOAuthLogin(item.key)}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </>
          )}
          <ExtensionSlot name="login.footer" />
        </div>

        <WechatQrModal open={Boolean(wechatQr)} title="微信扫码登录" qr={wechatQr} onClose={() => setWechatQr(undefined)} />

        <div
          style={{
            marginTop: 10,
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 10,
            color: 'var(--bp-hint)',
            letterSpacing: '0.1em',
          }}
        >
          <span>SCALE 1:1</span>
          <span>GRID 20 / 20</span>
        </div>
        <ExtensionSlot name="brand.footer" fallback={<BrandFooter variant="app" />} />
      </div>
    </div>
  );
}
