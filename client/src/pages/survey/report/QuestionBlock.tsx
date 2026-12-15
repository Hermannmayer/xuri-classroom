import { useMemo, useState } from 'react';
import { Card, Empty, Segmented, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { FlatQuestion } from '../../../schema/flatten';
import type { Answer } from '../../../schema/project';
import type { AnswerValue } from '../../../renderer/types';
import { EMPTY, formatAnswer } from '../../../utils/answerFormat';
import { TABLE_COMPONENTS } from '../../../components/DataTable';
import { useIsMobile } from '../../../hooks/useIsMobile';

const CHOICE = new Set(['Radio', 'Checkbox', 'Select', 'Judge']);

const TYPE_NAME: Record<string, string> = {
  Radio: '单选题',
  Checkbox: '多选题',
  Select: '下拉题',
  Judge: '判断题',
  FillBlank: '单行文本题',
  Textarea: '多行文本题',
  MultipleBlank: '多项填空题',
  Nps: 'NPS 题',
  Score: '打分题',
  Cascader: '级联题',
  Address: '地址题',
  Upload: '上传题',
  Signature: '签名题',
  User: '用户题',
  Dept: '部门题',
  Barcode: '条形码',
  HorzBlank: '横向填空题',
};


const PALETTE = ['#2b86ef', '#1d93a1', '#ff2e42', '#ce6b25', '#1c9b29', '#9b851c', '#7276ff', '#ab58ff', '#ef2bbe'];

type ChartKind = 'bar' | 'column' | 'pie';

interface OptionRow {
  key: string;
  label: string;
  count: number;
  percent: number;
  color: string;
}

const fmtPercent = (p: number) => `${p.toFixed(2)}%`;

/** 从后端聚合统计生成选项/文本分布（不依赖前端全量 answers 数组） */
function buildRowsFromSummary(
  q: FlatQuestion,
  reportStats?: Record<string, { total?: number }>,
  textBuckets?: Array<{ label: string; count: number }>,
  questionStat?: { answered: number },
) {
  const isChoice = CHOICE.has(q.type);
  const declared = q.schema.dataSource ?? [];
  const entries =
    isChoice && declared.length
      ? declared.map((o) => ({
          key: o.value,
          label: o.label,
          count: Number(reportStats?.[o.value]?.total ?? 0),
        }))
      : (textBuckets ?? []).slice(0, 50).map((b) => ({ key: b.label, label: b.label, count: b.count }));

  const answered = questionStat?.answered ?? Number(reportStats?.[q.id]?.total ?? 0);
  const rows: OptionRow[] = entries.map((r, i) => ({
    ...r,
    color: PALETTE[i % PALETTE.length],
    percent: answered > 0 ? (r.count / answered) * 100 : 0,
  }));
  return { rows, answered };
}

/** 一道题一屏数据：选项题按 dataSource 列（含 0 票选项），其余题按答案文本去重计数 */
function buildRows(q: FlatQuestion, answers: Answer[]) {
  const counts = new Map<string, number>();
  let answered = 0;

  for (const a of answers) {
    const value = (a.answer ?? {})[q.id] as AnswerValue;
    if (value === undefined || value === null || value === '') continue;
    answered += 1;
    if (CHOICE.has(q.type) && typeof value === 'object' && !Array.isArray(value)) {
      for (const key of Object.keys(value)) counts.set(key, (counts.get(key) ?? 0) + 1);
    } else {
      const text = formatAnswer(q, value);
      if (text !== EMPTY) counts.set(text, (counts.get(text) ?? 0) + 1);
    }
  }

  const isChoice = CHOICE.has(q.type);
  const declared = q.schema.dataSource ?? [];
  const entries =
    isChoice && declared.length
      ? declared.map((o) => ({ key: o.value, label: o.label, count: counts.get(o.value) ?? 0 }))
      :
        [...counts]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 50)
          .map(([label, count]) => ({ key: label, label, count }));

  const rows: OptionRow[] = entries.map((r, i) => ({
    ...r,
    color: PALETTE[i % PALETTE.length],
    percent: answered > 0 ? (r.count / answered) * 100 : 0,
  }));
  return { rows, answered };
}

