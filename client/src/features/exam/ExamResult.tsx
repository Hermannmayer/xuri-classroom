import { appMessage as message } from '../../utils/antdFeedback';
/** 交卷后的成绩单 / 逐题解析页 */
import { useEffect, useMemo, useState } from 'react';
import { Button, Empty, Spin, Switch } from 'antd';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeftOutlined, DownloadOutlined } from '@ant-design/icons';
import { post } from '../../api';
import { downloadFileByUrl, publicFileUrl } from '../../api/file';
import { loadAuthorities } from '../../auth/permissions';
import RichTextContent from '../../components/RichTextContent';
import BrandFooter from '../../components/BrandFooter';
import ExtensionSlot from '../../extensions/ExtensionSlot';
import type { QuestionType, SurveySchema } from '../../schema/types';
import { flattenSchema } from '../../schema/flatten';
import type { FlatQuestion } from '../../schema/flatten';
import { loadFileMeta, type FileMaterialMeta } from '../../renderer/questions/File';
import type { AnswerValue } from '../../renderer/types';
import {
  formatRank,
  formatScore,
  isManualGraded,
  matchFreeText,
} from '../../utils/scoring';
import '../../styles/exam-result.css';

interface FileOptionView {
  value?: string;
  label?: string;
  selected?: boolean;
}

interface FileQuestionView {
  id: string;
  title?: string;
  fileTitle?: string;
  answerMode?: string;
  text?: string;
  fileIds?: string[];
  options?: FileOptionView[];
}

interface PublicExamResult {
  name?: string;

  answererName?: string;
  schema?: SurveySchema;
  examScore?: number;
  rank?: number;
  answer?: Record<string, AnswerValue>;
  examInfo?: {
    questionScore?: Record<string, number>;
  };


  exerciseMode?: boolean;
  fileQuestions?: FileQuestionView[];


  tempSave?: number;
}

const CHOICE = new Set<QuestionType>(['Radio', 'Checkbox', 'Select', 'Judge']);
const BLANK = new Set<QuestionType>(['FillBlank', 'Textarea', 'MultipleBlank', 'HorzBlank']);
const MATRIX = new Set<QuestionType>([
  'MatrixRadio',
  'MatrixCheckbox',
  'MatrixFillBlank',
  'MatrixAuto',
  'MatrixScore',
  'MatrixNps',
]);

const TYPE_LABEL: Partial<Record<QuestionType, string>> = {
  Radio: '单选题',
  Checkbox: '多选题',
  Select: '下拉选择',
  Judge: '判断题',
  FillBlank: '填空题',
  Textarea: '简答题',
  MultipleBlank: '多空填空',
  HorzBlank: '横排填空',
  Score: '评分题',
  Nps: 'NPS',
  Cascader: '级联选择',
  Address: '地址',
  Upload: '上传',
  Signature: '签名',
  User: '人员',
  Dept: '部门',
  Barcode: '条码',
  RichText: '图文',
  MatrixRadio: '矩阵单选',
  MatrixCheckbox: '矩阵多选',
  MatrixFillBlank: '矩阵填空',
  MatrixAuto: '矩阵自动',
  MatrixScore: '矩阵评分',
  MatrixNps: '矩阵 NPS',
};

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';


const FILE_TYPES = new Set<QuestionType>(['Signature', 'Upload', 'Barcode']);


function fileIdsOf(value: AnswerValue): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of Object.values(value as Record<string, unknown>)) {
    if (typeof item === 'string' && item) out.push(item);
    else if (Array.isArray(item)) {
      for (const sub of item) if (typeof sub === 'string' && sub) out.push(sub);
    }
  }
  return out;
}


type Status = 'correct' | 'wrong' | 'partial' | 'unanswered' | 'unknown' | 'manual';

interface OptionView {
  id: string;
  label: string;

  correct: boolean;

  picked: boolean;
}

interface BlankPair {
  key: string;

  label: string;
  mine: string;

  correct: string;
  ok?: boolean;
}

export interface QuestionView {
  q: FlatQuestion;
  options: OptionView[];
  blanks: BlankPair[];

