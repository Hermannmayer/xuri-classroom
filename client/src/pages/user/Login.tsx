import { appMessage as message } from '../../utils/antdFeedback';
import { useEffect, useState } from 'react';
import { Button, Form, Input } from 'antd';
import {
  BookOutlined,
  CheckCircleOutlined,
  LockOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import LinkAction from '../../components/LinkAction';
import WechatQrModal from '../../components/WechatQrModal';
import { get, getCurrentUser, getSystem, login } from '../../api';
import { formatOAuthError, startOAuthLogin, type OAuthStartResponse } from '../../api/oauth';
import type { RegisterOptions, SystemInfo } from '../../api';
import { notifyAuthChanged } from '../../auth/permissions';
import { encryptPassword } from '../../utils/crypto';
import { useI18n } from '../../i18n/I18nProvider';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import LoginCaptcha from '../../components/LoginCaptcha';
import BrandFooter from '../../components/BrandFooter';
import ExtensionSlot from '../../extensions/ExtensionSlot';
import LoginOrbitalCanvas from '../../components/LoginOrbitalCanvas';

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
  const { t } = useI18n();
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
      message.error(t('pages.login.oauthUrlError', '未能获取第三方授权链接'));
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
      .catch(() => message.error(t('pages.login.systemLoadError', '系统信息加载失败，请确认后端已启动')));

    get<RegisterOptions>('/api/public/registerOptions')
      .then(setRegisterOptions)
      .catch(() => setRegisterOptions(undefined));
  }, [navigate]);

  const onFinish = async (values: { username: string; password: string }) => {
    if (!system?.publicKey) {
      message.error(t('pages.login.systemNotReady', '系统信息未就绪，请刷新页面'));
      return;
    }
    if (captchaEnabled && !captchaVerification) {
      message.error(t('pages.login.captchaRequired', '请先完成滑块验证'));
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

  const siteTitle = system?.name || t('pages.login.subtitle', '考试与学习平台');
  const siteSlogan = system?.setting?.brandSlogan || t('pages.login.slogan', '让问卷与考试更简单高效');
  const siteSub = (system?.description || 'VOCATIONAL TRAINING & EXAM').toUpperCase();

  return (
    <div className="sk-login-page">
      <LoginOrbitalCanvas />

      <div className="sk-login-frame">
        <div className="sk-login-shell">
          {/* 左侧：无框工程蓝图品牌区（Demo 模式下自动承接一键直登身份卡，正式模式下展示精简特性线） */}
          <section className="sk-login-hero" aria-label="平台概览">
            <div className="sk-login-hero-kicker">
              <span className="sk-login-hero-dot" />
              <span>{siteSub}</span>
              <span className="bp-tag">{versionTag(system?.version)}</span>
            </div>

            <h1 className="sk-login-hero-title">{siteTitle}</h1>
            <p className="sk-login-hero-slogan">{siteSlogan}</p>

            {/* Demo 模式下这里渲染一键体验身份卡，右侧保持紧凑账号密码登录 */}
            <div className="sk-login-quick-slot">
              <ExtensionSlot name="login.quick-access" />
            </div>

            {/* 非 Demo 正式站默认展示的无框精简特性线（CSS :has(.sk-demo-quick-panel) 在 Demo 模式下自动隐藏） */}
            <div className="sk-login-hero-metrics">
              <div className="sk-login-metric-item">
                <BookOutlined className="sk-login-metric-icon" />
                <div>
                  <div className="sk-login-metric-title">题库精练与模拟考试</div>
                  <div className="sk-login-metric-desc">多题型组卷、错题巩固、自动阅卷与学情分析</div>
                </div>
              </div>
              <div className="sk-login-metric-item">
                <CheckCircleOutlined className="sk-login-metric-icon" />
                <div>
                  <div className="sk-login-metric-title">班级教学与学习追踪</div>
                  <div className="sk-login-metric-desc">班主任与讲师协同管理，考核与课表进度同步</div>
                </div>
              </div>
              <div className="sk-login-metric-item">
                <SafetyCertificateOutlined className="sk-login-metric-icon" />
                <div>
                  <div className="sk-login-metric-title">安全稳定的私有化交付</div>
                  <div className="sk-login-metric-desc">非对称加密传输，细粒度权限隔离与操作审计</div>
                </div>
              </div>
            </div>
          </section>

          {/* 右侧：干净、紧凑、零复读的 2.5D 蓝图登录卡片 */}
          <div className="sk-login-card-col">
            <div className="sk-login-card bp-corners">
              <div className="sk-login-card-head">
                <div>
                  <div className="sk-login-heading">{t('pages.login.heading', 'SIGN IN')}</div>
                  <h2 className="sk-login-card-title">{t('pages.login.cardTitle', '账号密码登录')}</h2>
                </div>
                <LanguageSwitcher />
              </div>

              {/* 移动端窄屏折叠左侧大标题时的精简抬头 */}
              <div className="sk-login-mobile-brand">
                <span>{siteTitle}</span>
                <span className="bp-tag">{versionTag(system?.version)}</span>
              </div>

              <hr className="bp-dim" style={{ margin: '14px 0 20px' }} />

              <Form
                form={form}
                layout="vertical"
                onFinish={onFinish}
                requiredMark={false}
                size="large"
                className="sk-login-form"
              >
                <Form.Item
                  name="username"
                  label={t('pages.login.username.label', '用户名')}
                  rules={[{ required: true, message: t('pages.login.username.required', '请输入用户名') }]}
                >
                  <Input
                    prefix={<UserOutlined />}
                    placeholder={t('pages.login.username.placeholder', '请输入用户名')}
                    autoComplete="username"
                  />
                </Form.Item>
                <Form.Item
                  name="password"
                  label={t('pages.login.password.label', '密码')}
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
                  className="sk-login-submit-btn"
                >
                  {t('pages.login.submit', '登录')}
                </Button>

                <div className="sk-login-aux-links">
                  {registerOptions?.enabled ? (
                    <span>
                      {t('pages.login.noAccount', '还没有账号？')}
                      <LinkAction onClick={() => navigate('/user/register')} style={{ marginLeft: 4 }}>
                        {t('pages.login.register', '注册')}
                      </LinkAction>
                    </span>
                  ) : (
                    <span />
                  )}
                  <span className="sk-login-forgot">
                    {t('pages.login.forgotHint', '忘记密码请联系管理员重置')}
                  </span>
                </div>
              </Form>

              {availableOAuth.length > 0 && (
                <>
                  <hr className="bp-dim" style={{ margin: '16px 0 12px' }} />
                  <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', textAlign: 'center', marginBottom: 8 }}>
                    {t('pages.login.oauthTitle', '第三方账号登录')}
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

              <div className="sk-login-card-footer">
                <ExtensionSlot name="login.footer" />
              </div>
            </div>

            <div className="sk-login-scale-bar">
              <span>SCALE 1:1</span>
              <span>GRID 20 / 20</span>
            </div>
          </div>
        </div>

        {/* 底部全宽居中页脚，避免挤在右侧卡片下破坏对称 */}
        <footer className="sk-login-global-footer">
          <ExtensionSlot name="brand.footer" fallback={<BrandFooter variant="app" />} />
        </footer>
      </div>

      <WechatQrModal
        open={Boolean(wechatQr)}
        title={t('pages.login.wechatQrTitle', '微信扫码登录')}
        qr={wechatQr}
        onClose={() => setWechatQr(undefined)}
      />
    </div>
  );
}
