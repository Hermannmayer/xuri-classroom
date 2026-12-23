import { appMessage as message } from '../../utils/antdFeedback';
// 文件页的「存储与限制」抽屉：上半是空间占用（只看不删），下半是三档上传策略（个人/老师/课程）
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Empty, Form, InputNumber, Progress, Select, Spin, Switch, Table, Tabs } from 'antd';
import { get, post } from '../../api/request';

interface StatRow {
  key?: string;
  name?: string;
  bytes: number;
  count: number;
}

interface SceneRow {
  key?: string;
  name?: string;
  usedBytes: number;
  count: number;
  quotaBytes: number;
  maxFileSizeMb?: number | null;
}

interface StorageStat {
  totalBytes: number;
  fileCount: number;
  trashBytes: number;
  trashCount: number;
  trashRetentionDays: number;
  byOrigin: StatRow[];
  byFolder: StatRow[];
  byScene: SceneRow[];
}

interface PolicyRule {
  maxFileSizeMb?: number | null;
  quotaMb?: number | null;
  allowedTypes?: string[] | null;
}

interface ImagePolicy {
  enabled?: boolean;
  maxWidth?: number;
  quality?: number;
  skipBelowKb?: number;
  keepOriginal?: boolean;
}

interface FilePolicy {
  globalMaxFileSizeMb?: number | null;
  publicMaxFileSizeMb?: number | null;
  personal?: PolicyRule;
  teacher?: PolicyRule;
  course?: PolicyRule;
  imagePolicy?: ImagePolicy;
}

export interface StoragePolicyPanelProps {
  defaultTab?: 'policy' | 'usage';
  canUpdate?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}

export function formatBytes(bytes?: number) {
  const size = Number(bytes) || 0;
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB';
  return (size / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

function folderName(row: StatRow) {
  if (!row.key) return '未分类';
  return row.name || '目录 ' + String(row.key).slice(-6);
}

const SCENE_META: { key: 'personal' | 'teacher' | 'course'; title: string; hint: string }[] = [
  { key: 'personal', title: '个人 / 学员', hint: '学员与匿名答题上传走的档位' },
  { key: 'teacher', title: '老师', hint: '老师与管理员上传走的档位；管理员本身不受限制' },
  { key: 'course', title: '课程', hint: '课程资料、课件与视频走的档位' },
];

/** 存储占用面板：总量、回收站、按来源、按目录 */
function StorageUsage() {
  const [loading, setLoading] = useState(false);
  const [stat, setStat] = useState<StorageStat>();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    get<StorageStat>('/api/file/storage')
      .then((data) => {
        if (!cancelled) setStat(data || undefined);
      })
      .catch((e: Error) => {
        if (!cancelled) message.error(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const total = Number(stat?.totalBytes) || 0;
  const origins = useMemo(() => stat?.byOrigin || [], [stat]);
  const folders = useMemo(() => stat?.byFolder || [], [stat]);
  const scenes = useMemo(() => stat?.byScene || [], [stat]);

  return (
    <Spin spinning={loading}>
      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 24, fontWeight: 700 }}>{formatBytes(total)}</div>
          <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>总占用 · {stat?.fileCount ?? 0} 个文件</div>
        </div>
        <div>
          <div style={{ fontSize: 24, fontWeight: 700 }}>{formatBytes(stat?.trashBytes)}</div>
          <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
            回收站 · {stat?.trashCount ?? 0} 个，保留 {stat?.trashRetentionDays ?? 30} 天
          </div>
        </div>
      </div>

      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>各档位配额</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 18 }}>
        {scenes.map((row) => {
          const quota = Number(row.quotaBytes) || 0;
          const used = Number(row.usedBytes) || 0;
          const percent = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
          return (
            <div key={row.key}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                <span>{row.name}</span>
                <span style={{ color: 'var(--bp-text-soft)' }}>
                  {formatBytes(used)} / {quota > 0 ? formatBytes(quota) : '不限制'}
                  {row.maxFileSizeMb ? ` · 单文件 ${row.maxFileSizeMb}MB` : ''}
                </span>
              </div>
              <Progress percent={percent} size="small" showInfo={false} strokeColor="var(--xuri-color-accent)" />
            </div>
          );
        })}
      </div>

      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>按来源</div>
      {origins.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无数据" />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 18 }}>
          {origins.map((row) => {
            const percent = total > 0 ? Math.round((Number(row.bytes) / total) * 100) : 0;
            return (
              <div key={row.key || row.name}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                  <span>{row.name || row.key || '其他'}</span>
                  <span style={{ color: 'var(--bp-text-soft)' }}>
                    {formatBytes(row.bytes)} · {row.count} 个
                  </span>
                </div>
                <Progress percent={percent} size="small" showInfo={false} strokeColor="var(--xuri-color-accent)" />
              </div>
            );
          })}
        </div>
      )}

      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>按目录（前 20）</div>
      <Table<StatRow>
        size="small"
        rowKey={(row) => String(row.key || row.name)}
        dataSource={folders}
        pagination={false}
        columns={[
          { title: '目录', dataIndex: 'key', render: (_value, row) => folderName(row) },
          { title: '占用', dataIndex: 'bytes', width: 120, render: (value: number) => formatBytes(value) },
          { title: '文件数', dataIndex: 'count', width: 90 },
        ]}
      />
    </Spin>
  );
}