  answerLines: string[];

  correctText: string;
  analysis: string;

  files: string[];
  answered: boolean;

  judgeable: boolean;
  status: Status;
}

/** ---------------------------------------------------------------- 取值小工具 */

function asRecord(value: AnswerValue): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

/** 把任意答案值摊平成一段文本（对象只取叶子值） */
function asText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(asText).filter(Boolean).join('、');
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>)
      .map(asText)
      .filter(Boolean)
      .join('、');
  }
  return String(value);
}

function trimmed(value?: string): string {
  return (value ?? '').trim();
}

/** 不参与逐项解析的题目（NPS / 评分 / 级联 / 地址等）的答案文本 */
function answerText(value: AnswerValue): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) {
    return value.map((item) => answerText(item as AnswerValue)).filter(Boolean).join('、');
  }
  if (typeof value !== 'object') return String(value);
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return '';
  if (entries.every(([, item]) => typeof item === 'boolean')) {
    return entries
      .filter(([, item]) => item === true)
      .map(([key]) => key)
      .join('、');
  }
  return entries.map(([, item]) => asText(item)).filter(Boolean).join('、');
}

/** 正确答案里可能用换行分隔多个可接受写法，展示时用 / 连起来 */
function prettyCorrect(raw: string): string {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' / ');
}

/* ---------------------------------------------------------------- 选项 / 填空 / 矩阵 */

/** 选择题选项：children 是选项节点（带 examCorrectAnswer），dataSource 只补 label */
function normalizeOptionLabel(label: string): string {
  // Word/Excel 导入偶尔把「110」拆成逐字换行；富文本选项还会拆成逐字 <br>，两种都合并，正常多行选项保持原样
  const rich = /<[a-z][\s\S]*>/i.test(label);
  const plain = (rich
    ? label
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
        .replace(/<[^>]+>/g, '')
    : label
  ).replace(/[\u2028\u2029]/g, '\n');
  const lines = plain.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length > 1 && lines.every((line) => line.length <= 1)) return lines.join('');
  return label;
}

function buildOptions(q: FlatQuestion, value: AnswerValue): OptionView[] {
  if (!CHOICE.has(q.type)) return [];
  const record = asRecord(value);
  const nodes = q.schema.children ?? [];
  const source = q.schema.dataSource ?? [];
  const questionLevel = trimmed(q.schema.attribute?.examCorrectAnswer);
  // 新数据把正确标记都放在选项节点上；老数据可能只存了选项 id 在题目上
  const flaggedOnNode = nodes.some((node) => Boolean(trimmed(node.attribute?.examCorrectAnswer)));

  const rows: OptionView[] = [];
  const seen = new Set<string>();
  const push = (id: string, label: string, node?: SurveySchema) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    const correct = flaggedOnNode
      ? Boolean(trimmed(node?.attribute?.examCorrectAnswer))
      : questionLevel === id;
    rows.push({
      id,
      label: label || id,
      correct,
      picked: Object.prototype.hasOwnProperty.call(record, id),
    });
  };

  for (const node of nodes) push(node.id, normalizeOptionLabel(node.title ?? ''), node);
  for (const item of source) {
    push(item.value, normalizeOptionLabel(item.label ?? ''), nodes.find((node) => node.id === item.value));
  }
  return rows;
}


function isManualBlank(q: FlatQuestion): boolean {
  if (isManualGraded(q.schema.attribute)) return true;
  if (q.type === 'Textarea' && !q.schema.attribute?.examAnswerMode) return true;
  return false;
}

