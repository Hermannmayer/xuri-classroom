import { appMessage as message } from '../../../utils/antdFeedback';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Alert, Button, Checkbox, Drawer, Empty, InputNumber, Progress, Radio, Segmented, Space, Switch, Tag } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { post } from '../../../api';
import {
  applyAiRepoAudit,
  applyAiRepoAuditAsync,
  auditAiRepo,
  getAiJob,
  type AiRepoAuditApplyResult,
  type AiRepoAuditResult,
  type AiRepoPatch,
} from '../../../api/ai';
import { useAiJobPoller } from '../../../hooks/useAiJobPoller';
















/** 处理范围：按题数 / 按比例 / 全部，不再写死档位 */
type AuditRangeMode = 'count' | 'percent' | 'all';

const DEFAULT_OPTIONS: AuditOptions = {
  duplicates: true,
  analysis: true,
  limit: 0,
  rangeMode: 'count',
  count: 40,
  percent: 50,
  skipFilled: true,
};


interface TemplateRow {
  id: string;
  chapter?: string;
  difficulty?: string;
  tag?: string[];
  template?: {
    chapter?: string;
    difficulty?: string;
    tags?: string[];
    attribute?: { examAnalysis?: string };
  };
}

type AuditOptions = {
  duplicates: boolean;
  analysis: boolean;
  /** 最终要处理的题数，0 表示不限制（全部） */
  limit: number;
  rangeMode: AuditRangeMode;
  count: number;
  percent: number;
  /** 跳过已经填好的题：选了「补解析」就跳过已有解析的，查重无法跳过 */
  skipFilled: boolean;
};

type Phase = 'idle' | 'running' | 'done' | 'failed';


type PatchKey = 'difficulty' | 'chapter' | 'tags' | 'analysis';


type FieldStatus = 'blank' | 'filled' | 'unknown';

const FIELD_LABEL: Record<PatchKey, string> = {
  difficulty: '难度',
  chapter: '章节',
  tags: '标签',
  analysis: '解析',
};


/** 把在跑的体检任务记在本地，抽屉关闭重开后能接上（key 带 repoId，一个题库一个） */
const AUDIT_JOB_KEY = 'sk-repo-audit-job:';

const DIFFICULTY_LABEL: Record<string, string> = {
  easy: '易',
  medium: '中',
  hard: '难',
};


const ISSUE_KIND_LABEL: Record<string, string> = {
  no_answer: '缺答案',
  no_score: '缺分值',
  duplicate: '疑似重复',
  difficulty: '难度异常',
  coverage: '考点覆盖',
  format: '格式问题',
  type_mix: '题型配比',
};


const DUPLICATE_SUGGEST_LABEL: Record<string, string> = {
  merge: '建议合并留一',
  review: '建议人工确认',
};

const HINT_STYLE: CSSProperties = {
  fontSize: 11,
  color: 'var(--bp-text-soft)',
  lineHeight: 1.7,
  marginTop: 4,
};

/** 建议里真有值的字段；空串 / 空数组按后端约定等于「不改」 */
function patchFields(patch: AiRepoPatch): PatchKey[] {
  const fields: PatchKey[] = [];
  if (patch.difficulty?.trim()) fields.push('difficulty');
  if (patch.chapter?.trim()) fields.push('chapter');
  if (patch.tags?.length) fields.push('tags');
  if (patch.analysis?.trim()) fields.push('analysis');
  return fields;
}

function fieldText(patch: AiRepoPatch, key: PatchKey): string {
  switch (key) {
    case 'difficulty': {
      const raw = patch.difficulty?.trim() ?? '';
      return DIFFICULTY_LABEL[raw.toLowerCase()] ?? raw;
    }
    case 'chapter':
      return patch.chapter?.trim() ?? '';
    case 'tags':
      return (patch.tags ?? []).join('、');
    default:
      return patch.analysis?.trim() ?? '';
  }
}