/** 横向条形：纯 CSS */
export function Bar({ value, max, color = 'var(--bp-blue)' }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div style={{ height: 8, background: 'var(--bp-track)', flex: 1 }}>
      <div style={{ width: `${pct}%`, height: 8, background: color, transition: 'width 200ms' }} />
    </div>
  );
}

function Bars({ rows, mobile }: { rows: OptionRow[]; mobile: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {rows.map((r) =>
        mobile ? (
          <div key={r.key} style={{ fontSize: 12 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', color: 'var(--bp-text-soft)' }}>
                {r.label}
              </span>
              <span style={{ flex: '0 0 auto', color: 'var(--bp-text-soft)', fontVariantNumeric: 'tabular-nums' }}>
                {r.count} · {fmtPercent(r.percent)}
              </span>
            </div>
            <Bar value={r.count} max={max} color={r.color} />
          </div>
        ) : (
          <div key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <span
              title={r.label}
              style={{
                flex: '0 0 120px',
                width: 120,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                color: 'var(--bp-text-soft)',
              }}
            >
              {r.label}
            </span>
            <Bar value={r.count} max={max} color={r.color} />
            <span style={{ flex: '0 0 88px', width: 88, textAlign: 'right', color: 'var(--bp-text-soft)' }}>
              {r.count} · {fmtPercent(r.percent)}
            </span>
          </div>
        ),
      )}
    </div>
  );
}

const COLUMN_HEIGHT = 130;

function Columns({ rows, mobile }: { rows: OptionRow[]; mobile: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-end',
        gap: 8,
        minHeight: COLUMN_HEIGHT + 60,
        paddingTop: 8,
        overflowX: mobile ? 'auto' : undefined,
        paddingBottom: mobile ? 4 : undefined,
      }}
    >
      {rows.map((r) => (
        <div
          key={r.key}
          style={{
            flex: mobile ? '0 0 56px' : 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 4,
          }}
        >
          <span style={{ fontSize: 10, color: 'var(--bp-text-soft)' }}>{fmtPercent(r.percent)}</span>
          <div
            title={`${r.label}：${r.count} 条`}
            style={{
              width: '100%',
              maxWidth: 56,
              height: Math.max(2, Math.round((r.count / max) * COLUMN_HEIGHT)),
              background: r.color,
            }}
          />
          <span
            title={r.label}
            style={{
              maxWidth: '100%',
              fontSize: 10,
              color: 'var(--bp-text-soft)',
              overflow: mobile ? 'visible' : 'hidden',
              textOverflow: mobile ? undefined : 'ellipsis',
              whiteSpace: mobile ? 'normal' : 'nowrap',
              overflowWrap: mobile ? 'anywhere' : undefined,
              lineHeight: mobile ? 1.3 : undefined,
            }}
          >
            {r.label}
          </span>
        </div>
      ))}
    </div>
  );
}

