/** 系统设置中的第三方登录配置面板：管理微信、企业微信、钉钉、QQ、飞书的接入凭证与回调地址 */
import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Collapse, Form, Input, message, Spin, Switch, Tag } from 'antd';
import { CopyOutlined, SaveOutlined } from '@ant-design/icons';
import { getOAuthSetting, saveOAuthSetting, type OAuthSettingRequest, type OAuthSettingView } from '../../api/oauth';

interface OAuthSettingPanelProps {
  canUpdate: boolean;
}

const STANDARD_PROVIDERS = [
  { key: 'wechatWeb', label: '微信网站应用（PC 扫码）', callback: 'wechat-web', idLabel: 'AppID', secretLabel: 'AppSecret' },
  { key: 'wechatOfficial', label: '微信公众号（微信内打开）', callback: 'wechat-official', idLabel: 'AppID', secretLabel: 'AppSecret' },
  { key: 'dingtalk', label: '钉钉登录', callback: 'dingtalk', idLabel: 'Client ID (AppKey)', secretLabel: 'Client Secret' },
  { key: 'qq', label: 'QQ 互联', callback: 'qq', idLabel: 'AppID', secretLabel: 'AppKey' },
  { key: 'feishu', label: '飞书登录', callback: 'feishu', idLabel: 'App ID', secretLabel: 'App Secret' },
] as const;