function fieldStatus(row: TemplateRow | undefined, key: PatchKey): FieldStatus {
  if (!row) return 'unknown';
  switch (key) {
    case 'difficulty':
      return row.difficulty || row.template?.difficulty ? 'filled' : 'blank';
    case 'chapter':
      return row.chapter || row.template?.chapter ? 'filled' : 'blank';
    case 'tags':
      return row.tag?.length || row.template?.tags?.length ? 'filled' : 'blank';
    default:
      return row.template?.attribute?.examAnalysis ? 'filled' : 'blank';
  }
}

/** 原值只用来对照，解析可能很长，只说明「原本有没有」 */
function originalText(row: TemplateRow | undefined, key: PatchKey): string {
  if (!row) return '未知';
  switch (key) {
    case 'difficulty':
      return row.difficulty || row.template?.difficulty || '空';
    case 'chapter':
      return row.chapter || row.template?.chapter || '空';
    case 'tags': {
      const tags = row.tag?.length ? row.tag : (row.template?.tags ?? []);
      return tags.length ? tags.join('、') : '空';
    }
    default:
      return row.template?.attribute?.examAnalysis ? '已有' : '空';
  }
}

/** 标签里塞长文本会把整行撑爆，只留开头几个字 */
function shorten(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) + '…' : text;
}

function percent(value?: number): string {
  const safe = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  return Math.round(safe * 100) + '%';
}

/** 默认只勾「建议字段原本都是空的」；取不到原题（unknown）也算不安全，宁可让老师自己点 */
function isSafeToPreselect(patch: AiRepoPatch, originals: Map<string, TemplateRow>): boolean {
  const keys = patchFields(patch);
  if (!patch.id || !keys.length) return false;
  const row = originals.get(patch.id);
  return keys.every((key) => fieldStatus(row, key) === 'blank');
}

/** 只带真有值的字段：这样「只采纳解析」不会顺手把难度覆盖掉 */
function toApplyPatch(patch: AiRepoPatch): AiRepoPatch {
  return {
    id: patch.id,
    difficulty: patch.difficulty?.trim() || undefined,
    chapter: patch.chapter?.trim() || undefined,
    tags: patch.tags?.length ? patch.tags : undefined,
    analysis: patch.analysis?.trim() || undefined,
  };
}

/** 按 ID 批量取建议题目的原始字段（消除最多 6 页硬上限） */
async function loadOriginals(_repoId: string, ids: string[]): Promise<Map<string, TemplateRow>> {
  const found = new Map<string, TemplateRow>();
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  for (let i = 0; i < uniqueIds.length; i += 100) {
    const chunk = uniqueIds.slice(i, i + 100);
    const list = await post<TemplateRow[]>('/api/template/batchGet', { ids: chunk });
    if (Array.isArray(list)) {
      list.forEach((row) => {
        if (row?.id) found.set(row.id, row);
      });
    }
  }
  return found;
}

export interface AiRepoAuditDrawerProps {
  open: boolean;
  repoId: string;
  /** 题库总题数：按比例体检时用来换算实际题数 */
  totalQuestions?: number;
  canApply: boolean;
  onApplied: () => void;
  onClose: () => void;
}

