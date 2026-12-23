import { appMessage as message } from '../../../utils/antdFeedback';
/**
 * 系统设置「AI」页签：模型状态、今日用量、供应商与密钥配置、模型目录、限额与 API/MCP 令牌。
 */
import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Collapse, Form, Input, InputNumber, Select, Spin, Switch } from 'antd';
import { get, getAiModels, post } from '../../../api';
import { notifyApiError } from '../../../api/request';
import ExtensionSlot from '../../../extensions/ExtensionSlot';
import ActionGuard from '../../../extensions/ActionGuard';
import { getAiStatus, getAiUsageToday, type AiStatus, type AiUsageToday } from '../../../api/ai';
import { can, loadAuthorities } from '../../../auth/permissions';
import { PERMISSION_CODES } from '../../../auth/permission-codes';
import { formatTokens, limitText } from '../../../components/AiAssistant/format';
import AiCapabilityGuide from '../../../features/ai-guide/AiGuide';
import McpGuide from '../../../features/ai-guide/McpGuide';
import AiModelCatalog, { type ModelMeta } from '../AiModelCatalog';
import { AI_PROVIDERS, findAiProvider } from '../aiProviders';
import ApiTokenPanel from '../ApiTokenPanel';
import { SaveBar, type SettingTabProps } from './settingShared';

interface AiSetting {
  enabled?: boolean;
  provider?: string;
  displayName?: string;
  baseUrl?: string;
  apiKey?: string;
  models?: string[];
  modelMeta?: Record<string, ModelMeta>;
  defaultModel?: string;
  prompt?: string;
  dailyTokenLimit?: number;
  perUserDailyLimit?: number;
  maxChatTurns?: number;
  maxTurnChars?: number;
  rateLimitPerMinute?: number;
}