function buildBlanks(q: FlatQuestion, value: AnswerValue): BlankPair[] {
  if (!BLANK.has(q.type)) return [];
  const record = asRecord(value);
  const questionLevel = trimmed(q.schema.attribute?.examCorrectAnswer);
  const rule = q.schema.attribute?.examMatchRule;
  const children = q.schema.children ?? [];
  const manual = isManualBlank(q);

  if (q.type !== 'MultipleBlank' && q.type !== 'HorzBlank') {
    const blank = children[0];

    const direct = blank ? asText(record[blank.id]) : '';
    const fallbackValues = Object.values(record).map(asText).filter(Boolean);
    const mine = direct || (fallbackValues.length === 1 ? fallbackValues[0] : asText(value));
    const correct = trimmed(blank?.attribute?.examCorrectAnswer) || questionLevel;
    return [
      {
        key: blank?.id ?? q.id,
        label: blank?.title || '第 1 空',
        mine,
        correct,
        ok: !manual && correct ? matchFreeText(mine, correct, { rule }) : undefined,
      },
    ];
  }

  const blanks: SurveySchema[] = children.length
    ? children
    : [{ id: q.id, title: '', type: q.type, attribute: {} }];
  return blanks.map((blank, index) => {
    const mine = asText(record[blank.id]);
    const own = trimmed(blank.attribute?.examCorrectAnswer);

    const correct = own || (blanks.length === 1 ? questionLevel : '');
    return {
      key: blank.id,
      label: blank.title || `第 ${index + 1} 空`,
      mine,
      correct,
      ok: !manual && correct ? matchFreeText(mine, correct, { rule }) : undefined,
    };
  });
}

/** 矩阵题：行在 schema.row，列在 dataSource（老数据在 children），排成「行：列、列」 */
function matrixLines(q: FlatQuestion, value: AnswerValue): string[] {
  const record = asRecord(value);
  const rows = q.schema.row ?? [];
  const fromSource = (q.schema.dataSource ?? []).map((item) => ({ id: item.value, label: item.label }));
  const fromChildren = (q.schema.children ?? []).map((child) => ({ id: child.id, label: child.title ?? '' }));
  const columns = fromSource.length ? fromSource : fromChildren;
  const lines: string[] = [];

  for (const [rowId, rawRow] of Object.entries(record)) {
    const rowLabel = rows.find((row) => row.id === rowId)?.title ?? rowId;
    const cells = asRecord(rawRow as AnswerValue);
    const texts = Object.keys(cells).map((colId) => {
      const colLabel = columns.find((col) => col.id === colId)?.label ?? colId;
      const cellText = cells[colId] === true ? '' : asText(cells[colId]);
      return cellText ? `${colLabel}=${cellText}` : colLabel;
    });
    if (texts.length) lines.push(`${rowLabel}：${texts.join('、')}`);
  }
  return lines;
}

/** ---------------------------------------------------------------- 一道题的视图模型 */

export function buildView(
  q: FlatQuestion,
  value: AnswerValue,
  examInfo?: { questionScore?: Record<string, number> },
): QuestionView {
  const options = buildOptions(q, value);
  const blanks = buildBlanks(q, value);
  const analysis = trimmed(q.schema.attribute?.examAnalysis);
  const files = FILE_TYPES.has(q.type) ? fileIdsOf(value) : [];
  const picked = options.filter((option) => option.picked).map((option) => option.id);
  const correct = options.filter((option) => option.correct).map((option) => option.id);

  let answerLines: string[] = [];
  let correctText = '';
  let answered = false;
  let judgeable = false;
  let status: Status = 'unknown';

  if (options.length > 0) {
    answered = picked.length > 0;
    const max = q.schema.attribute?.examScore;
    const earned = examInfo?.questionScore?.[q.id];
    const hasScore =
      typeof max === 'number' && max > 0 && typeof earned === 'number' && Number.isFinite(earned);
    judgeable = correct.length > 0 || hasScore;
    if (judgeable) {
      if (!answered) {
        status = 'unanswered';
      } else if (hasScore) {
        status = earned >= max - 0.005 ? 'correct' : earned > 0 ? 'partial' : 'wrong';
      } else {
        const sameSet =
          picked.length === correct.length && picked.every((id) => correct.includes(id));
        status = sameSet ? 'correct' : 'wrong';
      }
      if (status === 'correct' && correct.length === 0) {
        // 成绩单可能把正确标记裁掉；分数已判对时至少把当前选择标成正确
        for (const option of options) {
          if (option.picked) option.correct = true;
        }
      }
    }
  } else if (blanks.length > 0) {
    answered = blanks.some((blank) => blank.mine.trim() !== '');
    const max = q.schema.attribute?.examScore;
    const earned = examInfo?.questionScore?.[q.id];
    const hasScore =
      typeof max === 'number' && max > 0 && typeof earned === 'number' && Number.isFinite(earned);
    const manual = isManualBlank(q);
    if (hasScore) {
      judgeable = true;
      status = !answered
        ? 'unanswered'
        : earned >= max - 0.005
          ? 'correct'
          : earned > 0
            ? 'partial'
            : 'wrong';
    } else if (manual) {
      judgeable = false;
      status = !answered ? 'unanswered' : 'manual';
    } else {
      judgeable = blanks.some((blank) => blank.ok !== undefined);
      const fullyJudgeable = blanks.every((blank) => blank.ok !== undefined);
      if (judgeable && fullyJudgeable) {
        status = !answered ? 'unanswered' : blanks.every((blank) => blank.ok) ? 'correct' : 'wrong';
      }
    }
  } else {
    answerLines = MATRIX.has(q.type) ? matrixLines(q, value) : [];

    const mine = answerLines.length || files.length ? '' : answerText(value);
    answered = answerLines.length > 0 || files.length > 0 || mine !== '';
    correctText = prettyCorrect(trimmed(q.schema.attribute?.examCorrectAnswer));
    answerLines = answerLines.length ? answerLines : mine ? [mine] : [];


    status = !answered ? 'unanswered' : isManualGraded(q.schema.attribute) ? 'manual' : 'unknown';
  }

  return { q, options, blanks, answerLines, correctText, analysis, files, answered, judgeable, status };
}

