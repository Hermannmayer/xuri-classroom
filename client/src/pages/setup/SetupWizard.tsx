import { appMessage as message } from '../../utils/antdFeedback';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFeatureFlags } from '../../contexts/FeatureFlagContext';
import { Alert, Button, Card, Descriptions, Form, Input, Result, Space, Spin, Steps, Switch } from 'antd';
import { get, post } from '../../api';
import { encryptPassword } from '../../utils/crypto';
import { DEFAULT_BRAND_NAME } from '../../config/brand';
import { OssLinksRow } from '../../components/AdminOssModal';
import { OSS_META, shouldShowOssAttribution } from '../../config/ossMeta';

interface SetupStatusView {
  initialized: boolean;
  siteName?: string;
  description?: string;
  version?: string;
  publicKey?: string;
}

/** 首次部署初始化向导：未初始化站点配置品牌与管理员密码，已初始化站点自动锁定 */
export default function SetupWizard() {
  const navigate = useNavigate();
  const { flags, loaded: flagsLoaded } = useFeatureFlags();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<SetupStatusView>();
  const [step, setStep] = useState(0);
  const watchedSiteName = Form.useWatch('siteName', form);
  const watchedDesc = Form.useWatch('description', form);
  const watchedRegister = Form.useWatch('registerEnabled', form);
  const watchedCaptcha = Form.useWatch('captchaEnabled', form);

  const loadStatus = useCallback(() => {
    setLoading(true);
    setLoadError(undefined);
    get<SetupStatusView>('/api/public/setup/status')
      .then((res) => setStatus(res))
      .catch((e: Error) => setLoadError(e.message || '无法读取初始化状态'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (loading || !status || status.initialized) return;
    form.setFieldsValue({
      siteName: status.siteName || DEFAULT_BRAND_NAME,
      description: status.description || '',
      registerEnabled: true,
      captchaEnabled: false,
    });
  }, [loading, status, form]);

  const handleNext = async () => {
    try {
      if (step === 0) {
        await form.validateFields(['siteName', 'description']);
      } else if (step === 1) {
        await form.validateFields(['adminPassword', 'confirmPassword']);
      }
      setStep((s) => s + 1);
    } catch {
      return;
    }
  };

  const handleSubmit = async () => {
    let values: {
      siteName: string;
      description?: string;
      adminPassword: string;
      registerEnabled?: boolean;
      captchaEnabled?: boolean;
    };
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    setSubmitting(true);
    try {
      const encodedPassword = status?.publicKey
        ? encryptPassword(values.adminPassword, status.publicKey)
        : values.adminPassword;
      await post('/api/public/setup/init', {
        siteName: values.siteName,
        description: values.description || '',
        adminPassword: encodedPassword,
        registerEnabled: values.registerEnabled,
        captchaEnabled: values.captchaEnabled,
      });
      message.success('初始化完成，请使用新密码登录');
      navigate('/user/login', { replace: true });
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const shell = (children: ReactNode) => (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'var(--bp-bg)',
      }}
    >
      <div style={{ width: '100%', maxWidth: 560 }}>
        {__XURI_OSS_ATTRIBUTION__ && shouldShowOssAttribution(flagsLoaded, flags.pro) && !loading && status && !status.initialized && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 12 }}
            title={`旭日云课堂为免费开源项目（${OSS_META.license} · 作者 ${OSS_META.author}），请通过官方开源仓库获取，谨防第三方倒卖免费安装包。`}
            description={
              <div style={{ marginTop: 6 }}>
                <OssLinksRow compact />
              </div>
            }
          />
        )}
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
          <span>SYSTEM SETUP</span>
          <span>INITIALIZATION</span>
        </div>
        <Card
          className="bp-corners"
          style={{
            width: '100%',
            border: '1px solid var(--bp-line)',
            background: 'var(--bp-panel)',
            boxShadow: 'inset 0 0 0 1px var(--bp-fill-soft)',
          }}
        >
          {children}
        </Card>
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
      </div>
    </div>
  );

  if (loading) {
    return shell(
      <div style={{ padding: 64, textAlign: 'center' }}>
        <Spin />
      </div>,
    );
  }

  if (loadError || !status) {
    return shell(
      <Result
        status="error"
        title="无法读取初始化状态"
        subTitle={loadError || '请确认后端服务已启动后重试'}
        extra={
          <Space>
            <Button type="primary" onClick={loadStatus}>
              重试
            </Button>
            <Button onClick={() => navigate('/user/login', { replace: true })}>前往登录</Button>
          </Space>
        }
      />,
    );
  }

  if (status.initialized) {
    return shell(
      <>
        <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>
          SETUP / 系统初始化向导
        </div>
        <Result
          status="success"
          title="系统已完成初始化"
          subTitle={`当前站点：${status.siteName || DEFAULT_BRAND_NAME}${status.version ? `（v${status.version}）` : ''}`}
          extra={
            <Button type="primary" onClick={() => navigate('/user/login', { replace: true })}>
              前往登录
            </Button>
          }
        />
      </>,
    );
  }

  return shell(
    <>
      <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>
        SETUP / 系统初始化向导
      </div>
      <h1 className="bp-title" style={{ fontSize: 18, margin: '8px 0 10px' }}>
        首次部署初始化
      </h1>
      <hr className="bp-dim" style={{ margin: '0 0 20px' }} />

      <Steps
          current={step}
          size="small"
          style={{ marginBottom: 24 }}
          items={[{ title: '站点信息' }, { title: '管理员安全' }, { title: '确认提交' }]}
        />

        <Form form={form} layout="vertical" requiredMark={false}>
          <div style={{ display: step === 0 ? 'block' : 'none' }}>
            <Form.Item name="siteName" label="站点名称" rules={[{ required: true, message: '请输入站点名称' }]}>
              <Input placeholder={`例如：${DEFAULT_BRAND_NAME}`} maxLength={40} />
            </Form.Item>
            <Form.Item name="description" label="站点简介">
              <Input.TextArea rows={3} placeholder="选填：用于登录页与分享海报展示" maxLength={120} />
            </Form.Item>
            <Space size={24} wrap>
              <Form.Item name="registerEnabled" label="开放用户注册" valuePropName="checked">
                <Switch />
              </Form.Item>
              <Form.Item name="captchaEnabled" label="登录滑块验证" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Space>
          </div>

          <div style={{ display: step === 1 ? 'block' : 'none' }}>
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              title="请修改默认管理员（admin）初始密码"
            />
            <Form.Item
              name="adminPassword"
              label="管理员新密码"
              rules={[
                { required: true, message: '请输入新密码' },
                { min: 8, message: '密码至少 8 位' },
                {
                  validator(_, value: string) {
                    if (value === '123456') return Promise.reject(new Error('不能继续使用默认密码 123456'));
                    return Promise.resolve();
                  },
                },
              ]}
            >
              <Input.Password placeholder="至少 8 位，勿使用 123456" autoComplete="new-password" />
            </Form.Item>
            <Form.Item
              name="confirmPassword"
              label="确认新密码"
              dependencies={['adminPassword']}
              rules={[
                { required: true, message: '请再次输入新密码' },
                ({ getFieldValue }) => ({
                  validator(_, value: string) {
                    if (!value || getFieldValue('adminPassword') === value) return Promise.resolve();
                    return Promise.reject(new Error('两次输入的密码不一致'));
                  },
                }),
              ]}
            >
              <Input.Password placeholder="再次输入新密码" autoComplete="new-password" />
            </Form.Item>
          </div>

          <div style={{ display: step === 2 ? 'block' : 'none' }}>
            <Descriptions size="small" column={1} bordered style={{ marginBottom: 16 }}>
              <Descriptions.Item label="站点名称">{watchedSiteName || DEFAULT_BRAND_NAME}</Descriptions.Item>
              <Descriptions.Item label="站点简介">{watchedDesc || '未填写'}</Descriptions.Item>
              <Descriptions.Item label="开放用户注册">{watchedRegister === false ? '关闭' : '开启'}</Descriptions.Item>
              <Descriptions.Item label="登录滑块验证">{watchedCaptcha ? '开启' : '关闭'}</Descriptions.Item>
              <Descriptions.Item label="管理员账号">admin（已设置新密码）</Descriptions.Item>
            </Descriptions>
            <Alert
              type="warning"
              showIcon
              title="提交后将永久锁定初始化向导"
              description="后续如需修改站点名称或重置密码，请登录后前往「系统管理 → 系统设置」或「个人中心」。"
            />
          </div>
        </Form>

        <div style={{ marginTop: 24, display: 'flex', justifyContent: 'space-between' }}>
          <Button disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            上一步
          </Button>
          <Space>
            {step < 2 ? (
              <Button type="primary" onClick={() => void handleNext()}>
                下一步
              </Button>
            ) : (
              <Button type="primary" loading={submitting} onClick={() => void handleSubmit()}>
                完成初始化
              </Button>
            )}
          </Space>
        </div>
    </>,
  );
}