/** 管理员配置微信、企业微信、钉钉、QQ、飞书 OAuth 凭证 */
export default function OAuthSettingPanel({ canUpdate }: OAuthSettingPanelProps) {
  const [form] = Form.useForm<OAuthSettingRequest>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [view, setView] = useState<OAuthSettingView>();
  const publicBaseUrl = Form.useWatch('publicBaseUrl', form);

  useEffect(() => {
    let alive = true;
    getOAuthSetting()
      .then((res) => {
        if (!alive) return;
        setView(res);
        form.setFieldsValue({
          publicBaseUrl: res?.publicBaseUrl || '',
          wechatWeb: { enabled: Boolean(res?.wechatWeb?.enabled), appId: res?.wechatWeb?.appId || '' },
          wechatOfficial: { enabled: Boolean(res?.wechatOfficial?.enabled), appId: res?.wechatOfficial?.appId || '' },
          wecom: {
            enabled: Boolean(res?.wecom?.enabled),
            corpId: res?.wecom?.corpId || '',
            agentId: res?.wecom?.agentId || '',
          },
          dingtalk: { enabled: Boolean(res?.dingtalk?.enabled), appId: res?.dingtalk?.appId || '' },
          qq: { enabled: Boolean(res?.qq?.enabled), appId: res?.qq?.appId || '' },
          feishu: { enabled: Boolean(res?.feishu?.enabled), appId: res?.feishu?.appId || '' },
        });
      })
      .catch(() => {
        if (alive) setForbidden(true);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [form]);

  const normalizedBase = (publicBaseUrl || '').trim().replace(/\/+$/, '');

  const copyCallback = async (channel: string) => {
    if (!normalizedBase) {
      message.warning('请先填写系统外部访问地址');
      return;
    }
    try {
      await navigator.clipboard.writeText(`${normalizedBase}/api/public/oauth/callback/${channel}`);
      message.success('回调地址已复制');
    } catch {
      message.error('复制失败，请手动复制');
    }
  };

  const handleSave = async () => {
    let values: OAuthSettingRequest;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    setSaving(true);
    try {
      await saveOAuthSetting(values);
      const latest = await getOAuthSetting();
      setView(latest);
      form.setFieldsValue({
        publicBaseUrl: latest?.publicBaseUrl || '',
        wechatWeb: { enabled: Boolean(latest?.wechatWeb?.enabled), appId: latest?.wechatWeb?.appId || '', appSecret: '', clearSecret: false },
        wechatOfficial: { enabled: Boolean(latest?.wechatOfficial?.enabled), appId: latest?.wechatOfficial?.appId || '', appSecret: '', clearSecret: false },
        wecom: { enabled: Boolean(latest?.wecom?.enabled), corpId: latest?.wecom?.corpId || '', agentId: latest?.wecom?.agentId || '', secret: '', clearSecret: false },
        dingtalk: { enabled: Boolean(latest?.dingtalk?.enabled), appId: latest?.dingtalk?.appId || '', appSecret: '', clearSecret: false },
        qq: { enabled: Boolean(latest?.qq?.enabled), appId: latest?.qq?.appId || '', appSecret: '', clearSecret: false },
        feishu: { enabled: Boolean(latest?.feishu?.enabled), appId: latest?.feishu?.appId || '', appSecret: '', clearSecret: false },
      });
      message.success('第三方登录配置已保存');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: 24, textAlign: 'center' }}>
        <Spin size="small" />
      </div>
    );
  }

  if (forbidden) {
    return (
      <Alert
        type="info"
        showIcon
        title="仅系统管理员可配置第三方登录凭证"
        description="如需接入微信、企业微信、钉钉、QQ 或飞书登录，请联系管理员账号配置。"
      />
    );
  }

  const callbackBox = (channel: string) => (
    <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>回调地址：</span>
      <code style={{ fontSize: 12 }}>
        {normalizedBase ? `${normalizedBase}/api/public/oauth/callback/${channel}` : '请先填写上方外部访问地址'}
      </code>
      <Button size="small" icon={<CopyOutlined />} onClick={() => void copyCallback(channel)}>
        复制
      </Button>
    </div>
  );

  return (
    <Form form={form} layout="vertical" requiredMark={false}>
      <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 12 }}>
        配置国内第三方登录平台（微信、企业微信、钉钉、QQ、飞书）的回调域名与应用密钥。开启且填写完整后，登录页与个人中心会自动出现对应入口。
      </div>

      <Form.Item
        name="publicBaseUrl"
        label="系统外部访问地址"
        extra="必须以 http:// 或 https:// 开头（例如 https://exam.example.com），不要带路径或末尾斜杠"
      >
        <Input placeholder="https://exam.example.com" />
      </Form.Item>

      <Collapse
        size="small"
        items={[
          ...STANDARD_PROVIDERS.map((item) => {
            const secretOk = Boolean(view?.[item.key]?.secretConfigured);
            const enabled = Boolean(view?.[item.key]?.enabled);
            return {
              key: item.key,
              label: (
                <span>
                  {item.label}{' '}
                  {enabled ? <Tag color="success">已启用</Tag> : <Tag>未启用</Tag>}
                </span>
              ),
              children: (
                <>
                  {callbackBox(item.callback)}
                  <Form.Item name={[item.key, 'enabled']} label="启用通道" valuePropName="checked">
                    <Switch checkedChildren="开启" unCheckedChildren="关闭" />
                  </Form.Item>
                  <Form.Item name={[item.key, 'appId']} label={item.idLabel}>
                    <Input placeholder={`填写 ${item.idLabel}`} />
                  </Form.Item>
                  <Form.Item
                    name={[item.key, 'appSecret']}
                    label={item.secretLabel}
                    extra={secretOk ? '已配置，留空则保持原密钥不变' : '尚未配置'}
                  >
                    <Input.Password placeholder={secretOk ? '留空保持不变' : `填写 ${item.secretLabel}`} autoComplete="new-password" />
                  </Form.Item>
                  {secretOk && (
                    <Form.Item name={[item.key, 'clearSecret']} valuePropName="checked">
                      <Checkbox>清除已保存的密钥</Checkbox>
                    </Form.Item>
                  )}
                </>
              ),
            };
          }),
          {
            key: 'wecom',
            label: (
              <span>
                企业微信（扫码 / 企微内免登）{' '}
                {view?.wecom?.enabled ? <Tag color="success">已启用</Tag> : <Tag>未启用</Tag>}
              </span>
            ),
            children: (
              <>
                {callbackBox('wecom')}
                <Form.Item name={['wecom', 'enabled']} label="启用通道" valuePropName="checked">
                  <Switch checkedChildren="开启" unCheckedChildren="关闭" />
                </Form.Item>
                <Form.Item name={['wecom', 'corpId']} label="企业 ID (CorpID)">
                  <Input placeholder="填写企业微信 CorpID" />
                </Form.Item>
                <Form.Item name={['wecom', 'agentId']} label="应用 ID (AgentID)">
                  <Input placeholder="填写自建应用 AgentID" />
                </Form.Item>
                <Form.Item
                  name={['wecom', 'secret']}
                  label="应用 Secret"
                  extra={view?.wecom?.secretConfigured ? '已配置，留空则保持原密钥不变' : '尚未配置'}
                >
                  <Input.Password
                    placeholder={view?.wecom?.secretConfigured ? '留空保持不变' : '填写自建应用 Secret'}
                    autoComplete="new-password"
                  />
                </Form.Item>
                {view?.wecom?.secretConfigured && (
                  <Form.Item name={['wecom', 'clearSecret']} valuePropName="checked">
                    <Checkbox>清除已保存的密钥</Checkbox>
                  </Form.Item>
                )}
              </>
            ),
          },
        ]}
      />

      {canUpdate && (
        <div style={{ marginTop: 14 }}>
          <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={() => void handleSave()}>
            保存第三方登录配置
          </Button>
        </div>
      )}
    </Form>
  );
}