function toneOf(ok?: boolean): string {
  if (ok === undefined) return '';
  return ok ? ' is-ok' : ' is-bad';
}

function statusBadge(view: QuestionView): { text: string; tone: string } | undefined {
  if (view.judgeable) {
    if (!view.answered) return { text: '未作答', tone: 'is-unanswered' };
    if (view.status === 'correct') return { text: '✓ 回答正确', tone: 'is-correct' };
    if (view.status === 'partial') return { text: '部分正确', tone: 'is-partial' };
    if (view.status === 'wrong') return { text: '✕ 回答错误', tone: 'is-wrong' };

    return undefined;
  }
  return view.answered ? undefined : { text: '未作答', tone: 'is-unanswered' };
}

/** ---------------------------------------------------------------- 卡片 */

export function QuestionCard({ view }: { view: QuestionView }) {
  const { q, options, blanks, analysis } = view;
  const badge = statusBadge(view);
  const mineLabels = options.filter((option) => option.picked).map((option) => option.label);
  const correctLabels = options.filter((option) => option.correct).map((option) => option.label);

  return (
    <article className="sk-result-card bp-corners">
      <div className="sk-result-card-head">
        <span className="sk-q-no">{String(q.number ?? q.index + 1).padStart(2, '0')}</span>
        <span className="sk-q-type">{TYPE_LABEL[q.type] ?? q.type}</span>
        {badge && <span className={`sk-q-status ${badge.tone}`}>{badge.text}</span>}
      </div>

      <h2 className="sk-q-title">{q.title || '（未填写题干）'}</h2>
      {q.schema.description && (
        <RichTextContent
          className="sk-q-desc"
          html={q.schema.description}
          style={{ marginTop: 6, fontSize: 12, lineHeight: 1.7, color: 'var(--bp-text-soft)', whiteSpace: 'pre-wrap' }}
        />
      )}

      {options.length > 0 && (
        <ul className="sk-opt-list">
          {options.map((option, index) => {
            const wrong = option.picked && !option.correct && view.status === 'wrong';
            const className = [
              'sk-opt',
              option.correct ? 'is-correct' : '',
              option.picked ? 'is-picked' : '',
              wrong ? 'is-wrong' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <li className={className} key={option.id}>
                <span className="sk-opt-key">{LETTERS[index] ?? String(index + 1)}</span>
                {/<[a-z][\s\S]*>/i.test(option.label) ? (
                  <RichTextContent className="sk-opt-label" html={option.label} inline />
                ) : (
                  <span className="sk-opt-label">{option.label}</span>
                )}
                <span className="sk-opt-notes">
                  {option.picked && <span className="sk-opt-note is-picked">我的选择</span>}
                  {option.correct && <span className="sk-opt-note is-correct">✓ 正确答案</span>}
                  {wrong && <span className="sk-opt-note is-wrong">✕ 选错</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {blanks.length > 0 && (
        <div className="sk-blank-list">
          {blanks.map((blank) => (
            <div className="sk-blank-item" key={blank.key}>
              {blanks.length > 1 && <div className="sk-blank-title">{blank.label}</div>}
              <div className="sk-answer-grid">
                <div className={`sk-answer-cell${toneOf(blank.ok)}`}>
                  <div className="sk-answer-cell-label">我的答案</div>
                  <div className="sk-answer-cell-text">{blank.mine.trim() || '未作答'}</div>
                </div>
                <div className={`sk-answer-cell${blank.correct ? ' is-answer-cell' : ''}`}>
                  <div className="sk-answer-cell-label">正确答案</div>
                  <div className="sk-answer-cell-text">
                    {prettyCorrect(blank.correct) || '未设置正确答案'}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {options.length > 0 && (
        <div className="sk-answer-rows">
          <div className="sk-answer-row">
            <span className="sk-answer-key">我的答案</span>
            <span
              className={`sk-answer-val${
                view.judgeable ? (view.status === 'correct' ? ' is-ok' : ' is-bad') : ''
              }`}
            >
              {mineLabels.length ? mineLabels.join('、') : '未作答'}
            </span>
          </div>
          <div className="sk-answer-row">
            <span className="sk-answer-key">正确答案</span>
            <span className="sk-answer-val is-ok">
              {correctLabels.length ? correctLabels.join('、') : '未设置正确答案'}
            </span>
          </div>
        </div>
      )}

      {view.files.length > 0 && (
        <div className="sk-file-list">
          {view.files.map((fileId, index) => (
            <img
              key={`${fileId}-${index}`}
              className="sk-file-image"
              src={`/api/public/preview/${fileId}`}
              alt={`${TYPE_LABEL[q.type] ?? '附件'} ${index + 1}`}
              loading="lazy"
            />
          ))}
        </div>
      )}

      {options.length === 0 && blanks.length === 0 && (
        <div className="sk-answer-rows">
          {view.answerLines.length > 0 ? (
            view.q.type === 'RichText' ? (
              <div className="sk-answer-row">
                <span className="sk-answer-key">我的答案</span>
                <RichTextContent
                  html={view.answerLines.join('')}
                  style={{ flex: 1, minWidth: 0, fontSize: 13, lineHeight: 1.7 }}
                />
              </div>
            ) : (
              view.answerLines.map((line, index) => (
                <div className="sk-answer-row" key={`${view.q.id}-${index}`}>
                  <span className="sk-answer-key">我的答案</span>
                  <span className="sk-answer-val">{line}</span>
                </div>
              ))
            )
          ) : (
            <div className="sk-answer-row">
              <span className="sk-answer-key">我的答案</span>
              <span className="sk-answer-val">未作答</span>
            </div>
          )}
          {view.correctText && (
            <div className="sk-answer-row">
              <span className="sk-answer-key">正确答案</span>
              <span className="sk-answer-val is-ok">{view.correctText}</span>
            </div>
          )}
        </div>
      )}

      <div className="sk-analysis">
        <div className="sk-analysis-label">解析 ANALYSIS</div>
        <div className={`sk-analysis-text${analysis ? '' : ' is-empty'}`}>{analysis || '暂无解析'}</div>
      </div>
    </article>
  );
}

/** ---------------------------------------------------------------- 文件资料题 */

/** 答卷附件：图片给缩略图，其余给下载按钮；元信息复用文件题的探测结果（答卷附件匿名可读） */
export function FileAttachmentList({ fileIds }: { fileIds: string[] }) {
  const [metas, setMetas] = useState<Record<string, FileMaterialMeta>>({});
  const [downloading, setDownloading] = useState<Record<string, boolean>>({});
  const fileKey = fileIds.join('|');

  useEffect(() => {
    let alive = true;
    const ids = fileKey ? fileKey.split('|') : [];
    void Promise.all(ids.map(async (fileId) => [fileId, await loadFileMeta(fileId)] as const)).then((entries) => {
      if (!alive) return;
      setMetas((previous) => {
        const next = { ...previous };
        for (const [fileId, meta] of entries) next[fileId] = meta;
        return next;
      });
    });
    return () => {
      alive = false;
    };
  }, [fileKey]);

  const download = async (fileId: string, name: string) => {
    setDownloading((previous) => ({ ...previous, [fileId]: true }));
    try {
      await downloadFileByUrl(publicFileUrl(fileId), name);
    } catch {
      message.error('下载失败，请稍后重试');
    } finally {
      setDownloading((previous) => {
        const next = { ...previous };
        delete next[fileId];
        return next;
      });
    }
  };

  return (
    <div className="sk-file-list">
      {fileIds.map((fileId, index) => {
        const meta = metas[fileId];
        const name = meta?.name || `附件 ${index + 1}`;
        if (meta?.kind === 'image') {
          return (
            <a
              key={fileId}
              href={publicFileUrl(fileId)}
              target="_blank"
              rel="noreferrer"
              style={{ display: 'block', maxWidth: '100%', textDecoration: 'none' }}
            >
              <img className="sk-file-image" src={publicFileUrl(fileId)} alt={name} loading="lazy" />
              <div
                style={{
                  marginTop: 4,
                  fontSize: 12,
                  lineHeight: 1.6,
                  color: 'var(--bp-text-soft)',
                  overflowWrap: 'anywhere',
                }}
              >
                {name}
              </div>
            </a>
          );
        }
        return (
          <div key={fileId} style={{ display: 'flex', alignItems: 'center', gap: 8, maxWidth: '100%' }}>
            <Button
              size="small"
              icon={<DownloadOutlined />}
              loading={Boolean(downloading[fileId])}
              onClick={() => void download(fileId, name)}
              style={{ fontSize: 12 }}
            >
              下载
            </Button>
            <span style={{ fontSize: 12, color: 'var(--bp-text)', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
              {name}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** 文件资料题卡片：只展示学员自己的作答，不计分、不参与答对答错统计 */
export function FileAnswerCard({ view }: { view: FileQuestionView }) {
  const options = view.options ?? [];
  const picked = options.filter((option) => option.selected);
  const answerMode = view.answerMode ?? '';

  return (
    <article className="sk-result-card bp-corners">
      <div className="sk-result-card-head">
        <span className="sk-q-type">文件资料题</span>
        <span className="sk-opt-note" style={{ marginLeft: 'auto', color: 'var(--bp-text-soft)' }}>
          本题不计分
        </span>
      </div>

      <h2 className="sk-q-title">{view.title || '（未填写题干）'}</h2>
      {view.fileTitle && (
        <div style={{ marginBottom: 10, fontSize: 12, letterSpacing: '0.08em', color: 'var(--bp-text-soft)' }}>
          {view.fileTitle}
        </div>
      )}

      {answerMode === 'choice' && options.length > 0 ? (
        <ul className="sk-opt-list">
          {options.map((option, index) => (
            <li className={`sk-opt${option.selected ? ' is-picked' : ''}`} key={option.value || String(index)}>
              <span className="sk-opt-key">{LETTERS[index] ?? String(index + 1)}</span>
              <span className="sk-opt-label">{option.label || option.value || '（未命名选项）'}</span>
              {option.selected && (
                <span className="sk-opt-notes">
                  <span className="sk-opt-note is-picked">我的选择</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : answerMode === 'upload' && view.fileIds?.length ? (
        <FileAttachmentList fileIds={view.fileIds} />
      ) : (
        <div className="sk-answer-rows">
          <div className="sk-answer-row">
            <span className="sk-answer-key">我的作答</span>
            <span className="sk-answer-val">
              {view.text || picked.map((option) => option.label || option.value || '').join('、') || '未作答'}
            </span>
          </div>
        </div>
      )}
    </article>
  );
}

/** ---------------------------------------------------------------- 页面 */

export default function ExamResult() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fromCourse = searchParams.get('fromCourse');
  const backTarget = fromCourse ? `/learning/vod-courses/${encodeURIComponent(fromCourse)}` : '/tasks';
  const backLabel = fromCourse ? '返回课程继续学习' : '返回我的任务';

  const [loggedIn, setLoggedIn] = useState(false);
  useEffect(() => {
    void loadAuthorities().then((list) => setLoggedIn((list ?? []).length > 0));
  }, []);
  const { id = '', answerId = '' } = useParams();
  const [data, setData] = useState<PublicExamResult>();
  const [loading, setLoading] = useState(true);
  const [onlyWrong, setOnlyWrong] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setData(undefined);
    setOnlyWrong(false);
    post<PublicExamResult>('/api/public/loadExamResult', { id, answerId })
      .then((res) => alive && setData(res))
      .catch((e: Error) => {
        if (alive) message.error(e.message);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id, answerId]);

  const views = useMemo(() => {
    if (!data?.schema) return [];
    const answers = data.answer ?? {};
    return flattenSchema(data.schema).map((q) => buildView(q, answers[q.id], data.examInfo));
  }, [data]);


  const answererName = (data?.answererName ?? '').trim();

  const stats = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let unanswered = 0;
    let partial = 0;
    let judgeable = 0;
    for (const view of views) {
      if (!view.judgeable) continue;
      judgeable += 1;
      if (!view.answered) unanswered += 1;
      else if (view.status === 'correct') correct += 1;
      else if (view.status === 'wrong') wrong += 1;
      else partial += 1;
    }
    return { total: views.length, correct, wrong, unanswered, partial, judgeable };
  }, [views]);

  const shown = onlyWrong
    ? views.filter(
        (view) => view.judgeable && (view.status === 'wrong' || view.status === 'unanswered'),
      )
    : views;

  const fileViews = onlyWrong ? [] : data?.fileQuestions ?? [];

  if (loading) {
    return (
      <div className="sk-result">
        <div className="sk-result-loading">
          <Spin />
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="sk-result">
        <div className="sk-result-loading">
          <Empty description="没有找到这份答卷，或发布方未开放成绩单" />
          {loggedIn && (
            <Button style={{ marginTop: 16 }} onClick={() => navigate(backTarget)}>
              {backLabel}
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="sk-result">
      <div className="sk-result-inner">
        <div className="sk-result-nav" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          {loggedIn ? (
            <>
              <Button type="text" size="small" icon={<ArrowLeftOutlined />} onClick={() => navigate(backTarget)}>
                {fromCourse ? '返回课程' : '我的任务'}
              </Button>
              <Button type="text" size="small" onClick={() => navigate('/')}>
                返回首页
              </Button>
            </>
          ) : (
            id && (
              <Button
                size="small"
                onClick={async () => {
                  try {
                    await post(`/api/public/resetAnonymousSession?projectId=${encodeURIComponent(id)}`, {});
                  } catch {
                    // ignore
                  }
                  navigate(`/s/${id}`);
                }}
              >
                换人答题
              </Button>
            )
          )}
        </div>
        <header className="sk-result-head bp-corners">
          <div className="sk-result-eyebrow">RESULT / 成绩单</div>
          <h1 className="sk-result-name">{data.name || '答卷'}</h1>


          <div className="sk-result-answerer">
            <span className="sk-result-answerer-label">答题人</span>
            <span className={`sk-result-answerer-name${answererName ? '' : ' is-empty'}`}>
              {answererName || '未填写'}
            </span>
          </div>

          <div className="sk-result-figures">
            <div className="sk-result-score">
              {typeof data.examScore === 'number' ? (
                <>
                  <span className="sk-result-score-num">{formatScore(data.examScore)}</span>
                  <span className="sk-result-score-unit">分</span>
                </>
              ) : (
                <span className="sk-result-score-none">发布方未开放分数</span>
              )}
            </div>

            <ul className="sk-result-stats">
              <li>
                <span className="sk-stat-label">题目</span>
                <span className="sk-stat-value">{stats.total}</span>
              </li>
              {stats.judgeable > 0 && (
                <>
                  <li>
                    <span className="sk-stat-label">答对</span>
                    <span className="sk-stat-value is-ok">{stats.correct}</span>
                  </li>
                  <li>
                    <span className="sk-stat-label">答错</span>
                    <span className="sk-stat-value is-bad">{stats.wrong}</span>
                  </li>
                  <li>
                    <span className="sk-stat-label">未作答</span>
                    <span className="sk-stat-value">{stats.unanswered}</span>
                  </li>
                  {stats.partial > 0 && (
                    <li>
                      <span className="sk-stat-label">部分判分</span>
                      <span className="sk-stat-value">{stats.partial}</span>
                    </li>
                  )}
                </>
              )}
            </ul>
          </div>

          {typeof data.rank === 'number' && <div className="sk-result-rank">排名第 {formatRank(data.rank)} 位</div>}
        </header>

        {views.length > 0 && (
          <div className="sk-result-toolbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <label className="sk-result-filter">
                <Switch
                  size="small"
                  checked={onlyWrong}
                  disabled={stats.judgeable === 0}
                  onChange={setOnlyWrong}
                />
                <span>只看错题（含未作答）</span>
              </label>
              {loggedIn && data.exerciseMode === true && stats.wrong > 0 && id && (
                <Button
                  size="small"
                  type="primary"
                  onClick={() =>
                    navigate(
                      `/repo/book/practice?scope=project&projectId=${encodeURIComponent(id)}&projectName=${encodeURIComponent(data.name ?? '')}`,
                    )
                  }
                >
                  练本场错题 ({stats.wrong})
                </Button>
              )}
            </div>
            <div className="sk-result-legend">
              <span className="sk-legend-item">
                <i className="sk-legend-dot is-correct" />
                正确答案
              </span>
              <span className="sk-legend-item">
                <i className="sk-legend-dot is-picked" />
                我的选择
              </span>
              <span className="sk-legend-item">
                <i className="sk-legend-dot is-wrong" />
                选错
              </span>
            </div>
          </div>
        )}

        {views.length > 0 && !data.answer && (
          <div className="sk-result-note">
            发布方没有开放你的作答记录，下面只显示题目与标准答案。
          </div>
        )}

        {views.length === 0 && fileViews.length === 0 ? (
          <div className="sk-result-empty">
            <Empty description="发布方没有开放逐题答案" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          </div>
        ) : shown.length === 0 && fileViews.length === 0 ? (
          <div className="sk-result-empty">
            <Empty description="没有错题，全部答对了" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          </div>
        ) : (
          shown.map((view) => <QuestionCard key={view.q.id} view={view} />)
        )}

        {fileViews.length > 0 && (
          <div
            style={{
              margin: '20px 0 12px',
              paddingTop: 14,
              borderTop: '1px solid var(--bp-line)',
              fontSize: 12,
              letterSpacing: '0.18em',
              color: 'var(--bp-text-soft)',
            }}
          >
            FILE / 资料作答（不计分）
          </div>
        )}
        {fileViews.map((view) => (
          <FileAnswerCard key={view.id} view={view} />
        ))}

        {(views.length > 0 || fileViews.length > 0) && (
          <div className="sk-result-foot">
            共 {stats.total} 题{onlyWrong ? `，当前只显示 ${shown.length} 题` : ''}
            {fileViews.length > 0 ? ` · 另有 ${fileViews.length} 题资料作答不计分` : ''} · 判定以发布方设置为准
          </div>
        )}
        <ExtensionSlot
          name="exam.result.footer"
          slotProps={{
            projectId: id,
            wrongQuestions: views
              .filter((v) => v.judgeable && (v.status === 'wrong' || v.status === 'partial'))
              .map((v) => ({
                questionId: v.q.id,
                title: v.q.title,
                userAnswer: v.answerLines.join('、'),
                correctAnswer: v.correctText || '',
                analysis: v.analysis || '',
              })),
          }}
        />
        <BrandFooter variant="result" />
      </div>
    </div>
  );
}
