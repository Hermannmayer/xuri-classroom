import { appMessage as message } from '../../utils/antdFeedback';
import { copyText as copyToClipboard } from '../../utils/clipboard';
/** 系统设置中的第三方登录配置面板：管理微信、企业微信、钉钉、QQ、飞书的接入凭证、配置教程与平台直达链接 */
import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Checkbox, Collapse, Form, Input, Space, Spin, Switch, Tag } from 'antd';
import { BookOutlined, CheckCircleOutlined, CopyOutlined, ExportOutlined, LinkOutlined, SaveOutlined } from '@ant-design/icons';
import { getOAuthSetting, saveOAuthSetting, testOAuthSetting, type OAuthSettingRequest, type OAuthSettingView } from '../../api/oauth';
import { OAUTH_CHANNEL_GUIDES, type OAuthChannelGuide } from './oauthGuides';
import ActionGuard from '../../extensions/ActionGuard';

interface OAuthSettingPanelProps {
  canUpdate: boolean;
}

/** 管理员配置微信、企业微信、钉钉、QQ、飞书 OAuth 凭证 */
export default function OAuthSettingPanel({ canUpdate }: OAuthSettingPanelProps) {
  const [form] = Form.useForm<OAuthSettingRequest>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [view, setView] = useState<OAuthSettingView>();
  const publicBaseUrl = Form.useWatch('publicBaseUrl', form);

  useEffect(() => {
    let alive = true;
    getOAuthSetting()
      .then((res) => {
        if (!alive) return;
        setView(res);
        setForbidden(false);
        setLoadError(undefined);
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
      .catch((e: unknown) => {
        if (!alive) return;
        const err = e as { status?: number; message?: string };
        if (err?.status === 403 || /403|无权限|禁止|Access is denied/i.test(err?.message || '')) {
          setForbidden(true);
        } else {
          setLoadError(err?.message || '加载第三方登录配置失败');
        }
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [form]);

  const normalizedBase = (publicBaseUrl || '').trim().replace(/\/+$/, '');
  const callbackHost = useMemo(() => {
    if (!normalizedBase) return '';
    try {
      return new URL(normalizedBase).host;
    } catch {
      return '';
    }
  }, [normalizedBase]);

  const copyText = async (text: string, label: string) => {
    if (!text) {
      message.warning('请先填写系统外部访问地址');
      return;
    }
    if (await copyToClipboard(text)) {
      message.success(`${label}已复制`);
    } else {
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

  if (loadError) {
    return <Alert type="error" showIcon title="加载第三方登录配置失败" description={loadError} />;
  }

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await testOAuthSetting(form.getFieldsValue());
      if (res.ok) {
        message.success(res.message || '回调地址与已启用渠道凭证校验通过');
      } else {
        message.warning(res.message || '部分配置未通过校验');
      }
    } catch (e) {
      message.error((e as Error).message || '校验失败');
    } finally {
      setTesting(false);
    }
  };

  const renderGuideBox = (guide: OAuthChannelGuide) => {
    const callbackUrl = normalizedBase ? `${normalizedBase}/api/public/oauth/callback/${guide.callbackChannel}` : '';
    return (
      <div
        style={{
          border: '1px solid var(--bp-line)',
          background: 'var(--bp-panel-soft)',
          padding: 12,
          marginBottom: 14,
          borderRadius: 6,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
          <Tag color="blue" style={{ marginInlineEnd: 0 }}>
            {guide.requirement}
          </Tag>
          <Space size={8} wrap>
            <Button
              size="small"
              type="primary"
              ghost
              icon={<ExportOutlined />}
              href={guide.consoleUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              前往{guide.consoleLabel}
            </Button>
            <Button
              size="small"
              icon={<BookOutlined />}
              href={guide.docUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              官方文档
            </Button>
          </Space>
        </div>

        <ol style={{ margin: '0 0 10px 18px', padding: 0, fontSize: 12, lineHeight: 1.75 }}>
          {guide.steps.map((step, idx) => (
            <li key={idx}>{step}</li>
          ))}
        </ol>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--bp-text-soft)' }}>回调地址：</span>
            <code>{callbackUrl || '请先填写上方外部访问地址'}</code>
            <Button size="small" icon={<CopyOutlined />} onClick={() => void copyText(callbackUrl, '回调地址')}>
              复制
            </Button>
          </div>
          {guide.domainOnly && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--bp-text-soft)' }}>授权回调域：</span>
              <code>{callbackHost || '请先填写上方外部访问地址'}</code>
              <Button size="small" icon={<CopyOutlined />} onClick={() => void copyText(callbackHost, '授权回调域')}>
                复制域名
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <Form form={form} layout="vertical" requiredMark={false}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 8,
          marginBottom: 16,
        }}
      >
        {[
          ['1', '填写本系统外部访问地址'],
          ['2', '点击下方按钮直达开放平台建应用'],
          ['3', '回填 AppID/Secret 并开启保存'],
        ].map(([no, text]) => (
          <div key={no} style={{ border: '1px solid var(--bp-line)', padding: '8px 10px', background: 'var(--bp-panel-soft)' }}>
            <span className="bp-tag" style={{ marginRight: 8 }}>
              {no}
            </span>
            <span style={{ fontSize: 12 }}>{text}</span>
          </div>
        ))}
      </div>

      <Form.Item
        label="系统外部访问地址"
        extra="必须以 http:// 或 https:// 开头（例如 https://exam.example.com），不要带路径或末尾斜杠"
      >
        <Space.Compact style={{ width: '100%' }}>
          <Form.Item name="publicBaseUrl" noStyle>
            <Input placeholder="https://exam.example.com" />
          </Form.Item>
          <Button
            icon={<LinkOutlined />}
            onClick={() => form.setFieldValue('publicBaseUrl', window.location.origin)}
          >
            填入当前地址
          </Button>
        </Space.Compact>
      </Form.Item>

      <Collapse
        size="small"
        items={OAUTH_CHANNEL_GUIDES.map((guide) => {
          const itemView = view?.[guide.key];
          const enabled = Boolean(itemView?.enabled);
          const secretOk = Boolean(itemView?.secretConfigured);
          const isWecom = guide.key === 'wecom';
          return {
            key: guide.key,
            label: (
              <Space size={8}>
                <span>{guide.label}</span>
                {enabled ? <Tag color="success">已启用</Tag> : <Tag>未启用</Tag>}
                {secretOk && <Tag color="processing">已配密钥</Tag>}
              </Space>
            ),
            children: (
              <>
                {renderGuideBox(guide)}
                <Form.Item name={[guide.key, 'enabled']} label="启用通道" valuePropName="checked">
                  <Switch checkedChildren="开启" unCheckedChildren="关闭" />
                </Form.Item>
                {isWecom ? (
                  <>
                    <Form.Item name={['wecom', 'corpId']} label="企业 ID (CorpID)">
                      <Input placeholder="填写企业微信 CorpID" />
                    </Form.Item>
                    <Form.Item name={['wecom', 'agentId']} label="应用 ID (AgentID)">
                      <Input placeholder="填写自建应用 AgentID" />
                    </Form.Item>
                    <Form.Item
                      name={['wecom', 'secret']}
                      label="应用 Secret"
                      extra={secretOk ? '已配置，留空则保持原密钥不变' : '尚未配置'}
                    >
                      <Input.Password
                        placeholder={secretOk ? '留空保持不变' : '填写自建应用 Secret'}
                        autoComplete="new-password"
                      />
                    </Form.Item>
                  </>
                ) : (
                  <>
                    <Form.Item name={[guide.key, 'appId']} label={guide.idLabel}>
                      <Input placeholder={`填写 ${guide.idLabel}`} />
                    </Form.Item>
                    <Form.Item
                      name={[guide.key, 'appSecret']}
                      label={guide.secretLabel}
                      extra={secretOk ? '已配置，留空则保持原密钥不变' : '尚未配置'}
                    >
                      <Input.Password
                        placeholder={secretOk ? '留空保持不变' : `填写 ${guide.secretLabel}`}
                        autoComplete="new-password"
                      />
                    </Form.Item>
                  </>
                )}
                {secretOk && (
                  <Form.Item name={[guide.key, 'clearSecret']} valuePropName="checked">
                    <Checkbox>清除已保存的密钥</Checkbox>
                  </Form.Item>
                )}
              </>
            ),
          };
        })}
      />

      {canUpdate && (
        <div style={{ marginTop: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <ActionGuard action="system.setting" tip="演示环境已锁定第三方登录配置，正式部署可自由修改">
            <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={() => void handleSave()}>
              保存第三方登录配置
            </Button>
          </ActionGuard>
          <ActionGuard action="system.setting" tip="演示环境已锁定第三方登录连通性测试">
            <Button icon={<CheckCircleOutlined />} loading={testing} onClick={() => void handleTest()}>
              校验配置连通性
            </Button>
          </ActionGuard>
        </div>
      )}
    </Form>
  );
}