/** conic-gradient 画饼，不引 SVG 路径计算 */
function Pie({ rows, mobile }: { rows: OptionRow[]; mobile: boolean }) {
  const sum = rows.reduce((s, r) => s + r.count, 0);
  if (sum === 0) {
    return <div style={{ color: 'var(--bp-text-soft)', fontSize: 12, padding: '48px 0', textAlign: 'center' }}>暂无数据</div>;
  }

  let acc = 0;
  const stops = rows.map((r) => {
    const from = acc;
    acc += (r.count / sum) * 100;
    return `${r.color} ${from}% ${acc}%`;
  });

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: mobile ? 12 : 20,
        flexWrap: 'wrap',
        justifyContent: 'center',
      }}
    >
      <div
        title={rows.map((r) => `${r.label}：${r.count} 条`).join('\n')}
        style={{
          width: mobile ? 132 : 168,
          height: mobile ? 132 : 168,
          borderRadius: '50%',
          border: '1px solid var(--bp-line-soft)',
          background: `conic-gradient(from -90deg, ${stops.join(', ')})`,
        }}
      />
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          fontSize: 12,
          minWidth: mobile ? 0 : 150,
          maxWidth: mobile ? '100%' : 240,
          flex: mobile ? '1 1 100%' : undefined,
        }}
      >
        {rows.map((r) => (
          <div key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ flex: '0 0 8px', width: 8, height: 8, background: r.color }} />
            <span
              title={r.label}
              style={{
                flex: 1,
                minWidth: 0,
                overflow: mobile ? 'visible' : 'hidden',
                textOverflow: mobile ? undefined : 'ellipsis',
                whiteSpace: mobile ? 'normal' : 'nowrap',
                overflowWrap: mobile ? 'anywhere' : undefined,
              }}
            >
              {r.label}
            </span>
            <span style={{ color: 'var(--bp-text-soft)' }}>{r.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function QuestionBlock({
  q,
  answers = [],
  reportStats,
  textBuckets,
  questionStat,
  bare = false,
  defaultOpen = false,
}: {
  q: FlatQuestion;
  answers?: Answer[];
  reportStats?: Record<string, { total?: number }>;
  textBuckets?: Array<{ label: string; count: number }>;
  questionStat?: { answered: number; scored: number; rate?: number | null };
  bare?: boolean;
  defaultOpen?: boolean;
}) {
  const [kind, setKind] = useState<ChartKind>('bar');
  const isMobile = useIsMobile();

  const [open, setOpen] = useState(defaultOpen);
  const { rows, answered } = useMemo(
    () =>
      answers.length > 0
        ? buildRows(q, answers)
        : buildRowsFromSummary(q, reportStats, textBuckets, questionStat),
    [q, answers, reportStats, textBuckets, questionStat],
  );
  const isChoice = CHOICE.has(q.type);
  const score = useMemo(() => {
    if (answers.length === 0 && questionStat) {
      const rate = questionStat.rate ?? undefined;
      const correct = rate !== undefined ? Math.round((rate / 100) * questionStat.scored) : 0;
      return { scored: questionStat.scored, correct, rate };
    }
    const max = Number((q.schema as { attribute?: { examScore?: number } }).attribute?.examScore ?? 0);
    let scored = 0;
    let correct = 0;
    for (const answer of answers) {
      const value = (answer.answer ?? {})[q.id];
      if (value === undefined || value === null || value === '') continue;
      const info = answer.examInfo as { questionScore?: Record<string, number> } | undefined;
      const got = info?.questionScore?.[q.id];
      if (typeof got === 'number' && max > 0) {
        scored += 1;
        if (got >= max - 0.0001) correct += 1;
      }
    }
    return { scored, correct, rate: scored > 0 ? (correct / scored) * 100 : undefined };
  }, [q, answers, questionStat]);

  /** 正确选项 id：存在选项子节点的 examCorrectAnswer 上（多选可能多个） */
  const correctKeys = useMemo(() => {
    const set = new Set<string>();
    for (const child of q.schema.children ?? []) {
      if (child.attribute?.examCorrectAnswer) set.add(child.id);
    }
    return set;
  }, [q]);

  const columns: ColumnsType<OptionRow> = [
    {
      title: isChoice ? '选项' : '答案',
      dataIndex: 'label',
      ellipsis: true,
      sorter: (a, b) => a.label.localeCompare(b.label, 'zh-Hans-CN', { numeric: true }),
      render: (label: string, row) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
          <span style={{ flex: '0 0 8px', width: 8, height: 8, background: row.color }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
        </span>
      ),
    },
    {
      title: '数据量',
      dataIndex: 'count',
      width: 88,
      align: 'right',
      sorter: (a, b) => a.count - b.count,
    },
    {
      title: '占比',
      dataIndex: 'percent',
      width: 88,
      align: 'right',
      sorter: (a, b) => a.percent - b.percent,
      render: (percent: number) => fmtPercent(percent),
    },
    {
      title: '判定',
      key: 'verdict',
      width: 82,
      align: 'center',
      render: (_: unknown, row: OptionRow) =>
        correctKeys.size === 0 ? (
          <span style={{ fontSize: 11, color: 'var(--bp-hint)' }}>未设答案</span>
        ) : correctKeys.has(row.key) ? (
          <Tag color="green">正确</Tag>
        ) : (
          <Tag color="red">错选</Tag>
        ),
    },
    {
      title: '错选人数',
      key: 'wrong',
      width: 92,
      align: 'right',
      sorter: (a: OptionRow, b: OptionRow) => (correctKeys.has(a.key) ? -1 : a.count) - (correctKeys.has(b.key) ? -1 : b.count),
      render: (_: unknown, row: OptionRow) =>
        correctKeys.size === 0 || correctKeys.has(row.key) ? '—' : row.count,
    },
  ];





  const detail = (
    <>
      <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 10, lineHeight: 1.8 }}>
        类型：{TYPE_NAME[q.type] ?? q.type}　必填：{q.schema.attribute?.required ? '是' : '否'}　共 {answered} 条数据
      </div>

      <div style={{ display: 'flex', gap: isMobile ? 14 : 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 300px', minWidth: 0 }}>
          {rows.length === 0 || answered === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无数据" />
          ) : kind === 'bar' ? (
            <Bars rows={rows} mobile={isMobile} />
          ) : kind === 'column' ? (
            <Columns rows={rows} mobile={isMobile} />
          ) : (
            <Pie rows={rows} mobile={isMobile} />
          )}
        </div>
        <div style={{ flex: '1 1 320px', minWidth: 0 }}>
          {isMobile ? (
            <div style={{ borderTop: '1px solid var(--bp-line-soft)' }}>
              {rows.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无数据" />
              ) : (
                rows.map((row) => {
                  const wrong = correctKeys.size === 0 || correctKeys.has(row.key) ? '—' : row.count;
                  return (
                    <div key={row.key} style={{ padding: '8px 0', borderBottom: '1px dashed var(--bp-line-soft)' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12 }}>
                        <span style={{ flex: '0 0 8px', width: 8, height: 8, marginTop: 6, background: row.color }} />
                        <span style={{ flex: 1, minWidth: 0, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
                          {row.label}
                        </span>
                        {correctKeys.size === 0 ? (
                          <span style={{ flex: '0 0 auto', fontSize: 11, color: 'var(--bp-hint)' }}>未设答案</span>
                        ) : correctKeys.has(row.key) ? (
                          <Tag color="green">正确</Tag>
                        ) : (
                          <Tag color="red">错选</Tag>
                        )}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '2px 12px',
                          paddingLeft: 16,
                          marginTop: 2,
                          fontSize: 11,
                          color: 'var(--bp-text-soft)',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        <span>数据量 {row.count}</span>
                        <span>占比 {fmtPercent(row.percent)}</span>
                        {correctKeys.size > 0 ? <span>错选人数 {wrong}</span> : null}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <Table<OptionRow>
              rowKey="key"
              size="small"
              bordered
              tableLayout="fixed"
              pagination={false}
              columns={columns}
              dataSource={rows}
              components={TABLE_COMPONENTS}
              locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无数据" /> }}
            />
          )}
        </div>
      </div>
    </>
  );

  if (bare) {
    return <div>{detail}</div>;
  }

  return (
    <Card className="bp-corners bp-card">
      <div
        role="button"
        aria-expanded={open}
        title={open ? '收起明细' : '展开明细'}
        onClick={() => setOpen((v) => !v)}
        style={{
          display: 'flex',
          flexDirection: isMobile ? 'column' : 'row',
          alignItems: isMobile ? 'stretch' : 'flex-start',
          gap: 10,
          marginBottom: open ? 8 : 0,
          cursor: 'pointer',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
            flex: isMobile ? '0 0 auto' : 1,
            minWidth: 0,
          }}
        >
          <span className="bp-tag" style={{ marginTop: 2 }}>
            {q.number ?? q.index + 1}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, lineHeight: 1.6, wordBreak: 'break-word' }}>
              {q.title || TYPE_NAME[q.type] || q.type}
            </div>
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 4 }}>
              答题 {answered} 人
              {score.scored > 0 && ` · 判分 ${score.scored} 人 · 正确率 ${score.rate?.toFixed(1)}%`}
            </div>
          </div>
          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginTop: 2 }}>{open ? '▾' : '▸'}</span>
        </div>
        <div onClick={(event) => event.stopPropagation()} style={isMobile ? { width: '100%' } : undefined}>
          <Segmented
            size="small"
            block={isMobile}
            value={kind}
            onChange={(v) => setKind(v as ChartKind)}
            options={[
              { label: '条形图', value: 'bar' },
              { label: '柱形图', value: 'column' },
              { label: '扇形图', value: 'pie' },
            ]}
          />
        </div>
      </div>

      {open && detail}
    </Card>
  );
}