export default function AiRepoAuditDrawer({
  open,
  repoId,
  totalQuestions = 0,
  canApply,
  onApplied,
  onClose,
}: AiRepoAuditDrawerProps) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [options, setOptions] = useState<AuditOptions>(DEFAULT_OPTIONS);
  const [jobId, setJobId] = useState<string>();
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<AiRepoAuditResult>();
  const [originals, setOriginals] = useState<Map<string, TemplateRow>>(() => new Map());
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string>();
  const [applying, setApplying] = useState(false);
  const [applyProgress, setApplyProgress] = useState<number | null>(null);

  const [updatedCount, setUpdatedCount] = useState(0);

  const [keepChoice, setKeepChoice] = useState<Record<number, string>>({});

  const runSeqRef = useRef(0);

  const runningJobRef = useRef<string | undefined>(undefined);

  const jobRepoRef = useRef<string | undefined>(undefined);

  const start = useCallback(
    async (next: AuditOptions, retryTemplateIds?: string[]) => {
      if (!repoId) return;
      // 没勾任何检查项就别调用模型，白烧 token
      if (!next.duplicates && !next.analysis) {
        message.warning('请至少勾选「查重」或「补解析」');
        return;
      }
      runSeqRef.current += 1;
      const seq = runSeqRef.current;
      runningJobRef.current = undefined;
      jobRepoRef.current = repoId;
      setPhase('running');
      setProgress(0);
      setJobId(undefined);
      setResult(undefined);
      setOriginals(new Map());
      setChecked(new Set());
      setKeepChoice({});
      setUpdatedCount(0);
      setError(undefined);
      try {
        // 范围换算：0 表示「全部」不设上限（必须传 0 而不是 undefined，
        // 否则后端会当成没传、回退成默认值）。
        const limit =
          next.rangeMode === 'all'
            ? 0
            : next.rangeMode === 'percent'
              ? Math.max(1, Math.round((next.percent / 100) * (totalQuestions || 1)))
              : next.count;
        const created = await auditAiRepo({
          repoId,
          limit: retryTemplateIds?.length ? retryTemplateIds.length : limit,
          templateIds: retryTemplateIds?.length ? retryTemplateIds : undefined,
          includeDuplicates: next.duplicates,
          includeAnalysis: next.analysis,
          skipFilled: next.skipFilled,
        });
        if (runSeqRef.current !== seq) return;
        runningJobRef.current = created.jobId;
        setJobId(created.jobId);
        window.localStorage.setItem(AUDIT_JOB_KEY + repoId, created.jobId + '|running');
      } catch (e) {
        if (runSeqRef.current !== seq) return;

        setError((e as Error).message);
        setPhase('failed');
      }
    },
    [repoId],
  );



  // 打开面板只做准备，绝不自动开跑：AI 体检会消耗 token，必须由用户点「开始体检」。
  // 只恢复上次的设置；若已有正在跑的同一题库任务，接着看进度即可。
  // 抽屉关掉会被销毁（destroyOnHidden），runningJobRef 也跟着没了，
  // 所以 jobs 还得记到 localStorage 里：重开时据此接回还在跑的那一个。
  useEffect(() => {
    if (!open || !repoId) return;
    const saved = window.localStorage.getItem(AUDIT_JOB_KEY + repoId);
    if (saved) {
      const [savedJobId, savedPhase] = saved.split('|');
      if (savedJobId && savedPhase === 'running') {
        runningJobRef.current = savedJobId;
        jobRepoRef.current = repoId;
        setJobId(savedJobId);
        setPhase('running');
        return;
      }
      if (savedJobId && savedPhase === 'done') {
        // 上次跑完了但没来得及看结果：直接把 jobId 接回来，轮询会立刻拉到结果
        jobRepoRef.current = repoId;
        setJobId(savedJobId);
        setPhase('running');
        return;
      }
    }
    setPhase('idle');
  }, [open, repoId]);


  useAiJobPoller<AiRepoAuditResult>({
    jobId,
    enabled: Boolean(open && jobId && jobRepoRef.current === repoId),
    onProgress: (pct) => setProgress(pct),
    onDone: async (data) => {
      runningJobRef.current = undefined;
      window.localStorage.setItem(AUDIT_JOB_KEY + repoId, jobId + '|done');
      const patches = (data.patches ?? []).filter((patch) => Boolean(patch?.id) && patchFields(patch).length > 0);
      const found = patches.length
        ? await loadOriginals(
            repoId,
            patches.map((patch) => patch.id as string),
          ).catch(() => new Map<string, TemplateRow>())
        : new Map<string, TemplateRow>();
      setOriginals(found);
      setResult({ ...data, patches });
      setChecked(
        canApply
          ? new Set(patches.filter((patch) => isSafeToPreselect(patch, found)).map((patch) => patch.id as string))
          : new Set(),
      );
      setPhase('done');
    },
    onFailed: (msg) => {
      runningJobRef.current = undefined;
      setError(msg);
      setPhase('failed');
    },
  });

  /** 改开关/题数就重跑：结果只对这一组设置有效，混着看会让人以为少了问题 */
  // 改设置只记下来，绝不自动开跑：体检要调模型，什么时候消耗 token 由用户点「开始体检」决定。
  const changeOptions = (patch: Partial<AuditOptions>) => {
    setOptions((prev) => ({ ...prev, ...patch }));
  };

  const patches = result?.patches ?? [];
  const issues = result?.issues ?? [];
  const duplicates = result?.duplicates ?? [];
  const picked = patches.filter((patch) => patch.id && checked.has(patch.id));

  const toggleOne = (id: string, value: boolean) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (value) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const toggleAll = (value: boolean) => {
    setChecked(value ? new Set(patches.map((patch) => patch.id as string)) : new Set());
  };

  const runApplyWithAsyncFallback = async (
    payload: { repoId: string; patches: AiRepoPatch[] },
  ): Promise<AiRepoAuditApplyResult> => {
    // 超过 30 题走后端异步任务 + 轮询，避免 400+ 题同步写库触发网关 60s 超时
    if (payload.patches.length <= 30) {
      return applyAiRepoAudit(payload);
    }
    setApplyProgress(0);
    const { jobId } = await applyAiRepoAuditAsync(payload);
    for (let i = 0; i < 600; i++) {
      await new Promise((resolve) => window.setTimeout(resolve, 1000));
      const job = await getAiJob<AiRepoAuditApplyResult>(jobId);
      if (typeof job.progress === 'number') {
        setApplyProgress(job.progress);
      }
      if (job.status === 'done') {
        return job.result ?? { updated: payload.patches.length, succeeded: payload.patches.length, failed: 0 };
      }
      if (job.status === 'failed' || job.status === 'canceled') {
        throw new Error(job.error || '批量应用建议失败，请重试');
      }
    }
    throw new Error('批量应用仍在后台运行，请稍后刷新题库查看结果');
  };

  const apply = async () => {
    if (!picked.length) {
      message.warning('先勾选要应用的建议');
      return;
    }
    setApplying(true);
    setApplyProgress(null);
    try {
      const res = await runApplyWithAsyncFallback({ repoId, patches: picked.map(toApplyPatch) });
      const updated = res?.succeeded ?? res?.updated ?? picked.length;
      const failedCount = res?.failed ?? 0;
      if (failedCount > 0) {
        const firstErr = res?.failures?.[0]?.message || res?.failures?.[0]?.reason;
        message.warning(`已更新 ${updated} 道题，${failedCount} 道失败${firstErr ? '：' + firstErr : ''}`);
      } else {
        message.success('已更新 ' + updated + ' 道题');
      }
      const failedIds = new Set((res?.failures ?? []).map((f) => f.id));
      const appliedIds = new Set(
        picked.map((patch) => patch.id as string).filter((pid) => !failedIds.has(pid)),
      );
      setResult((prev) =>
        prev ? { ...prev, patches: (prev.patches ?? []).filter((patch) => !appliedIds.has(patch.id as string)) } : prev,
      );
      setChecked(failedIds);
      setUpdatedCount((count) => count + updated);
      onApplied();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setApplying(false);
      setApplyProgress(null);
    }
  };

  const nothingFound = phase === 'done' && !issues.length && !duplicates.length && !patches.length && !updatedCount;
  const allChecked = patches.length > 0 && picked.length === patches.length;
  /** 勾选里有多少条会覆盖已有内容：底部提示一句，比让老师逐行看标签更不容易漏 */
  const overwriteCount = picked.filter((patch) =>
    patchFields(patch).some(
      (key) => fieldStatus(patch.id ? originals.get(patch.id) : undefined, key) === 'filled',
    ),
  ).length;

  const footer = (
    <Space style={{ width: '100%', justifyContent: 'space-between' }} wrap>
      <span
        style={{
          fontSize: 11,
          color: canApply && overwriteCount > 0 ? 'var(--bp-orange)' : 'var(--bp-text-soft)',
        }}
      >
        {canApply
          ? overwriteCount > 0
            ? '已选 ' + picked.length + ' 条，其中 ' + overwriteCount + ' 条会覆盖已有内容'
            : '体检不写库；勾选后点「应用选中建议」才写回题目'
          : '当前账号只能看建议，没有修改题库的权限'}
      </span>
      <Space wrap>
        <Button onClick={onClose}>关闭</Button>
        <Button
          // 未开始时是「开始体检」；跑过一次后才是「重新体检」
          icon={phase === 'idle' ? undefined : <ReloadOutlined />}
          type={phase === 'idle' ? 'primary' : 'default'}
          loading={phase === 'running'}
          // loading 的按钮仍可点击，必须显式 disabled，否则连点会反复重置任务
          disabled={phase === 'running'}
          onClick={() => void start(options)}
        >
          {phase === 'running' ? '体检中' : phase === 'idle' ? '开始体检' : '重新体检'}
        </Button>
        <Button
          type="primary"
          loading={applying}
          disabled={!canApply || picked.length === 0}
          onClick={() => void apply()}
        >
          {applying && applyProgress !== null
            ? `应用中 ${applyProgress}%`
            : `应用选中建议${picked.length ? '（' + picked.length + '）' : ''}`}
        </Button>
      </Space>
    </Space>
  );

  return (
    <Drawer
      title="AI 题库体检"
      open={open}
      onClose={onClose}
      size="min(780px, 96vw)"
      destroyOnHidden
      footer={footer}
      styles={{ body: { paddingTop: 12 } }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          查重
          <Switch size="small" checked={options.duplicates} onChange={(value) => changeOptions({ duplicates: value })} />
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          补解析
          <Switch size="small" checked={options.analysis} onChange={(value) => changeOptions({ analysis: value })} />
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          跳过已填好
          <Switch
            size="small"
            checked={options.skipFilled}
            onChange={(value) => changeOptions({ skipFilled: value })}
          />
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
        <span style={{ fontSize: 12 }}>处理范围</span>
        <Segmented<AuditRangeMode>
          size="small"
          value={options.rangeMode}
          onChange={(value) => changeOptions({ rangeMode: value })}
          options={[
            { value: 'count', label: '按题数' },
            { value: 'percent', label: '按比例' },
            { value: 'all', label: '全部' },
          ]}
        />
        {options.rangeMode === 'count' && (
          <InputNumber
            size="small"
            min={1}
            max={5000}
            style={{ width: 100 }}
            value={options.count}
            onChange={(value) => changeOptions({ count: value ?? 1 })}
            addonAfter="题"
          />
        )}
        {options.rangeMode === 'percent' && (
          <InputNumber
            size="small"
            min={1}
            max={100}
            style={{ width: 100 }}
            value={options.percent}
            onChange={(value) => changeOptions({ percent: value ?? 50 })}
            addonAfter="%"
          />
        )}
        <span style={{ fontSize: 11, color: 'var(--bp-hint)' }}>
          {options.rangeMode === 'all' ? '处理全部题目，逐题调用模型会较慢' : '按题目在上面的顺序依次处理'}
        </span>
      </div>
      <div style={{ fontSize: 11, color: 'var(--bp-hint)', margin: '8px 0 14px' }}>
        改完设置后点右下角「开始体检」才会调用模型；每题都要模型看一遍，题数越多越慢越费 token。
      </div>

      {phase === 'running' && (
        <div style={{ padding: '12px 4px 4px' }}>
          <div style={{ fontSize: 13, marginBottom: 10 }}>AI 正在逐题体检…通常 30~90 秒，可以先关掉去改别的</div>
          <Progress percent={progress} status="active" />
          <div style={{ ...HINT_STYLE, marginTop: 10 }}>
            体检只给建议，不会动题库；勾选后点「应用选中建议」才写回。
          </div>
        </div>
      )}

      {phase === 'failed' && (
        <Alert
          type="error"
          showIcon
          title="这次体检没做成"
          description={error || '体检失败，请稍后重试'}
          action={
            <Button size="small" onClick={() => void start(options)}>
              重试
            </Button>
          }
        />
      )}

      {phase === 'done' && (
        <>
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 14 }}
            title={result?.summary || '体检完成'}
            description={
              <span style={{ fontSize: 12 }}>
                本次体检 {result?.checked ?? 0} 道题
                {options.duplicates ? '' : '（未开查重）'}
                {options.analysis ? '' : '（未补解析）'}
              </span>
            }
          />

          {(result?.batchErrors?.length ?? 0) > 0 && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 14 }}
              title={`有 ${result!.batchErrors!.length} 个批次处理异常`}
              description={
                <div style={{ fontSize: 12 }}>
                  {result!.batchErrors!.slice(0, 3).map((err, i) => (
                    <div key={i}>
                      {err.batchIndex > 0 ? `第 ${err.batchIndex} 批` : '查重阶段'}
                      {err.code ? ` [${err.code}]` : ''}：{err.message}
                    </div>
                  ))}
                </div>
              }
              action={(() => {
                const retryIds = Array.from(
                  new Set((result?.batchErrors ?? []).flatMap((e) => e.templateIds ?? [])),
                );
                return retryIds.length > 0 ? (
                  <Button size="small" onClick={() => void start(options, retryIds)}>
                    重试失败批次 ({retryIds.length} 题)
                  </Button>
                ) : undefined;
              })()}
            />
          )}

          {updatedCount > 0 && (
            <Alert
              type="success"
              showIcon
              style={{ marginBottom: 14 }}
              title={'已更新 ' + updatedCount + ' 道题，题目列表已刷新'}
              description="上方摘要是应用之前的统计；想确认现在的状态，可以点「重新体检」。"
            />
          )}

          {issues.length > 0 && (
            <Section title={'确定性问题 ' + issues.length + ' 条'} hint="这些不用模型判断，按规则查出来的，改不改由你定">
              {issues.map((issue, index) => (
                <div key={index} style={{ borderTop: '1px dashed var(--bp-line)', padding: '8px 0' }}>
                  <Space size={6} wrap>
                    <Tag color={issue.severity === 'blocker' ? 'red' : 'orange'} style={{ marginInlineEnd: 0 }}>
                      {issue.severity === 'blocker' ? '必须改' : '建议改'}
                    </Tag>
                    {issue.kind && ISSUE_KIND_LABEL[issue.kind] && (
                      <Tag style={{ marginInlineEnd: 0 }}>{ISSUE_KIND_LABEL[issue.kind]}</Tag>
                    )}
                    <span style={{ fontSize: 12.5 }}>{issue.message || '（没有说明）'}</span>
                  </Space>
                  {issue.suggestion && <div style={HINT_STYLE}>建议：{issue.suggestion}</div>}
                  {issue.questionIds?.length ? (
                    <div style={HINT_STYLE}>涉及 {issue.questionIds.length} 道题</div>
                  ) : null}
                </div>
              ))}
            </Section>
          )}

          {duplicates.length > 0 && (
            <Section
              title={'疑似重复 ' + duplicates.length + ' 组'}
              hint="这里只给判断，不会合并或删除；确认重复后到题目列表页处理"
            >
              {duplicates.map((group, index) => (
                <div key={index} style={{ borderTop: '1px dashed var(--bp-line)', padding: '8px 0' }}>
                  <Space size={6} wrap style={{ marginBottom: 4 }}>
                    <Tag color="purple" style={{ marginInlineEnd: 0 }}>
                      相似度 {percent(group.similarity)}
                    </Tag>
                    {group.suggestion && (
                      <Tag style={{ marginInlineEnd: 0 }}>
                        {DUPLICATE_SUGGEST_LABEL[group.suggestion] ?? '建议人工确认'}
                      </Tag>
                    )}
                  </Space>
                  <Radio.Group
                    value={keepChoice[index]}
                    onChange={(e) => {
                      const value = e.target.value as string;
                      setKeepChoice((prev) => ({ ...prev, [index]: value }));
                    }}
                  >
                    <Space orientation="vertical" size={2}>
                      {(group.ids ?? []).map((id, itemIndex) => (
                        <Radio key={id} value={id} style={{ fontSize: 12.5 }}>
                          {shorten(group.titles?.[itemIndex] || id, 80)}
                        </Radio>
                      ))}
                    </Space>
                  </Radio.Group>
                  {group.reason && <div style={HINT_STYLE}>理由：{group.reason}</div>}
                  {keepChoice[index] && (
                    <div style={HINT_STYLE}>
                      记下保留第 {(group.ids ?? []).indexOf(keepChoice[index]) + 1} 题；真要合并请到题目列表页删除另一道。
                    </div>
                  )}
                </div>
              ))}
            </Section>
          )}

          {patches.length > 0 && (
            <Section
              title={'逐题补全建议 ' + patches.length + ' 条'}
              hint="默认只勾「原本为空」的字段；标橙的会覆盖已有内容，确认后再勾"
              extra={
                <Checkbox
                  checked={allChecked}
                  indeterminate={picked.length > 0 && !allChecked}
                  onChange={(e) => toggleAll(e.target.checked)}
                  disabled={!canApply}
                >
                  全选
                </Checkbox>
              }
            >
              {patches.map((patch) => (
                <PatchRow
                  key={patch.id}
                  patch={patch}
                  original={patch.id ? originals.get(patch.id) : undefined}
                  checked={checked.has(patch.id as string)}
                  disabled={!canApply}
                  onToggle={(value) => toggleOne(patch.id as string, value)}
                />
              ))}
            </Section>
          )}

          {nothingFound && (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                <div style={{ lineHeight: 1.9 }}>
                  没发现明显问题：没有缺答案 / 题干为空这类硬伤，
                  <br />
                  没有疑似重复题，也没有需要补难度、章节、标签或解析的题。
                </div>
              }
            />
          )}
        </>
      )}
    </Drawer>
  );
}

