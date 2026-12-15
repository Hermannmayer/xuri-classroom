import { Fragment, memo, useCallback, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import RichTextContent from '../components/RichTextContent';
import { flattenSchema } from '../schema/flatten';
import { DATA_TYPES, type SurveySchema } from '../schema/types';
import { getQuestionComponent } from './registry';
import { TitleContent } from './questions/shared';
import type { AnswerValue, RenderMode } from './types';

export interface SchemaRendererProps {
  schema: SurveySchema;
  values: Record<string, AnswerValue>;
  onChange: (qId: string, value: AnswerValue) => void;
  mode: RenderMode;

  displays?: Record<string, boolean>;

  numberOffset?: number;
}

const styles = {
  question: { marginBottom: 20 },
  titleRow: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  title: { fontSize: 14, lineHeight: 1.5 },
  required: { color: 'var(--bp-orange)' },
  description: {
    marginTop: 4,
    fontSize: 12,
    color: 'var(--bp-text-soft)',
    whiteSpace: 'pre-wrap',
  },
  body: { marginTop: 8 },
  group: {
    border: '1px dashed var(--bp-line)',
    padding: '14px 16px 2px',
    marginBottom: 20,
  },
  groupTitle: {
    fontSize: 11,
    letterSpacing: '0.16em',
    textTransform: 'uppercase',
    color: 'var(--bp-text-soft)',
    marginBottom: 12,
  },
  remark: { marginBottom: 16, fontSize: 13, lineHeight: 1.7 },
  splitLine: {
    border: 0,
    borderTop: '1px dashed var(--bp-line)',
    margin: '2px 0 20px',
  },
  placeholder: {
    border: '1px dashed var(--bp-orange)',
    color: 'var(--bp-orange)',
    padding: '10px 12px',
    fontSize: 11,
    letterSpacing: '0.08em',
  },
} satisfies Record<string, CSSProperties>;

interface QuestionNodeProps {
  node: SurveySchema;
  value: AnswerValue;
  onChange: (qId: string, value: AnswerValue) => void;
  mode: RenderMode;
  number?: number;
}

const QuestionNode = memo(function QuestionNode({ node, value, onChange, mode, number }: QuestionNodeProps) {
  const handleChange = useCallback(
    (nextValue: AnswerValue) => onChange(node.id, nextValue),
    [onChange, node.id],
  );

  const Question = getQuestionComponent(node.type);
  if (Question) {
    return (
      <div style={styles.question} data-qid={node.id} data-type={node.type}>
        <Question schema={node} value={value} onChange={handleChange} mode={mode} number={number} />
      </div>
    );
  }

  return (
    <div style={styles.question} data-qid={node.id} data-type={node.type}>
      <div style={styles.titleRow}>
        {number !== undefined && <span className="bp-tag sk-question-number">{number}</span>}
        <span style={styles.title}>
          <TitleContent schema={node} />
        </span>
        {node.attribute?.required && <span style={styles.required}>*</span>}
      </div>
      {node.description && (
        <RichTextContent html={node.description} style={{ ...styles.description, whiteSpace: 'pre-wrap' }} />
      )}
      <div style={styles.body}>
        <div style={styles.placeholder} data-unregistered={node.type}>
          [未注册题型] {node.type}
        </div>
      </div>
    </div>
  );
});

export function SchemaRenderer({ schema, values, onChange, mode, displays, numberOffset = 0 }: SchemaRendererProps) {
  const [collapsedSets, setCollapsedSets] = useState<Record<string, boolean>>({});
  const toggleSetCollapse = (setId: string) =>
    setCollapsedSets((prev) => ({ ...prev, [setId]: !prev[setId] }));
  const numbers = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of flattenSchema(schema)) {
      if (q.number !== undefined) map.set(q.id, q.number + numberOffset);
    }
    return map;
  }, [schema, numberOffset]);

  function renderNodes(nodes?: SurveySchema[]): ReactNode[] {
    return (nodes ?? []).map(renderNode);
  }

  function renderNode(node: SurveySchema): ReactNode {
    if (displays?.[node.id] === false) return null;

    if (!DATA_TYPES.has(node.type)) {
      switch (node.type) {
        case 'QuestionSet': {
          const isEdit = mode === 'edit';
          const collapsed = isEdit && Boolean(collapsedSets[node.id]);
          const childCount = node.children?.length ?? 0;
          const hasVisibleRule = Boolean(node.attribute?.visibleRule);
          return (
            <section key={node.id} style={styles.group} data-node-id={node.id} data-qid={node.id} data-type={node.type}>
              {(node.title || isEdit) ? (
                <div
                  style={{
                    ...styles.groupTitle,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {node.title ? <TitleContent schema={node} /> : <span style={{ color: 'var(--bp-hint)' }}>未命名题组</span>}
                  </div>
                  {isEdit && (
                    <div
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 400 }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {hasVisibleRule && (
                        <span
                          style={{
                            padding: '1px 6px',
                            border: '1px solid var(--bp-blue)',
                            color: 'var(--bp-blue)',
                            fontSize: 10,
                          }}
                        >
                          条件显隐
                        </span>
                      )}
                      <span style={{ color: 'var(--bp-hint)' }}>共 {childCount} 项</span>
                      <button
                        type="button"
                        onClick={() => toggleSetCollapse(node.id)}
                        style={{
                          border: '1px solid var(--bp-line)',
                          background: 'var(--bp-panel)',
                          color: 'var(--bp-text-soft)',
                          padding: '1px 8px',
                          fontSize: 11,
                          cursor: 'pointer',
                        }}
                      >
                        {collapsed ? '展开' : '折叠'}
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
              {collapsed ? (
                <div style={{ padding: '6px 4px', fontSize: 11, color: 'var(--bp-hint)' }}>
                  已折叠 {childCount} 个子项，点击右上角「展开」查看或编辑
                </div>
              ) : childCount === 0 && isEdit ? (
                <div
                  style={{
                    padding: '14px 12px',
                    border: '1px dashed var(--bp-line-soft)',
                    color: 'var(--bp-hint)',
                    fontSize: 12,
                    textAlign: 'center',
                    lineHeight: 1.7,
                  }}
                >
                  空题组：保持本题组选中后，点击左侧题型即可直接向组内加题；
                  <br />
                  在右侧「规则 → 显隐规则」可控制整组及组内题目一起显隐。
                </div>
              ) : (
                renderNodes(node.children)
              )}
            </section>
          );
        }
        case 'Remark':
          return (
            <div key={node.id} data-qid={node.id} data-type={node.type}>
              {node.attribute?.content ? (
                <RichTextContent html={node.attribute.content} style={styles.remark} />
              ) : (
                <div style={{ ...styles.remark, color: 'var(--bp-hint)' }}>（空说明）</div>
              )}
            </div>
          );
        case 'SplitLine':
          return (
            <div key={node.id} data-qid={node.id} data-type={node.type}>
              <hr style={styles.splitLine} />
            </div>
          );
        case 'File': {
          const FileQuestion = getQuestionComponent(node.type);
          if (!FileQuestion) return <Fragment key={node.id}>{renderNodes(node.children)}</Fragment>;
          return (
            <QuestionNode
              key={node.id}
              node={node}
              value={values[node.id]}
              onChange={onChange}
              mode={mode}
              number={numbers.get(node.id)}
            />
          );
        }
        default:
          return <Fragment key={node.id}>{renderNodes(node.children)}</Fragment>;
      }
    }

    return (
      <QuestionNode
        key={node.id}
        node={node}
        value={values[node.id]}
        onChange={onChange}
        mode={mode}
        number={numbers.get(node.id)}
      />
    );
  }

  return <div className="sk-renderer">{renderNodes(schema.children)}</div>;
}

export default SchemaRenderer;
