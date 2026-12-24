import { appMessage as message } from '../../../utils/antdFeedback';
/**
 * 系统设置「系统与更新」页签：版本检查、在线下载安装、更新源配置、数据库结构升级与诊断日志导出。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Form, Input, InputNumber, Progress, Spin, Switch, Tag } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import { download, get, getSystem, post } from '../../../api';
import RichTextContent from '../../../components/RichTextContent';
import { formatRichOrMarkdownHtml } from '../../../utils/markdown';
import { can, loadAuthorities } from '../../../auth/permissions';
import { PERMISSION_CODES } from '../../../auth/permission-codes';
import { isAdminRole } from '../../../auth/roles';
import { formatBytes, SaveBar, type SettingTabProps } from './settingShared';
import { useFeatureFlags } from '../../../contexts/FeatureFlagContext';
import { OssLinksRow } from '../../../components/AdminOssModal';
import { OSS_META, shouldShowOssAttribution } from '../../../config/ossMeta';
import ExtensionSlot from '../../../extensions/ExtensionSlot';
import { ExtensionRegistry } from '../../../extensions/registry';

interface UpdateAsset {
  file?: string;
  url?: string;
  size?: number;
  sha256?: string;
}

interface UpdateCheckInfo {
  currentVersion?: string;
  latestVersion?: string;
  hasUpdate?: boolean;
  enabled?: boolean;
  notes?: string;
  downloadUrl?: string;
  error?: string;
  channel?: string;
  checkedAt?: number;
  assets?: Record<string, UpdateAsset>;
}

interface UpdateDownloadStatus {
  phase?: string;
  version?: string;
  downloadedBytes?: number;
  totalBytes?: number;
  percent?: number;
  bytesPerSecond?: number;
  source?: string;
  verified?: boolean;
  attempt?: number;
  maxAttempts?: number;
  error?: string;
}

interface UpdateDownloadItem {
  version: string;
  size?: number;
  downloadedAt?: number;
}

export default function SettingSystemTab({ canUpdate, onDirtyChange }: SettingTabProps) {
  const [form] = Form.useForm();
  const { flags, loaded: flagsLoaded } = useFeatureFlags();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [authorities, setAuthorities] = useState<string[]>([]);
  const [currentVersion, setCurrentVersion] = useState<string>();
  const [serverUpdateCheckEnabled, setServerUpdateCheckEnabled] = useState(true);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckInfo>();
  const [updateLoading, setUpdateLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState<UpdateDownloadStatus>();
  const [downloadHistory, setDownloadHistory] = useState<UpdateDownloadItem[]>([]);
  const [applying, setApplying] = useState(false);
  const [autoApplyAfterDownload, setAutoApplyAfterDownload] = useState(false);
  const [pendingInfo, setPendingInfo] = useState<{ pending?: boolean; version?: string; size?: number; canApply?: boolean }>();
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [exportingDiag, setExportingDiag] = useState(false);
  const [upgradingSchema, setUpgradingSchema] = useState(false);
  const [schemaInfo, setSchemaInfo] = useState<{
    version?: string;
    webBuild?: string;
    schemaVersion?: string;
    schemaStatus?: string;
    schemaAppVersion?: string;
    schemaMessage?: string;
  }>();

  const applyTimerRef = useRef<number | null>(null);
  const canSeeNotice = can(authorities, PERMISSION_CODES.noticeList);
  const canExportDiag = isAdminRole(authorities) || can(authorities, PERMISSION_CODES.systemLogList);

  const localAppVersion = document.querySelector<HTMLMetaElement>('meta[name="app-version"]')?.content || '';
  const localAppBuild = document.querySelector<HTMLMetaElement>('meta[name="app-build"]')?.content || '';
  const frontendStale = Boolean(schemaInfo?.webBuild && localAppBuild && schemaInfo.webBuild !== localAppBuild);
  const hasCustomUpdateSlot = ExtensionRegistry.getSlotComponents('setting.system.update').length > 0;

  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
    return () => {
      if (applyTimerRef.current !== null) {
        window.clearInterval(applyTimerRef.current);
        applyTimerRef.current = null;
      }
    };
  }, []);

  const loadPendingUpdate = useCallback(async () => {
    try {
      const res = await get<{ pending?: boolean; version?: string; size?: number; canApply?: boolean }>('/api/system/update/pending');
      setPendingInfo(res);
    } catch {
      // ignore
    }
  }, []);

  const loadDownloadStatus = useCallback(async () => {
    try {
      const res = await get<UpdateDownloadStatus>('/api/system/update/download/status');
      setDownloadStatus(res);
    } catch {
      // ignore
    }
  }, []);

  const loadDownloadHistory = useCallback(async () => {
    try {
      const res = await get<{ items?: UpdateDownloadItem[] }>('/api/system/update/downloads');
      setDownloadHistory(res.items ?? []);
    } catch {
      // ignore
    }
  }, []);

  const loadUpdateInfo = useCallback(async () => {
    setUpdateLoading(true);
    try {
      const res = await get<UpdateCheckInfo>('/api/system/update/check');
      setUpdateInfo(res);
    } catch {
      // ignore
    } finally {
      setUpdateLoading(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      getSystem().then((sys) => {
        if (!alive) return;
        const enabled = sys?.updateCheckEnabled !== false;
        setServerUpdateCheckEnabled(enabled);
        setCurrentVersion(sys?.version);
        form.setFieldsValue({
          updateCheckEnabled: sys?.setting?.updateCheckEnabled !== false,
          updateGithubRepo: sys?.setting?.updateGithubRepo,
          updateApiBase: sys?.setting?.updateApiBase,
          updateManifestUrl: sys?.setting?.updateManifestUrl,
          updateDownloadMirrors: sys?.setting?.updateDownloadMirrors,
          updateCheckIntervalHours: sys?.setting?.updateCheckIntervalHours ?? 24,
        });
        onDirtyChange(false);
        if (enabled && !hasCustomUpdateSlot) {
          void loadPendingUpdate();
          void loadUpdateInfo();
          void loadDownloadStatus();
          void loadDownloadHistory();
        }
      }),
      get<typeof schemaInfo>('/api/system/version').then((v) => {
        if (alive) setSchemaInfo(v);
      }).catch(() => undefined),
    ])
      .catch((e: Error) => {
        if (alive) message.error(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [form, onDirtyChange, hasCustomUpdateSlot, loadPendingUpdate, loadUpdateInfo, loadDownloadStatus, loadDownloadHistory]);

  const applyUpdateNow = useCallback(async () => {
    setApplying(true);
    const before = currentVersion;
    try {
      await post('/api/system/update/apply', {});
      message.success('更新包已替换，服务正在重启');
      if (applyTimerRef.current !== null) window.clearInterval(applyTimerRef.current);
      let tries = 0;
      applyTimerRef.current = window.setInterval(async () => {
        tries += 1;
        try {
          const res = await get<{ version?: string }>('/api/system/version');
          if (res.version && res.version !== before) {
            if (applyTimerRef.current !== null) window.clearInterval(applyTimerRef.current);
            applyTimerRef.current = null;
            window.location.reload();
            return;
          }
        } catch {
          // 重启期间请求失败是正常的
        }
        if (tries >= 30) {
          if (applyTimerRef.current !== null) window.clearInterval(applyTimerRef.current);
          applyTimerRef.current = null;
          setApplying(false);
          message.warning('服务还没有恢复，请稍后手动刷新');
        }
      }, 2000);
    } catch (e) {
      setApplying(false);
      message.error((e as Error).message);
    }
  }, [currentVersion]);

  const runningDownload = Boolean(
    downloadStatus?.phase && ['downloading', 'retrying', 'verifying'].includes(downloadStatus.phase),
  );

  useEffect(() => {
    if (hasCustomUpdateSlot || !runningDownload) return;
    const timer = window.setInterval(async () => {
      try {
        const next = await get<UpdateDownloadStatus>('/api/system/update/download/status');
        setDownloadStatus(next);
        if (next.phase === 'done') {
          message.success('更新包下载并校验完成');
          void loadDownloadHistory();
          const pending = await get<{ pending?: boolean; canApply?: boolean }>('/api/system/update/pending');
          setPendingInfo(pending);
          if (autoApplyAfterDownload && pending.canApply) {
            void applyUpdateNow();
          }
          setAutoApplyAfterDownload(false);
        } else if (next.phase === 'failed') {
          setAutoApplyAfterDownload(false);
        }
      } catch {
        // 轮询失败下一轮继续
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasCustomUpdateSlot, runningDownload, autoApplyAfterDownload, loadDownloadHistory, applyUpdateNow]);

  const checkUpdateNow = async () => {
    setCheckingUpdate(true);
    try {
      const res = await get<UpdateCheckInfo>('/api/system/update/check', { force: true });
      setUpdateInfo(res);
      if (res.error) message.error(res.error);
      else if (res.hasUpdate) message.info(`发现新版本 v${res.latestVersion}`);
      else message.success('当前已是最新版本');
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const startDownload = async () => {
    setDownloading(true);
    setAutoApplyAfterDownload(true);
    try {
      const res = await post<UpdateDownloadStatus>('/api/system/update/download', {});
      setDownloadStatus(res);
    } catch {
      // request.ts 已提示
    } finally {
      setDownloading(false);
    }
  };

  const removeDownload = async (version: string) => {
    try {
      await post('/api/system/update/downloads/delete', { version });
      await loadDownloadHistory();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const clearDownloadHistory = async () => {
    try {
      await post('/api/system/update/downloads/clear', {});
      await loadDownloadHistory();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const forceReloadFrontend = async () => {
    try {
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((key) => window.caches.delete(key)));
      }
    } catch {
      // ignore
    }
    const url = new URL(window.location.href);
    url.searchParams.set('_r', String(Date.now()));
    window.location.replace(url.toString());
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
          updateCheckEnabled: Boolean(v.updateCheckEnabled),
          updateGithubRepo: String(v.updateGithubRepo ?? '').trim(),
          updateApiBase: String(v.updateApiBase ?? '').trim(),
          updateManifestUrl: String(v.updateManifestUrl ?? '').trim(),
          updateDownloadMirrors: String(v.updateDownloadMirrors ?? '').trim(),
          updateCheckIntervalHours: Number(v.updateCheckIntervalHours ?? 24),
        },
      });
      try {
        localStorage.removeItem('sk-update-last-check');
      } catch {
        // ignore
      }
      onDirtyChange(false);
      message.success('系统更新配置已保存');
      void loadUpdateInfo();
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
      {hasCustomUpdateSlot ? (
        <ExtensionSlot
          name="setting.system.update"
          slotProps={{
            currentVersion,
            localAppVersion,
            frontendStale,
            onReloadFrontend: () => window.location.reload(),
            onForceReloadFrontend: () => void forceReloadFrontend(),
          }}
        />
      ) : (
        <>
      <Card
        className="bp-corners bp-card"
        style={{ marginBottom: 16 }}
        title={<span className="bp-title" style={{ fontSize: 12 }}>UPDATE / 更新</span>}
        extra={<Tag>{updateInfo?.channel === 'nightly' ? '尝鲜版' : '正式版'}</Tag>}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
            gap: 8,
            marginBottom: 12,
          }}
        >
          {[
            { label: '当前版本', value: currentVersion || '—' },
            { label: '前端版本', value: localAppVersion || '—' },
            { label: '最新版本', value: updateInfo?.latestVersion || '—' },
            { label: '更新源', value: updateInfo == null ? '读取中' : updateInfo.enabled === false ? '未配置' : '已配置' },
            { label: '上次检查', value: updateInfo?.checkedAt ? dayjs(updateInfo.checkedAt).format('MM-DD HH:mm') : '—' },
            { label: '待安装', value: pendingInfo?.pending ? `v${pendingInfo.version || '?'}` : '无' },
          ].map((item) => (
            <div key={item.label} style={{ border: '1px solid var(--bp-line-soft)', padding: '5px 8px' }}>
              <div style={{ fontSize: 10, color: 'var(--bp-text-soft)' }}>{item.label}</div>
              <div style={{ fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{item.value}</div>
            </div>
          ))}
        </div>

        {frontendStale && (
          <div style={{ fontSize: 11, color: 'var(--bp-orange)', marginBottom: 12 }}>
            当前页面加载的前端包与后端版本不一致，请强制刷新；刷新后仍提示说明前端资源没有随升级一起更新。
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
          <Button size="small" onClick={() => window.location.reload()}>
            重新加载前端
          </Button>
          <Button size="small" onClick={() => void forceReloadFrontend()}>
            强制重载（清缓存）
          </Button>
          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
            页面提示前端版本过期时点这里；强制重载会清掉本机缓存再打开。
          </span>
        </div>

        {serverUpdateCheckEnabled ? (
          <>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <Button loading={checkingUpdate} onClick={() => void checkUpdateNow()}>
            立即检查
          </Button>
          {Boolean(updateInfo?.hasUpdate && updateInfo?.assets?.jar) && (
            <Button
              type="primary"
              loading={downloading || runningDownload}
              disabled={runningDownload}
              onClick={() => void startDownload()}
            >
              {runningDownload ? '正在下载…' : `一键更新到 v${updateInfo?.latestVersion || ''}`}
            </Button>
          )}
          {Boolean(pendingInfo?.pending && pendingInfo?.canApply) && (
            <Button type="primary" loading={applying} onClick={() => void applyUpdateNow()}>
              安装并重启
            </Button>
          )}
          {updateInfo?.downloadUrl && (
            <Button onClick={() => window.open(updateInfo.downloadUrl, '_blank', 'noopener')}>打开下载页</Button>
          )}
          <Button
            onClick={() => {
              void loadPendingUpdate();
              void loadDownloadStatus();
              void loadDownloadHistory();
            }}
          >
            刷新状态
          </Button>
        </div>

        {downloadStatus && (runningDownload || downloadStatus.phase === 'failed' || downloadStatus.phase === 'done') ? (
          <div style={{ marginBottom: 12 }}>
            <Progress
              percent={downloadStatus.percent && downloadStatus.percent >= 0 ? downloadStatus.percent : 0}
              status={downloadStatus.phase === 'failed' ? 'exception' : downloadStatus.phase === 'done' ? 'success' : 'active'}
            />
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', lineHeight: 1.7 }}>
              {downloadStatus.phase === 'done'
                ? `已下载 v${downloadStatus.version || ''}${downloadStatus.verified ? '，sha256 校验通过' : '，该 Release 未提供 sha256'}`
                : downloadStatus.phase === 'failed'
                  ? `下载失败：${downloadStatus.error || '未知错误'}`
                  : `${formatBytes(downloadStatus.downloadedBytes)} / ${formatBytes(downloadStatus.totalBytes)} · ${formatBytes(downloadStatus.bytesPerSecond)}/s · 第 ${downloadStatus.attempt || 1}/${downloadStatus.maxAttempts || 3} 次${downloadStatus.source ? ` · 线路：${downloadStatus.source}` : ''}`}
            </div>
            {runningDownload && downloadStatus.error && (
              <div style={{ fontSize: 11, color: 'var(--bp-orange)', lineHeight: 1.6 }}>
                上一线路失败（{downloadStatus.error}），正在切换线路重试…
              </div>
            )}
          </div>
        ) : null}

        {updateInfo?.error ? (
          <Alert
            type="error"
            showIcon
            title="检查失败"
            description={`${updateInfo.error}。如果是 GitHub 访问不通，可以配置 UPDATE_DOWNLOAD_MIRRORS，或直接填「自建更新清单」地址。`}
          />
        ) : updateInfo == null ? (
          updateLoading ? (
            <Alert type="info" showIcon title="正在读取检查状态…" />
          ) : (
            <Alert type="info" showIcon title="还没有检查过" description="点「立即检查」读取远端版本信息。" />
          )
        ) : updateInfo.enabled === false ? (
          <Alert
            type="warning"
            showIcon
            title="没有配置更新源"
            description="填下面的「GitHub 仓库」或「自建更新清单」，再点「立即检查」。"
          />
        ) : updateInfo.hasUpdate && !updateInfo.assets?.jar ? (
          <Alert
            type="warning"
            showIcon
            title={`发现新版本 v${updateInfo.latestVersion}，但这个 Release 不能一键更新`}
            description="Release 里没有 update.json（或里面缺 jar 包），只能用「打开下载页」手动换包。"
          />
        ) : updateInfo.hasUpdate ? (
          <Alert
            type="info"
            showIcon
            title={`发现新版本 v${updateInfo.latestVersion}`}
            description={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {updateInfo.notes?.trim() ? (
                  <RichTextContent
                    html={formatRichOrMarkdownHtml(updateInfo.notes)}
                    className="rich-text-content sk-update-notes"
                    style={{ fontSize: 12, lineHeight: 1.65, maxHeight: 240, overflowY: 'auto' }}
                  />
                ) : (
                  <span>有新版本可用，可点击上方「一键更新」自动下载并校验安装。</span>
                )}
                {canSeeNotice && (
                  <div>
                    <Button size="small" onClick={() => navigate('/notice')}>
                      去公告中心查看详情
                    </Button>
                  </div>
                )}
              </div>
            }
          />
        ) : (
          <Alert type="success" showIcon title="已是最新版本" />
        )}

        {pendingInfo?.pending && (
          <Alert
            type={pendingInfo.canApply ? 'warning' : 'info'}
            showIcon
            style={{ marginTop: 12 }}
            title={`已下载 v${pendingInfo.version || '?'}，可以安装`}
            description={
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span>
                  {pendingInfo.canApply
                    ? '点「安装并重启」会备份旧包、替换并重启服务，约 30 秒。'
                    : '当前部署没有开启应用内安装；需要先用带更新器的发布包升级一次。'}
                </span>
                {pendingInfo.canApply && (
                  <Button type="primary" loading={applying} onClick={() => void applyUpdateNow()}>
                    安装并重启
                  </Button>
                )}
              </div>
            }
          />
        )}
          </>
        ) : (
          <Alert type="info" showIcon title="当前部署版本已关闭在线更新检查" style={{ marginTop: 12 }} />
        )}
      </Card>

      {serverUpdateCheckEnabled && (
      <Form
        form={form}
        layout="vertical"
        size="small"
        requiredMark={false}
        disabled={!canUpdate}
        onValuesChange={() => onDirtyChange(true)}
      >
        <Form.Item
          name="updateCheckEnabled"
          label="自动检查"
          valuePropName="checked"
          extra="管理员登录后按间隔检查一次，只写一条系统更新公告，不执行升级"
        >
          <Switch checkedChildren="开启" unCheckedChildren="关闭" />
        </Form.Item>
        <Form.Item name="updateGithubRepo" label="GitHub 仓库" extra="owner/repo；留空则用环境变量 update.github-repo">
          <Input placeholder="owner/repo" allowClear />
        </Form.Item>
        <Form.Item name="updateApiBase" label="GitHub API 前缀" extra="默认 https://api.github.com；国内可填兼容镜像">
          <Input placeholder="https://api.github.com" allowClear />
        </Form.Item>
        <Form.Item
          name="updateManifestUrl"
          label="自建更新清单（可选）"
          extra="填了优先于 GitHub；JSON 字段：version、notes、url、publishedAt"
        >
          <Input placeholder="https://.../update.json" allowClear />
        </Form.Item>
        <Form.Item
          name="updateDownloadMirrors"
          label="下载加速镜像（可选）"
          extra="多个地址用逗号或换行分隔（如 https://gh-proxy.com/{url}）；留空使用内置 6 条镜像 + GitHub 直连，填 none 仅直连"
        >
          <Input.TextArea
            autoSize={{ minRows: 2, maxRows: 4 }}
            placeholder="https://gh-proxy.com/{url}, https://hk.gh-proxy.com/{url}"
            allowClear
          />
        </Form.Item>
        <Form.Item name="updateCheckIntervalHours" label="检查间隔" extra="1–168 小时；默认 24 小时">
          <InputNumber min={1} max={168} suffix="小时" style={{ width: 200 }} />
        </Form.Item>

        <Card
          size="small"
          className="bp-card"
          title={<span className="bp-title" style={{ fontSize: 12 }}>下载记录</span>}
          extra={
            downloadHistory.length > 0 ? (
              <Button size="small" danger onClick={() => void clearDownloadHistory()}>
                清空
              </Button>
            ) : null
          }
          style={{ marginBottom: 16 }}
        >
          {downloadHistory.length === 0 ? (
            <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>还没有下载记录</span>
          ) : (
            downloadHistory.map((item) => (
              <div
                key={item.version}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '7px 0',
                  borderBottom: '1px solid var(--bp-line-soft)',
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13 }}>v{item.version}</div>
                  <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
                    {formatBytes(item.size)} · {item.downloadedAt ? dayjs(item.downloadedAt).format('MM-DD HH:mm') : '—'}
                  </div>
                </div>
                <Button size="small" onClick={() => void removeDownload(item.version)}>
                  删除
                </Button>
              </div>
            ))
          )}
        </Card>

        {canUpdate && <SaveBar loading={saving} onSave={() => void save()} />}
      </Form>
      )}
        </>
      )}

      <hr className="bp-dim" style={{ margin: '18px 0 12px' }} />
      <div data-setting-key="system-schema" className="bp-card" style={{ padding: 12, marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 11, letterSpacing: '0.16em', color: 'var(--bp-text-soft)' }}>数据库结构</div>
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', lineHeight: 1.75 }}>
          程序版本 {schemaInfo?.version || currentVersion || '—'} · 库结构版本 {schemaInfo?.schemaVersion || '—'} ·{' '}
          {schemaInfo?.schemaStatus === 'OK'
            ? '已是最新'
            : schemaInfo?.schemaStatus === 'UPGRADED'
              ? '刚刚完成升级'
              : schemaInfo?.schemaStatus === 'AHEAD'
                ? '库结构比程序新（回滚过程序）'
                : schemaInfo?.schemaStatus === 'DISABLED'
                  ? '自动升级已关闭'
                  : '未知'}
        </div>
        {schemaInfo?.schemaMessage ? (
          <div style={{ fontSize: 11, color: 'var(--bp-hint)' }}>{schemaInfo.schemaMessage}</div>
        ) : null}
        {canUpdate && (
          <div>
            <Button
              size="small"
              loading={upgradingSchema}
              onClick={async () => {
                setUpgradingSchema(true);
                try {
                  const result = await post<{ appliedScripts?: string[] }>('/api/system/schema/upgrade');
                  const applied = result?.appliedScripts?.length ?? 0;
                  message.success(applied ? `已执行 ${applied} 个升级脚本` : '数据库结构已是最新');
                  setSchemaInfo(await get('/api/system/version'));
                } catch (e) {
                  message.error((e as Error).message);
                } finally {
                  setUpgradingSchema(false);
                }
              }}
            >
              检查并升级数据库结构
            </Button>
          </div>
        )}
      </div>

      <hr className="bp-dim" style={{ margin: '18px 0 12px' }} />
      <div data-setting-key="system-diagnostics" className="bp-card" style={{ padding: 12, marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 11, letterSpacing: '0.16em', color: 'var(--bp-text-soft)' }}>诊断日志</div>
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', lineHeight: 1.75 }}>
          遇到问题（报错、白屏、批改结果不对）时，先在这里下载诊断日志，连同截图一起发给管理员
          {__XURI_OSS_ATTRIBUTION__ && shouldShowOssAttribution(flagsLoaded, flags.pro) ? '或附带提交到官方开源仓库 Issue' : ''}。压缩包里只有运行日志和环境信息，不含答卷内容和密码。
        </div>
        {canExportDiag && (
          <div>
            <Button
              size="small"
              icon={<DownloadOutlined />}
              loading={exportingDiag}
              onClick={async () => {
                setExportingDiag(true);
                try {
                  await download('/api/system/logs/export', { days: 7 }, '诊断日志.zip');
                  message.success('诊断日志已开始下载，发给管理员即可');
                } catch (e) {
                  message.error((e as Error).message);
                } finally {
                  setExportingDiag(false);
                }
              }}
            >
              导出诊断日志
            </Button>
          </div>
        )}
      </div>

      {__XURI_OSS_ATTRIBUTION__ && canUpdate && shouldShowOssAttribution(flagsLoaded, flags.pro) && (
        <>
          <hr className="bp-dim" style={{ margin: '18px 0 12px' }} />
          <div className="bp-card" style={{ padding: 12, marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 11, letterSpacing: '0.16em', color: 'var(--bp-text-soft)' }}>关于与开源仓库</div>
            <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', lineHeight: 1.75 }}>
              <strong>{OSS_META.projectName}</strong> 由 <strong>{OSS_META.author}</strong> 开源维护（{OSS_META.license} 协议），
              此区域仅系统管理员可见。如项目对你的教学或考试部署有帮助，欢迎前往 GitHub / Gitee 点个 Star 支持持续更新；交流 QQ 群：{OSS_META.qqGroup}。
            </div>
            <OssLinksRow />
          </div>
        </>
      )}
    </>
  );
}