/** 抽屉里的分区标题：三块内容共用一个节奏，免得每块各写一套间距 */
function Section({
  title,
  hint,
  extra,
  children,
}: {
  title: string;
  hint?: string;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="bp-title" style={{ fontSize: 13 }}>
          {title}
        </span>
        <div style={{ flex: 1 }} />
        {extra}
      </div>
      {hint && <div style={{ ...HINT_STYLE, marginBottom: 4 }}>{hint}</div>}
      <div>{children}</div>
    </div>
  );
}

/** 一条逐题建议：勾选框 + 题干摘要 + 字段对照（原值 → 建议值）+ 理由 */
function PatchRow({
  patch,
  original,
  checked,
  disabled,
  onToggle,
}: {
  patch: AiRepoPatch;
  original?: TemplateRow;
  checked: boolean;
  disabled?: boolean;
  onToggle: (checked: boolean) => void;
}) {
  const keys = patchFields(patch);
  const shortKeys = keys.filter((key) => key !== 'analysis');
  const analysis = keys.includes('analysis') ? fieldText(patch, 'analysis') : '';
  const unknown = keys.some((key) => fieldStatus(original, key) === 'unknown');
  const overwrite = keys.some((key) => fieldStatus(original, key) === 'filled');
  return (
    <div style={{ borderTop: '1px dashed var(--bp-line)', padding: '8px 0', display: 'flex', gap: 8 }}>
      <Checkbox
        checked={checked}
        disabled={disabled}
        onChange={(e) => onToggle(e.target.checked)}
        style={{ marginTop: 2 }}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
          {shorten(patch.title || '（这道题没有题干）', 160)}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
          {shortKeys.map((key) => (
            <Tag
              key={key}
              color={fieldStatus(original, key) === 'blank' ? 'green' : 'orange'}
              style={{ marginInlineEnd: 0 }}
            >
              {FIELD_LABEL[key]}：{shorten(originalText(original, key), 14)} → {shorten(fieldText(patch, key), 20)}
            </Tag>
          ))}
          {analysis && (
            <Tag color={fieldStatus(original, 'analysis') === 'blank' ? 'green' : 'orange'} style={{ marginInlineEnd: 0 }}>
              补解析（原：{originalText(original, 'analysis')}）
            </Tag>
          )}
        </div>
        {analysis && (
          <div
            style={{
              fontSize: 12,
              lineHeight: 1.7,
              marginTop: 6,
              padding: '6px 8px',
              border: '1px dashed var(--bp-line)',
              background: 'var(--bp-panel)',
              maxHeight: 96,
              overflow: 'auto',
              whiteSpace: 'pre-wrap',
            }}
          >
            {analysis}
          </div>
        )}
        {patch.reason && <div style={HINT_STYLE}>理由：{patch.reason}</div>}
        {overwrite && <div style={{ ...HINT_STYLE, color: 'var(--bp-orange)' }}>标橙的字段原本有值，应用会覆盖它。</div>}
        {unknown && <div style={HINT_STYLE}>这道题的原值没取到（不在已加载的列表里），勾选前先确认不会覆盖已有内容。</div>}
      </div>
    </div>
  );
}