export default function SettingAiTab({ canUpdate, onDirtyChange }: SettingTabProps) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelFetchError, setModelFetchError] = useState<string>();
  const [models, setModels] = useState<string[]>([]);
  const [modelMeta, setModelMeta] = useState<Record<string, ModelMeta>>({});
  const [authorities, setAuthorities] = useState<string[]>([]);
  const [aiStatus, setAiStatus] = useState<AiStatus>();
  const [usage, setUsage] = useState<AiUsageToday>();
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState<string>();

  const defaultModel = Form.useWatch<string | undefined>('defaultModel', form);
  const providerId = Form.useWatch<string | undefined>('provider', form);
  const aiEnabled = Form.useWatch<boolean | undefined>('aiEnabled', form);
  const currentProvider = findAiProvider(providerId);
  const canAiUse = can(authorities, PERMISSION_CODES.aiUse);

  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
  }, []);

  const loadAiOverview = useCallback(async () => {
    if (!canAiUse) return;
    setUsageLoading(true);
    try {
      await Promise.all([
        getAiStatus()
          .then(setAiStatus)
          .catch(() => setAiStatus(undefined)),
        getAiUsageToday()
          .then((today) => {
            setUsage(today);
            setUsageError(undefined);
          })
          .catch((e: Error) => {
            setUsage(undefined);
            setUsageError(e.message);
          }),
      ]);
    } finally {
      setUsageLoading(false);
    }
  }, [canAiUse]);

  useEffect(() => {
    void loadAiOverview();
  }, [loadAiOverview]);

  useEffect(() => {
    let alive = true;
    get<AiSetting>('/api/system/aiSetting')
      .then((ai) => {
        if (!alive) return;
        form.setFieldsValue({
          aiEnabled: Boolean(ai?.enabled),
          provider: ai?.provider,
          displayName: ai?.displayName,
          baseUrl: ai?.baseUrl,
          apiKey: ai?.apiKey,
          defaultModel: ai?.defaultModel,
          prompt: ai?.prompt,
          dailyTokenLimit: ai?.dailyTokenLimit ?? 2000000,
          perUserDailyLimit: ai?.perUserDailyLimit ?? 200000,
          maxChatTurns: ai?.maxChatTurns ?? 20,
          maxTurnChars: ai?.maxTurnChars ?? 4000,
          rateLimitPerMinute: ai?.rateLimitPerMinute ?? 10,
          studentAiEnabled: Boolean((ai as { studentAiEnabled?: boolean } | undefined)?.studentAiEnabled),
          studentDailyLimit: (ai as { studentDailyLimit?: number } | undefined)?.studentDailyLimit ?? 20,
        });
        const loadedModels = [...(ai?.models ?? [])];
        if (ai?.defaultModel && !loadedModels.includes(ai.defaultModel)) loadedModels.push(ai.defaultModel);
        setModels(loadedModels);
        setModelMeta(ai?.modelMeta ?? {});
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

  const fetchModels = async () => {
    setFetchingModels(true);
    setModelFetchError(undefined);
    try {
      const baseUrl = String(form.getFieldValue('baseUrl') ?? '').trim();
      const apiKey = String(form.getFieldValue('apiKey') ?? '').trim();
      const result = await getAiModels({ baseUrl: baseUrl || undefined, apiKey: apiKey || undefined });
      const merged = Array.from(new Set([...models, ...(result.models ?? [])]));
      setModels(merged);
      if (!form.getFieldValue('defaultModel') && merged.length > 0) {
        form.setFieldValue('defaultModel', merged[0]);
      }
      onDirtyChange(true);
      message.success(`已获取 ${result.count} 个模型（当前共 ${merged.length} 个），记得点下面的「保存」`);
    } catch (e) {
      const error = (e as Error).message;
      setModelFetchError(error);
      notifyApiError(e);
    } finally {
      setFetchingModels(false);
    }
  };

  const save = async () => {
    let v: Record<string, unknown>;
    try {
      v = await form.validateFields();
    } catch {
      return;
    }
    const baseUrl = String(v.baseUrl ?? '').trim();
    if (v.aiEnabled && !baseUrl) {
      message.error('开启 AI 需要填写 Base URL');
      return;
    }
    setSaving(true);
    try {
      await post('/api/system/update', {
        aiSetting: {
          enabled: Boolean(v.aiEnabled),
          provider: v.provider,
          displayName: v.displayName,
          baseUrl,
          apiKey: v.apiKey,
          models,
          modelMeta,
          defaultModel: v.defaultModel,
          prompt: v.prompt,
          dailyTokenLimit: Number(v.dailyTokenLimit ?? 0),
          perUserDailyLimit: Number(v.perUserDailyLimit ?? 0),
          maxChatTurns: Number(v.maxChatTurns ?? 20),
          maxTurnChars: Number(v.maxTurnChars ?? 4000),
          rateLimitPerMinute: Number(v.rateLimitPerMinute ?? 10),
          studentAiEnabled: Boolean(v.studentAiEnabled),
          studentDailyLimit: Number(v.studentDailyLimit ?? 20),
        },
      });
      form.setFieldValue('apiKey', '');
      onDirtyChange(false);
      message.success('AI 设置已保存');
      await loadAiOverview();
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

  const usageLine = usage
    ? `我 ${formatTokens(usage.userTokens)} / ${limitText(usage.userLimit)} · 全站 ${formatTokens(usage.dailyTokens)} / ${limitText(usage.dailyLimit)}`
    : usageError
      ? `读取失败：${usageError}`
      : '读取中…';

  return (
    <>
      <div className="bp-card" style={{ padding: 12, marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, letterSpacing: '0.16em', color: 'var(--bp-text-soft)' }}>模型状态</span>
          <ExtensionSlot name="setting.section.badge" slotProps={{ section: 'ai' }} />
          <span style={{ fontSize: 12 }}>
            {!canAiUse
              ? '当前账号没有 ai:use 权限，读不到状态'
              : aiStatus === undefined
                ? '读取中…'
                : aiStatus.ready
                  ? `已就绪${aiStatus.model ? `（${aiStatus.model}）` : ''}`
                  : '未就绪'}
          </span>
          <span style={{ flex: 1 }} />
          <Button size="small" loading={usageLoading} onClick={() => void loadAiOverview()}>
            刷新
          </Button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, letterSpacing: '0.16em', color: 'var(--bp-text-soft)' }}>今日用量</span>
          <span style={{ fontSize: 12 }}>{canAiUse ? usageLine : '未开通 ai:use'}</span>
          <span style={{ fontSize: 11, color: 'var(--bp-hint)' }}>
            按自然日零点重置；超了次日自动恢复，调额在下面「限额」里
          </span>
        </div>
        {canAiUse && aiStatus && !aiStatus.ready && (
          <Alert
            type="warning"
            showIcon
            title={`AI 还没配好${aiStatus.reason ? `：${aiStatus.reason}` : ''}`}
            description="按顺序补齐：① API Base URL ② API Key ③ 模型列表里至少一个模型名并选出默认模型 ④ 打开「启用 AI」⑤ 点本页「保存」。保存后点「刷新」会变成「已就绪」。"
          />
        )}
        {!aiEnabled && canAiUse && (
          <div style={{ fontSize: 11, color: 'var(--bp-hint)' }}>
            总开关当前是关闭的：右下角的 AI 助手按钮不会出现，各页面里的 AI 入口也不可用。
          </div>
        )}
      </div>

      <Form
        form={form}
        layout="vertical"
        size="small"
        requiredMark={false}
        disabled={!canUpdate}
        onValuesChange={() => onDirtyChange(true)}
      >
        <Form.Item name="aiEnabled" label="启用 AI" valuePropName="checked" extra="关闭后所有 AI 能力不可用">
          <Switch checkedChildren="启用" unCheckedChildren="停用" />
        </Form.Item>
        <Form.Item
          name="provider"
          label="供应商"
          extra="选择后自动填入 Base URL；手动改地址会自动切回「自定义」"
        >
          <Select
            options={AI_PROVIDERS.map((item) => ({ value: item.id, label: item.name }))}
            onChange={(value) => {
              const provider = findAiProvider(value);
              const next: Record<string, unknown> = {
                provider: value,
                displayName: provider?.name,
                baseUrl: provider?.custom ? form.getFieldValue('baseUrl') : provider?.baseUrl,
              };
              if (provider?.defaultModel && !form.getFieldValue('defaultModel')) {
                next.defaultModel = provider.defaultModel;
              }
              form.setFieldsValue(next);
            }}
          />
        </Form.Item>
        <Form.Item name="apiKey" label="API Key" extra="出于安全考虑服务端不回显；留空表示保持原值">
          <Input.Password placeholder="留空表示不修改" autoComplete="new-password" />
        </Form.Item>

        <Collapse
          ghost
          size="small"
          items={[
            {
              key: 'custom',
              label: '自定义设置',
              children: (
                <>
                  <Form.Item name="displayName" label="显示名称">
                    <Input placeholder="例如 DeepSeek" />
                  </Form.Item>
                  <Form.Item
                    name="baseUrl"
                    label="API 地址"
                    extra="OpenAI 兼容地址，例如 https://api.openai.com/v1"
                  >
                    <Input
                      placeholder="https://api.openai.com/v1"
                      allowClear
                      onChange={() => {
                        if (form.getFieldValue('provider') !== 'custom') {
                          form.setFieldValue('provider', 'custom');
                        }
                      }}
                    />
                  </Form.Item>
                  <Form.Item label="API 协议" extra="当前仅支持 OpenAI Chat Completions">
                    <Input value="OpenAI Chat Completions" disabled />
                  </Form.Item>
                  <Form.Item label="重试策略" extra="当前固定：超时 / 网络 / 5xx / 429 重试，4xx 直接报错">
                    <Input value="默认（仅临时错误）" disabled />
                  </Form.Item>
                </>
              ),
            },
          ]}
        />

        <Form.Item
          label="模型目录"
          extra="自动获取只返回模型 ID；每行「能力」可设置上下文窗口、最大输出和输入类型（文本/图片）"
        >
          <AiModelCatalog
            models={models}
            modelMeta={modelMeta}
            defaultModel={defaultModel}
            onChange={(nextModels, nextMeta) => {
              setModels(nextModels);
              setModelMeta(nextMeta);
              onDirtyChange(true);
            }}
            onDefaultModelChange={(value) => {
              form.setFieldValue('defaultModel', value);
              onDirtyChange(true);
            }}
            onFetch={() => void fetchModels()}
            fetching={fetchingModels}
            canFetch={currentProvider?.supportsModelList !== false}
            fetchHint={
              currentProvider?.supportsModelList === false
                ? '该供应商没有稳定的 /models 端点，请手动添加模型 ID'
                : undefined
            }
          />
        </Form.Item>
        {modelFetchError ? (
          <Alert type="error" showIcon style={{ marginBottom: 12 }} title="获取模型列表失败" description={modelFetchError} />
        ) : null}
        <Form.Item name="defaultModel" label="默认模型">
          <Select
            allowClear
            showSearch
            placeholder="从模型目录中选择"
            options={models.map((m) => ({ value: m, label: modelMeta[m]?.displayName || m }))}
          />
        </Form.Item>
        <Form.Item name="prompt" label="系统提示词" extra="作为 AI 对话的系统角色内容，选填">
          <Input.TextArea autoSize={{ minRows: 3, maxRows: 8 }} placeholder="选填" />
        </Form.Item>

        <hr className="bp-dim" style={{ margin: '4px 0 14px' }} />
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 14, lineHeight: 1.75 }}>
          限额按自然日零点重置。批改 / 组卷 / 题库体检这类后台任务会一次调用很多次模型，
          <strong>靠每日 token 限额兜底，不受每分钟限流约束</strong>
          ——否则一次批改 30 份卷子会把自己限死。
        </div>
        <Form.Item
          name="dailyTokenLimit"
          label="全站每日 token 上限"
          rules={[{ required: true, message: '0 表示不限' }]}
          extra="默认 2000000（200 万），上限 1 亿；0 表示不限。"
        >
          <InputNumber min={0} max={100000000} step={100000} suffix="tokens" style={{ width: 240 }} />
        </Form.Item>
        <Form.Item
          name="perUserDailyLimit"
          label="单用户每日 token 上限"
          rules={[{ required: true, message: '0 表示不限' }]}
          extra="默认 200000（20 万）；0 表示不限。"
        >
          <InputNumber min={0} max={100000000} step={10000} suffix="tokens" style={{ width: 240 }} />
        </Form.Item>
        <Form.Item
          name="maxChatTurns"
          label="一次对话最多几条历史"
          rules={[{ required: true, message: '请填写 2~100 之间的整数' }]}
          extra="默认 20，范围 2~100。"
        >
          <InputNumber min={2} max={100} suffix="条" style={{ width: 200 }} />
        </Form.Item>
        <Form.Item
          name="maxTurnChars"
          label="单条消息最多多少字"
          rules={[{ required: true, message: '请填写 200~20000 之间的整数' }]}
          extra="默认 4000，范围 200~20000。"
        >
          <InputNumber min={200} max={20000} step={100} suffix="字" style={{ width: 200 }} />
        </Form.Item>
        <Form.Item
          name="rateLimitPerMinute"
          label="每分钟最多调用几次"
          rules={[{ required: true, message: '请填写 1~600 之间的整数' }]}
          extra="默认 10，范围 1~600。"
        >
          <InputNumber min={1} max={600} suffix="次/分钟" style={{ width: 200 }} />
        </Form.Item>
        <hr className="bp-dim" style={{ margin: '12px 0 14px' }} />
        <Form.Item
          name="studentAiEnabled"
          label="开放学员端 AI 伴学（错题讲解 / 本节问答）"
          valuePropName="checked"
          extra="关闭时学员端不显示任何 AI 入口；开启后同题错解与本节要点自动缓存复用，大幅降低 Token 消耗"
        >
          <Switch checkedChildren="开启" unCheckedChildren="关闭" />
        </Form.Item>
        <Form.Item
          name="studentDailyLimit"
          label="单学员每日提问次数上限"
          extra="默认 20，范围 1~200 次/天"
        >
          <InputNumber min={1} max={200} suffix="次/天" style={{ width: 200 }} />
        </Form.Item>
        {canUpdate && (
          <ActionGuard action="system.setting" tip="演示环境已锁定 AI 配置修改，正式部署可自由接入大模型">
            <SaveBar loading={saving} onSave={() => void save()} />
          </ActionGuard>
        )}
      </Form>

      <hr className="bp-dim" style={{ margin: '4px 0 16px' }} />
      <div style={{ fontSize: 11, letterSpacing: '0.16em', color: 'var(--bp-text-soft)', marginBottom: 8 }}>使用说明</div>
      <AiCapabilityGuide authorities={authorities} />

      <hr className="bp-dim" style={{ margin: '16px 0 12px' }} />
      <div style={{ fontSize: 11, letterSpacing: '0.16em', color: 'var(--bp-text-soft)', marginBottom: 8 }}>
        MCP / API 令牌
      </div>
      <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 12, lineHeight: 1.75 }}>
        给外部 AI 客户端（Claude Desktop、Cursor 等）用的访问令牌。签发后它可以你的身份读写本站，权限与当前账号一致，不用了就撤销。
      </div>
      <ApiTokenPanel canManage={canUpdate} />
      <hr className="bp-dim" style={{ margin: '18px 0 12px' }} />
      <McpGuide canManageToken={canUpdate} canOpenSettings />
    </>
  );
}