/** 上传策略面板：全局上限 + 三档规则 + 图片处理策略 */
function UploadPolicy({ canUpdate = true, onDirtyChange }: { canUpdate?: boolean; onDirtyChange?: (dirty: boolean) => void }) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    get<FilePolicy>('/api/file/policy')
      .then((data) => {
        form.setFieldsValue(data || {});
        onDirtyChange?.(false);
      })
      .catch((e: Error) => message.error(e.message))
      .finally(() => setLoading(false));
  }, [form, onDirtyChange]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      await post('/api/file/policy', values);
      onDirtyChange?.(false);
      message.success('已保存，新规则对下一次上传生效');
      load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Spin spinning={loading}>
      <Form
        form={form}
        layout="vertical"
        size="small"
        disabled={!canUpdate}
        onValuesChange={() => onDirtyChange?.(true)}
      >
        <div
          data-setting-key="storage-global-limit"
          style={{
            border: '1px solid var(--bp-line-soft)',
            borderRadius: 6,
            padding: 12,
            marginBottom: 12,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 600 }}>全站通用上传上限</div>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 8 }}>
            管理员受整站上限约束；各档位留空时沿用此处默认值（默认 2048 MB，不再被写死在 200 MB）。
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Form.Item
              name="globalMaxFileSizeMb"
              label="整站单文件上限 (MB)"
              style={{ marginBottom: 0, minWidth: 180 }}
            >
              <InputNumber min={10} max={5120} placeholder="默认 2048" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="publicMaxFileSizeMb"
              label="公开 / 匿名答题附件上限 (MB)"
              style={{ marginBottom: 0, minWidth: 200 }}
            >
              <InputNumber min={1} max={500} placeholder="默认 20" style={{ width: '100%' }} />
            </Form.Item>
          </div>
        </div>
        <div data-setting-key="storage-scene-policy">
        {SCENE_META.map((scene) => (
          <div
            key={scene.key}
            style={{
              border: '1px solid var(--bp-line-soft)',
              borderRadius: 6,
              padding: 12,
              marginBottom: 12,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 600 }}>{scene.title}</div>
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 8 }}>{scene.hint}</div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Form.Item
                name={[scene.key, 'maxFileSizeMb']}
                label="单文件上限 (MB)"
                style={{ marginBottom: 0, minWidth: 150 }}
              >
                <InputNumber min={1} max={5120} placeholder="沿用整站默认" style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item name={[scene.key, 'quotaMb']} label="总配额 (MB)" style={{ marginBottom: 0, minWidth: 150 }}>
                <InputNumber min={1} max={1048576} placeholder="不限制" style={{ width: '100%' }} />
              </Form.Item>
            </div>
            <Form.Item
              name={[scene.key, 'allowedTypes']}
              label="允许的扩展名（留空沿用全局白名单）"
              style={{ marginBottom: 0, marginTop: 8 }}
            >
              <Select mode="tags" placeholder="如 pdf, docx, mp4" tokenSeparators={[',', ' ']} />
            </Form.Item>
          </div>
        ))}
        </div>
        <div
          data-setting-key="storage-image-policy"
          style={{
            border: '1px solid var(--bp-line-soft)',
            borderRadius: 6,
            padding: 12,
            marginBottom: 12,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 600 }}>图片处理策略（整站通用）</div>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 8 }}>
            自动对上传图片执行等比缩放与质量压缩；GIF/SVG 与透明 PNG 会保留特性不被破坏。
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
            <Form.Item name={['imagePolicy', 'enabled']} label="启用自动压缩" valuePropName="checked" style={{ marginBottom: 0 }}>
              <Switch />
            </Form.Item>
            <Form.Item name={['imagePolicy', 'keepOriginal']} label="原样存储（跳过缩放与重编码）" valuePropName="checked" style={{ marginBottom: 0 }}>
              <Switch />
            </Form.Item>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Form.Item name={['imagePolicy', 'maxWidth']} label="最大宽度 (px)" style={{ marginBottom: 0, minWidth: 140 }}>
              <InputNumber min={320} max={8192} placeholder="1920" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name={['imagePolicy', 'quality']} label="JPEG 质量 (0.4~1)" style={{ marginBottom: 0, minWidth: 140 }}>
              <InputNumber min={0.4} max={1} step={0.05} placeholder="0.82" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name={['imagePolicy', 'skipBelowKb']} label="小于阈值跳过 (KB)" style={{ marginBottom: 0, minWidth: 150 }}>
              <InputNumber min={0} max={10240} placeholder="100" style={{ width: '100%' }} />
            </Form.Item>
          </div>
        </div>
      </Form>
      {canUpdate && (
        <Button type="primary" onClick={() => void save()} loading={saving}>
          保存策略
        </Button>
      )}
    </Spin>
  );
}

/** 存储占用与上传策略面板：系统设置与文件管理抽屉共用 */
export default function StoragePolicyPanel({
  defaultTab = 'usage',
  canUpdate = true,
  onDirtyChange,
}: StoragePolicyPanelProps = {}) {
  return (
    <Tabs
      size="small"
      defaultActiveKey={defaultTab}
      items={[
        { key: 'policy', label: '上传限制', children: <UploadPolicy canUpdate={canUpdate} onDirtyChange={onDirtyChange} /> },
        {
          key: 'usage',
          label: '空间占用',
          children: (
            <div data-setting-key="storage-usage">
              <StorageUsage />
            </div>
          ),
        },
      ]}
    />
  );
}
