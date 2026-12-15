import { appMessage as message } from '../../utils/antdFeedback';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Empty, Input, Spin, Tabs, Tag } from 'antd';
import { useLocation, useParams } from 'react-router-dom';
import { post } from '../../api';
import SchemaRenderer from '../../renderer/SchemaRenderer';
import { optionPlainText, optionsOf, selectedIds } from '../../renderer/questions/answers';
import type { AnswerValue } from '../../renderer/types';
import { isEmptyAnswer } from '../../schema/empty';
import { flattenSchema, type FlatQuestion } from '../../schema/flatten';
import { DATA_TYPES, type SurveySchema } from '../../schema/types';
import { EMPTY, formatAnswer, questionHeader } from '../../utils/answerFormat';
import { FileAttachmentList } from '../../features/exam/ExamResult';


const PASSWORD_FIELD_ID = 'password';

interface QueryAnswerView {
  answerId?: string;
  answer?: Record<string, unknown>;
  createAt?: string;
}


interface PublicQueryVerifyView {
  password?: string;
  schema?: SurveySchema;
}


interface PublicQueryView {
  schema?: SurveySchema;
  answers?: QueryAnswerView[];
  fieldPermission?: Record<string, number>;
}

/** 文件资料题的一种作答方式；没有作答内容返回 undefined */
interface FileAnswerRow {
  mode: 'upload' | 'text' | 'choice';
  fileIds: string[];
  text: string;
  labels: string[];
}

function fileAnswerRow(schema: SurveySchema, value: AnswerValue): FileAnswerRow | undefined {
  if (typeof value === 'string') {
    const text = value.trim();
    return text ? { mode: 'text', fileIds: [], text, labels: [] } : undefined;
  }
  const record =
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const values = Object.values(record);
  const configured = schema.attribute?.answerMode;
  const mode =
    configured === 'upload' || configured === 'text' || configured === 'choice'
      ? configured
      : values.some(Array.isArray)
        ? 'upload'
        : values.some((item) => item === true)
          ? 'choice'
          : values.some((item) => typeof item === 'string' && item.trim())
            ? 'text'
            : undefined;

  if (mode === 'upload') {
    const fileIds: string[] = [];
    values.forEach((item) => {
      if (Array.isArray(item)) item.forEach((sub) => typeof sub === 'string' && sub && fileIds.push(sub));
      else if (typeof item === 'string' && item) fileIds.push(item);
    });
    return fileIds.length ? { mode, fileIds, text: '', labels: [] } : undefined;
  }
  if (mode === 'choice') {
    const options = optionsOf(schema);
    const picked = selectedIds(value, options);
    const labels = options
      .filter((option) => picked.includes(option.value))
      .map((option) => optionPlainText(option.label));
    return labels.length ? { mode, fileIds: [], text: '', labels } : undefined;
  }
  if (mode === 'text') {
    const text = values
      .filter((item): item is string => typeof item === 'string')
      .join(', ')
      .trim();
    return text ? { mode, fileIds: [], text, labels: [] } : undefined;
  }
  return undefined;
}

/** 查询结果的展示顺序：数据题 + 有作答内容的文件资料题，按原树顺序；文件题不占题号 */
function visibleQuestions(
  root: SurveySchema,
  answer: Record<string, unknown>,
  hidden: Set<string>,
): FlatQuestion[] {
  const out: FlatQuestion[] = [];
  let number = 0;
  const walk = (node: SurveySchema) => {
    for (const child of node.children ?? []) {
      if (child.type === 'File') {
        if (!hidden.has(child.id) && fileAnswerRow(child, answer[child.id] as AnswerValue)) {
          out.push({ id: child.id, title: child.title, type: child.type, schema: child, index: out.length });
        }
      } else if (DATA_TYPES.has(child.type)) {
        const seq = ++number;
        if (!hidden.has(child.id)) {
          out.push({ id: child.id, title: child.title, type: child.type, schema: child, index: out.length, number: seq });
        }
      }
      if (child.children?.length) walk(child);
    }
  };
  walk(root);
  return out;
}

export default function PublicQuery() {
  const { id = '', resultId = '' } = useParams();
  const location = useLocation();
  const urlQuery = useMemo(() => {
    const out: Record<string, string> = {};
    new URLSearchParams(location.search).forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }, [location.search]);

  const [loading, setLoading] = useState(true);
  const [querying, setQuerying] = useState(false);
  const [fatal, setFatal] = useState<string>();
  const [formSchema, setFormSchema] = useState<SurveySchema>();
  const [values, setValues] = useState<Record<string, AnswerValue>>({});
  const [submitted, setSubmitted] = useState<Record<string, AnswerValue>>({});
  const [result, setResult] = useState<PublicQueryView>();

  const formQuestions = useMemo(() => (formSchema ? flattenSchema(formSchema) : []), [formSchema]);
  const passwordField = useMemo(
    () => formQuestions.find((q) => q.id === PASSWORD_FIELD_ID),
    [formQuestions],
  );
  const conditionQuestions = useMemo(
    () => formQuestions.filter((q) => q.id !== PASSWORD_FIELD_ID),
    [formQuestions],
  );
  // 密码单独渲染成 Input.Password，避免后端下发的 FillBlank 明文显示
  const renderSchema = useMemo(() => {
    if (!formSchema) return undefined;
    if (!passwordField) return formSchema;
    return {
      ...formSchema,
      children: (formSchema.children ?? []).filter((child) => child.id !== PASSWORD_FIELD_ID),
    };
  }, [formSchema, passwordField]);

  const getResult = useCallback(
    async (answer: Record<string, AnswerValue>) => {
      setQuerying(true);
      try {
        const res = await post<PublicQueryView>('/api/public/getQueryResult', {
          id,
          resultId,
          answer,
          query: urlQuery,
        });
        setResult(res);
        setSubmitted(answer);
      } catch (e) {
        message.error((e as Error).message);
      } finally {
        setQuerying(false);
      }
    },
    [id, resultId, urlQuery],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setFatal(undefined);
    setResult(undefined);
    setSubmitted({});
    setValues({});
    try {
      const view = await post<PublicQueryVerifyView>('/api/public/loadQuery', {
        id,
        resultId,
        query: urlQuery,
      });
      const schema = view.schema;
      setFormSchema(schema);
      if (schema) {
        const keys = Object.keys(urlQuery);
        const fields = flattenSchema(schema);
        // 链接把全部查询条件都带上了：和老版一样直接出结果（后端会用 query 参数拼条件）
        const covered =
          keys.length > 0 &&
          fields.length > 0 &&
          fields.every((q) => (q.schema.children ?? []).some((child) => keys.includes(child.id)));
        if (covered) {
          await getResult({});
        }
      }
    } catch (e) {
      setFatal((e as Error).message || '查询加载失败');
    } finally {
      setLoading(false);
    }
  }, [id, resultId, urlQuery, getResult]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = () => {
    const filled = conditionQuestions.filter((q) => !isEmptyAnswer(values[q.id], true));
    const hasUrlCondition = Object.keys(urlQuery).some((key) =>
      conditionQuestions.some((q) => (q.schema.children ?? []).some((child) => child.id === key)),
    );
    if (conditionQuestions.length > 0 && filled.length === 0 && !hasUrlCondition) {
      message.error('请至少填写一个查询条件');
      return;
    }

    const missing = formQuestions.filter((q) => {
      if (!q.schema.attribute?.required || !isEmptyAnswer(values[q.id], true)) return false;

      if (
        q.id !== PASSWORD_FIELD_ID &&
        (q.schema.children ?? []).some((child) => urlQuery[child.id] !== undefined)
      ) {
        return false;
      }
      return true;
    });
    if (missing.length > 0) {
      message.error(`请填写「${missing[0].title || missing[0].type}」`);
      return;
    }
    void getResult(values);
  };

  const hiddenIds = useMemo(() => {
    const hidden = new Set<string>();
    Object.entries(result?.fieldPermission ?? {}).forEach(([qId, permission]) => {
      if (permission === 0) hidden.add(qId);
    });
    return hidden;
  }, [result?.fieldPermission]);

  const criteria = useMemo(
    () =>
      conditionQuestions
        .map((q) => {
          const text = formatAnswer(q, submitted[q.id]);
          return text === EMPTY ? undefined : `${q.title || q.type}：${text}`;
        })
        .filter((item): item is string => Boolean(item)),
    [conditionQuestions, submitted],
  );

  const renderFileAnswer = (row: FileAnswerRow) => {
    if (row.mode === 'upload') return <FileAttachmentList fileIds={row.fileIds} />;
    if (row.mode === 'choice') return row.labels.join('、') || EMPTY;
    return row.text || EMPTY;
  };

  const renderAnswerBody = (answer: QueryAnswerView) => {
    const questions = result?.schema
      ? visibleQuestions(result.schema, answer.answer ?? {}, hiddenIds)
      : [];
    if (!questions.length) {
      return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有可展示的题目" />;
    }
    return (
      <div style={{ display: 'grid', gap: 14 }}>
        {questions.map((q) => {
          const value = (answer.answer ?? {})[q.id] as AnswerValue;
          const file = q.type === 'File' ? fileAnswerRow(q.schema, value) : undefined;
          return (
            <div key={q.id} style={{ borderBottom: '1px dashed var(--bp-line-soft)', paddingBottom: 10 }}>
              <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
                {file ? `文件资料题 · ${q.title || '未命名'} · 不计分` : questionHeader(q)}
              </div>
              <div
                style={{
                  marginTop: 4,
                  fontSize: 13,
                  lineHeight: 1.7,
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                }}
              >
                {file ? renderFileAnswer(file) : formatAnswer(q, value)}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const answers = result?.answers ?? [];
  const passwordRaw = values[PASSWORD_FIELD_ID];
  const passwordText =
    passwordRaw && typeof passwordRaw === 'object' && !Array.isArray(passwordRaw)
      ? String((passwordRaw as Record<string, unknown>)[PASSWORD_FIELD_ID] ?? '')
      : '';

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: '32px 16px 64px', boxSizing: 'border-box' }}>
      <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>
        QUERY / 结果查询
      </div>
      <h1
        className="bp-title"
        style={{ fontSize: 20, margin: '6px 0 0', letterSpacing: '0.06em', overflowWrap: 'anywhere' }}
      >
        {formSchema?.title || '公开查询'}
      </h1>
      {formSchema?.description && (
        <div style={{ marginTop: 6, fontSize: 12, lineHeight: 1.7, color: 'var(--bp-text-soft)', overflowWrap: 'anywhere' }}>
          {formSchema.description}
        </div>
      )}

      <hr className="bp-dim" style={{ margin: '14px 0 20px' }} />

      {loading ? (
        <div style={{ padding: 60, textAlign: 'center' }}>
          <Spin />
        </div>
      ) : fatal ? (
        <Alert type="warning" showIcon title="无法打开查询" description={fatal} />
      ) : result ? (
        <Card className="bp-corners bp-card" styles={{ body: { padding: 20 } }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 10,
            }}
          >
            <span style={{ fontSize: 13 }}>查询到 {answers.length} 条符合条件的数据</span>
            <div style={{ flex: 1 }} />
            <Button size="small" onClick={() => setResult(undefined)}>
              重新查询
            </Button>
          </div>

          {criteria.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 6,
                marginBottom: 8,
              }}
            >
              <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>查询条件：</span>
              {criteria.map((item) => (
                <Tag
                  key={item}
                  style={{ marginInlineEnd: 0, whiteSpace: 'normal', overflowWrap: 'anywhere' }}
                >
                  {item}
                </Tag>
              ))}
            </div>
          )}

          <hr className="bp-dim" style={{ margin: '10px 0 14px' }} />

          {answers.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有查询到数据" />
          ) : answers.length === 1 ? (
            <>
              {answers[0].createAt && (
                <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 10 }}>
                  提交时间：{answers[0].createAt}
                </div>
              )}
              {renderAnswerBody(answers[0])}
            </>
          ) : (
            <Tabs
              items={answers.map((answer, index) => ({
                key: answer.answerId || String(index),
                label: answer.createAt || `记录 ${index + 1}`,
                children: renderAnswerBody(answer),
              }))}
            />
          )}
        </Card>
      ) : formSchema ? (
        <Card className="bp-corners bp-card" styles={{ body: { padding: 20 } }}>
          {renderSchema && (
            <SchemaRenderer
              schema={renderSchema}
              values={values}
              onChange={(qId, value) => setValues((prev) => ({ ...prev, [qId]: value }))}
              mode="answer"
            />
          )}

          {passwordField && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'baseline', marginBottom: 6 }}>
                <span style={{ fontSize: 14 }}>{passwordField.title || '查询密码'}</span>
                <span style={{ color: 'var(--bp-orange)' }}>*</span>
              </div>
              <Input.Password
                value={passwordText}
                placeholder="请输入查询密码"
                style={{ maxWidth: 380 }}
                onChange={(e) =>
                  setValues((prev) => ({
                    ...prev,
                    [PASSWORD_FIELD_ID]: { [PASSWORD_FIELD_ID]: e.target.value },
                  }))
                }
                onPressEnter={submit}
              />
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button type="primary" size="large" loading={querying} onClick={submit}>
              {formSchema.attribute?.submitButton || '查询'}
            </Button>
          </div>
        </Card>
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="查询表单不存在" />
      )}
    </div>
  );
}
