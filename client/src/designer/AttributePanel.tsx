import { useMemo } from 'react';
import { Alert, Button, Collapse, Form, Input, InputNumber, Select, Switch, Tag } from 'antd';
import { DATA_TYPES, type Attribute, type QuestionType, type SurveySchema } from '../schema/types';
import type { FlatQuestion } from '../schema/flatten';
import { CALCULATE_TARGET_TYPES } from '../schema/rules/calculate';
import { ATTRIBUTE_GROUPS, attributeSchema, type AttributeField } from './attributeSchema';
import { defaultExamAnswerMode, defaultExamMatchRule } from './defaults';
import RuleEditor from './RuleEditor';
import JumpRuleEditor from './JumpRuleEditor';
import CalculateRuleEditor from './CalculateRuleEditor';
import OptionEditor from './OptionEditor';
import CascaderEditor from './CascaderEditor';
import { optionPlainText } from '../renderer/questions/answers';

export interface RuleCopySource {
  id: string;
  label: string;
  rule: string;
}

export interface AttributePanelProps {
  schema: SurveySchema;
  onChange: (patch: Partial<Attribute>) => void;
  questions?: FlatQuestion[];
  questionsAfter?: FlatQuestion[];
  questionsAll?: FlatQuestion[];
  /** 已有显隐规则的其他题目/题组，用于一键复制显隐规则 */
  visibleRuleSources?: RuleCopySource[];
  onPatchNode?: (patch: Partial<SurveySchema>) => void;
  ownerType?: 'project' | 'repo';
  ownerId?: string;
  scoring?: boolean;
}

const ITEM_STYLE = { marginBottom: 12 };
const MATRIX_TYPES = new Set<QuestionType>(['MatrixRadio', 'MatrixCheckbox', 'MatrixFillBlank', 'MatrixScore', 'MatrixNps']);

const SWITCH_FAMILIES: Array<Array<{ type: QuestionType; label: string }>> = [
  [
    { type: 'Radio', label: '单选' },
    { type: 'Checkbox', label: '多选' },
    { type: 'Select', label: '下拉' },
  ],
  [
    { type: 'FillBlank', label: '单行填空' },
    { type: 'Textarea', label: '多行文本' },
  ],
];

function parseRange(raw?: string): [number | undefined, number | undefined] {
  if (!raw) return [undefined, undefined];
  const m = /[([]\s*(-?\d*\.?\d*)\s*,\s*(-?\d*\.?\d*)\s*[)\]]/.exec(raw);
  if (!m) return [undefined, undefined];
  const min = m[1] !== '' && Number.isFinite(Number(m[1])) ? Number(m[1]) : undefined;
  const max = m[2] !== '' && Number.isFinite(Number(m[2])) ? Number(m[2]) : undefined;
  return [min, max];
}

function formatRange(min?: number, max?: number): string | undefined {
  if (min === undefined && max === undefined) return undefined;
  return `[${min ?? ''},${max ?? ''}]`;
}

/** 数据驱动的属性面板：按题型白名单过滤字段、支持结构节点裁剪、可视化区间与规则复制 */
export function AttributePanel({
  schema,
  onChange,
  questions,
  questionsAfter,
  questionsAll,
  visibleRuleSources,
  onPatchNode,
  ownerType,
  ownerId,
  scoring = true,
}: AttributePanelProps) {
  const attribute: Attribute = schema.attribute ?? {};
  const isDataNode = DATA_TYPES.has(schema.type);
  const isStructureNode =
    schema.type === 'QuestionSet' || schema.type === 'Remark' || schema.type === 'SplitLine';
  const choiceTypes = new Set<QuestionType>(['Radio', 'Checkbox', 'Judge', 'Select']);
  const isChoice = choiceTypes.has(schema.type);
  const isMultiChoice = schema.type === 'Checkbox';
  const isMultipleBlank = schema.type === 'MultipleBlank';
  const showQuickExam = scoring && isDataNode;

  const optionNodes = (schema.children ?? []).filter((child) => child.type === 'Option' || !child.type);
  const answerOptions = optionNodes.map((child, index) => {
    const letter = index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
    return {
      value: child.id,
      label:
        schema.type === 'Judge'
          ? optionPlainText(child.title) || letter
          : letter + '. ' + (optionPlainText(child.title) || '(未填写)'),
    };
  });
  const correctIds = optionNodes
    .filter((child) => Boolean(child.attribute?.examCorrectAnswer))
    .map((child) => child.id);

  const ensureDefaultScoringAttr = (base: Attribute, targetType: QuestionType = schema.type): Attribute => {
    const next: Attribute = { ...base };
    if (!next.examAnswerMode) {
      const mode = defaultExamAnswerMode(targetType);
      if (mode) next.examAnswerMode = mode;
    }
    if (!next.examMatchRule) {
      const matchRule = defaultExamMatchRule(targetType);
      if (matchRule) next.examMatchRule = matchRule;
    }
    return next;
  };

  const patchChoiceAnswer = (ids: string[]) => {
    if (!onPatchNode) return;
    onPatchNode({
      attribute: ensureDefaultScoringAttr(attribute),
      children: (schema.children ?? []).map((child) => ({
        ...child,
        attribute: { ...child.attribute, examCorrectAnswer: ids.includes(child.id) ? '1' : undefined },
      })),
    });
  };

  const answerText =
    (attribute.examCorrectAnswer as string | undefined) ??
    (schema.children?.[0]?.attribute?.examCorrectAnswer as string | undefined) ??
    '';

  const patchTextAnswer = (value: string, index = 0) => {
    const nextAttr = ensureDefaultScoringAttr(attribute);
    if (isMultipleBlank && schema.children?.[index]) {
      if (!onPatchNode) return;
      onPatchNode({
        attribute: nextAttr,
        children: schema.children.map((child, i) =>
          i === index ? { ...child, attribute: { ...child.attribute, examCorrectAnswer: value } } : child,
        ),
      });
      return;
    }
    if (schema.children?.[0] && onPatchNode) {
      onPatchNode({
        attribute: nextAttr,
        children: schema.children.map((child, i) =>
          i === 0 ? { ...child, attribute: { ...child.attribute, examCorrectAnswer: value } } : child,
        ),
      });
      return;
    }
    onChange({ ...nextAttr, examCorrectAnswer: value } as Partial<Attribute>);
  };

  const set = (key: keyof Attribute, value: unknown) => {
    onChange({ [key]: value } as Partial<Attribute>);
  };

  const switchFamily = useMemo(
    () => SWITCH_FAMILIES.find((family) => family.some((item) => item.type === schema.type)),
    [schema.type],
  );

  const renderControl = (field: AttributeField) => {
    const value = attribute[field.key];
    switch (field.control) {
      case 'switch': {
        const checked = field.key === 'addressDetail' ? value !== false : Boolean(value);
        return <Switch checked={checked} onChange={(next) => set(field.key, next)} />;
      }
      case 'number':
        return (
          <InputNumber
            style={{ width: '100%' }}
            value={typeof value === 'number' ? value : undefined}
            onChange={(v) => set(field.key, v ?? undefined)}
          />
        );
      case 'range': {
        const [minVal, maxVal] = parseRange(value as string | undefined);
        const [minLabel, maxLabel] = field.rangeLabels ?? ['最小', '最大'];
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <InputNumber
              style={{ flex: 1 }}
              placeholder={minLabel}
              value={minVal}
              onChange={(v) => set(field.key, formatRange(v ?? undefined, maxVal))}
            />
            <span style={{ color: 'var(--bp-hint)', fontSize: 11 }}>~</span>
            <InputNumber
              style={{ flex: 1 }}
              placeholder={maxLabel}
              value={maxVal}
              onChange={(v) => set(field.key, formatRange(minVal, v ?? undefined))}
            />
          </div>
        );
      }
      case 'select':
        return (
          <Select
            allowClear
            style={{ width: '100%' }}
            placeholder="未设置"
            options={field.options}
            value={value as string | undefined}
            onChange={(v) => set(field.key, v)}
          />
        );
      case 'textarea':
        return (
          <Input.TextArea
            autoSize={{ minRows: 3, maxRows: 8 }}
            value={(value as string | undefined) ?? ''}
            onChange={(e) => set(field.key, e.target.value)}
          />
        );
      default:
        return (
          <Input
            allowClear
            value={(value as string | undefined) ?? ''}
            onChange={(e) => set(field.key, e.target.value)}
          />
        );
    }
  };

  const renderField = (field: AttributeField) => (
    <Form.Item key={field.key} label={field.label} extra={field.hint} style={ITEM_STYLE}>
      {renderControl(field)}
    </Form.Item>
  );

  /** 跳转条件可引用当前题及之前的题 */
  const jumpQuestions = useMemo<FlatQuestion[]>(() => {
    const all = questionsAll ?? [];
    const index = all.findIndex((item) => item.id === schema.id);
    if (index >= 0) return all.slice(0, index + 1);
    const current: FlatQuestion = {
      id: schema.id,
      title: schema.title,
      type: schema.type,
      schema,
      index: questions?.length ?? 0,
    };
    return [...(questions ?? []), current];
  }, [questionsAll, questions, schema]);

  /** 跳转目标只能是当前题之后的数据题 */
  const jumpTargets = useMemo<FlatQuestion[]>(() => {
    if (questionsAfter) return questionsAfter;
    const all = questionsAll ?? [];
    const index = all.findIndex((item) => item.id === schema.id);
    return index >= 0 ? all.slice(index + 1) : [];
  }, [questionsAfter, questionsAll, schema.id]);

  const calculateSources = useMemo<FlatQuestion[]>(
    () => (questionsAll ?? questions ?? []).filter((item) => item.id !== schema.id),
    [questionsAll, questions, schema.id],
  );

  const copyCandidates = useMemo(
    () => (visibleRuleSources ?? []).filter((s) => s.id !== schema.id && s.rule),
    [visibleRuleSources, schema.id],
  );

  /** 规则分组：显隐/必填、跳转、计算都在属性面板内联编辑 */
  const renderRuleGroup = (field: AttributeField) => {
    if (field.key === 'jumpRule') {
      return (
        <div key="jumpRule" style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 12, marginBottom: 6, color: 'var(--bp-text)' }}>{field.label}</div>
          <JumpRuleEditor
            value={attribute.jumpRule}
            questions={jumpQuestions}
            targets={jumpTargets}
            onChange={(next) => set('jumpRule', next)}
          />
        </div>
      );
    }
    if (field.key === 'calculate') {
      const supported = CALCULATE_TARGET_TYPES.has(schema.type);
      return (
        <div key="calculate" style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 12, marginBottom: 6, color: 'var(--bp-text)' }}>{field.label}</div>
          {supported ? (
            <CalculateRuleEditor
              value={attribute.calculate}
              questions={calculateSources}
              onChange={(next) => set('calculate', next)}
            />
          ) : (
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>当前题型不支持自动计算</div>
          )}
        </div>
      );
    }
    return (
      <div key={field.key} style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--bp-text)' }}>{field.label}</span>
          {field.key === 'visibleRule' && copyCandidates.length > 0 && (
            <Select
              size="small"
              placeholder="复制已有规则"
              style={{ width: 132 }}
              value={undefined}
              options={copyCandidates.map((item) => ({ value: item.rule, label: item.label }))}
              onChange={(rule) => {
                if (rule) set('visibleRule', rule);
              }}
            />
          )}
        </div>
        {field.key === 'visibleRule' && schema.type === 'QuestionSet' && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 8, padding: '6px 10px' }}
            title={
              <span style={{ fontSize: 11, lineHeight: 1.5 }}>
                题组显隐生效后，组内全部题目与说明默认跟随一起显隐；如需对单题追加条件，选中该子题单独配置即可。
              </span>
            }
          />
        )}
        <RuleEditor
          value={attribute[field.key] as string | undefined}
          questions={questions ?? []}
          onChange={(next) => set(field.key, next)}
        />
      </div>
    );
  };

  const countConfigured = (fields: AttributeField[]) =>
    fields.filter((f) => {
      const v = attribute[f.key];
      if (f.key === 'addressDetail') return v === false;
      if (typeof v === 'boolean') return v;
      if (typeof v === 'number') return true;
      return typeof v === 'string' && v.trim().length > 0;
    }).length;

  const items = ATTRIBUTE_GROUPS.filter((group) => scoring || group !== '考试')
    .map((group) => {
      const groupFields = attributeSchema
        .filter((f) => f.group === group)
        .filter((f) => !['required', 'examScore', 'examAnalysis'].includes(String(f.key)))
        .filter((f) => !f.types || f.types.includes(schema.type));
      if (groupFields.length === 0) return null;
      const count = countConfigured(groupFields);
      return {
        key: group,
        label: (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span>{group}</span>
            {count > 0 && (
              <Tag color="orange" style={{ margin: 0, fontSize: 10, lineHeight: '16px', paddingInline: 5 }}>
                {count}
              </Tag>
            )}
          </span>
        ),
        children: (
          <div>
            {groupFields.map((field) => (group === '规则' ? renderRuleGroup(field) : renderField(field)))}
          </div>
        ),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return (
    <div className="attribute-panel">
      {onPatchNode && switchFamily && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 10,
            padding: '6px 8px',
            background: 'var(--bp-panel)',
            border: '1px solid var(--bp-line-soft)',
          }}
        >
          <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>快捷切换题型</span>
          <Select
            size="small"
            style={{ width: 120 }}
            value={schema.type}
            options={switchFamily.map((item) => ({ value: item.type, label: item.label }))}
            onChange={(nextType) => {
              const prevDefaultMode = defaultExamAnswerMode(schema.type);
              const nextDefaultMode = defaultExamAnswerMode(nextType);
              const nextDefaultMatchRule = defaultExamMatchRule(nextType);
              const nextAttr: Attribute = { ...attribute };
              if (!nextAttr.examAnswerMode || nextAttr.examAnswerMode === prevDefaultMode) {
                if (nextDefaultMode) nextAttr.examAnswerMode = nextDefaultMode;
              }
              if (nextDefaultMatchRule && !nextAttr.examMatchRule) {
                nextAttr.examMatchRule = nextDefaultMatchRule;
              }
              if (nextType !== 'FillBlank') {
                delete nextAttr.dataType;
                delete nextAttr.scope;
                delete nextAttr.softScope;
                delete nextAttr.numericScale;
              }
              if (nextType !== 'Textarea') {
                delete nextAttr.rows;
              }
              if (nextType !== 'Checkbox') {
                delete nextAttr.answerLimit;
              }
              let nextChildren = schema.children;
              if (schema.type === 'Checkbox' && (nextType === 'Radio' || nextType === 'Select') && schema.children?.length) {
                let keptOne = false;
                nextChildren = schema.children.map((child) => {
                  if (child.attribute?.examCorrectAnswer) {
                    if (!keptOne) {
                      keptOne = true;
                      return child;
                    }
                    const childAttr = { ...(child.attribute ?? {}) };
                    delete childAttr.examCorrectAnswer;
                    return { ...child, attribute: childAttr };
                  }
                  return child;
                });
              }
              onPatchNode({
                type: nextType,
                attribute: nextAttr,
                ...(nextChildren !== schema.children ? { children: nextChildren } : {}),
              });
            }}
          />
        </div>
      )}

      {onPatchNode && isDataNode && !MATRIX_TYPES.has(schema.type) && (
        <OptionEditor
          schema={schema}
          onPatch={onPatchNode}
          ownerType={ownerType}
          ownerId={ownerId}
          questionId={schema.id}
        />
      )}
      {onPatchNode && schema.type === 'Cascader' && <CascaderEditor schema={schema} onPatch={onPatchNode} />}
      {onPatchNode && MATRIX_TYPES.has(schema.type) && <MatrixEditor schema={schema} onPatch={onPatchNode} />}

      <Form layout="vertical" size="small" requiredMark={false}>
        {showQuickExam && isChoice ? (
          <Form.Item label="正确答案" extra="选择题答案存在选项节点上，选中后画布/打印/判分都按它来" style={ITEM_STYLE}>
            <Select
              mode={isMultiChoice ? 'multiple' : undefined}
              allowClear
              placeholder="选择正确选项"
              value={isMultiChoice ? correctIds : (correctIds[0] ?? undefined)}
              onChange={(value) =>
                patchChoiceAnswer(Array.isArray(value) ? value : value ? [value] : [])
              }
              options={answerOptions}
            />
          </Form.Item>
        ) : showQuickExam && isMultipleBlank ? (
          <Form.Item label="正确答案（逐空）" style={ITEM_STYLE}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {(schema.children ?? []).map((child, index) => (
                <Input
                  key={child.id}
                  value={(child.attribute?.examCorrectAnswer as string | undefined) ?? ''}
                  placeholder={'第 ' + (index + 1) + ' 空答案'}
                  onChange={(e) => patchTextAnswer(e.target.value, index)}
                />
              ))}
            </div>
          </Form.Item>
        ) : showQuickExam && ['FillBlank', 'Textarea', 'RichText'].includes(schema.type) ? (
          <Form.Item label="正确答案" style={ITEM_STYLE}>
            <Input
              value={answerText}
              placeholder="填空题/简答题的标准答案"
              onChange={(e) => patchTextAnswer(e.target.value)}
            />
          </Form.Item>
        ) : null}

        {isDataNode && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Form.Item label="必填" style={{ marginBottom: 12 }}>
              <Switch checked={Boolean(attribute.required)} onChange={(checked) => set('required', checked)} />
            </Form.Item>
            {showQuickExam && (
              <Form.Item label="分值" style={{ marginBottom: 12 }}>
                <InputNumber
                  style={{ width: '100%' }}
                  min={0}
                  step={0.5}
                  value={typeof attribute.examScore === 'number' ? attribute.examScore : undefined}
                  onChange={(value) => {
                    const patch: Partial<Attribute> = { examScore: value ?? undefined };
                    if (value !== null && value !== undefined) {
                      if (!attribute.examAnswerMode) {
                        const mode = defaultExamAnswerMode(schema.type);
                        if (mode) patch.examAnswerMode = mode;
                      }
                      if (!attribute.examMatchRule) {
                        const matchRule = defaultExamMatchRule(schema.type);
                        if (matchRule) patch.examMatchRule = matchRule;
                      }
                    }
                    onChange(patch);
                  }}
                />
              </Form.Item>
            )}
          </div>
        )}

        {showQuickExam && (
          <Form.Item label="答案解析" style={{ marginBottom: 12 }}>
            <Input.TextArea
              autoSize={{ minRows: 2, maxRows: 6 }}
              value={(attribute.examAnalysis as string | undefined) ?? ''}
              onChange={(e) => set('examAnalysis', e.target.value)}
            />
          </Form.Item>
        )}

        {items.length > 0 && (
          <Collapse
            key={schema.id}
            size="small"
            defaultActiveKey={isStructureNode ? ['规则'] : []}
            items={items}
          />
        )}
      </Form>
    </div>
  );
}

function MatrixEditor({
  schema,
  onPatch,
}: {
  schema: SurveySchema;
  onPatch: (patch: Partial<SurveySchema>) => void;
}) {
  const rows = schema.row ?? [];
  const columns = schema.dataSource ?? [];
  const nextId = (prefix: string) => prefix + Math.random().toString(36).slice(2, 8);

  const patchRows = (next: { id: string; title: string }[]) => onPatch({ row: next });
  const patchColumns = (next: { label: string; value: string }[]) => {
    const nextIds = new Set(next.map((column) => column.value));
    const children = (schema.children ?? [])
      .filter((child) => nextIds.has(child.id))
      .map((child) => {
        const found = next.find((column) => column.value === child.id);
        return found ? { ...child, title: found.label } : child;
      });
    for (const column of next) {
      if (!children.some((child) => child.id === column.value)) {
        children.push({ id: column.value, title: column.label, type: 'Option', attribute: {} });
      }
    }
    onPatch({ dataSource: next, children });
  };

  return (
    <div style={{ marginBottom: 14, padding: '8px 10px', border: '1px solid var(--bp-line-soft)' }}>
      <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 6 }}>矩阵行</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {rows.map((row, index) => (
          <div key={row.id} style={{ display: 'flex', gap: 6 }}>
            <Input
              size="small"
              value={row.title}
              placeholder={'第 ' + (index + 1) + ' 行'}
              onChange={(e) => patchRows(rows.map((item, i) => (i === index ? { ...item, title: e.target.value } : item)))}
            />
            <Button
              size="small"
              danger
              type="text"
              disabled={rows.length <= 1}
              onClick={() => patchRows(rows.filter((_, i) => i !== index))}
            >
              删除
            </Button>
          </div>
        ))}
        <Button size="small" onClick={() => patchRows([...rows, { id: nextId('row_'), title: '新行' }])}>
          添加行
        </Button>
      </div>

      <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', margin: '10px 0 6px' }}>矩阵列</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {columns.map((column, index) => (
          <div key={column.value} style={{ display: 'flex', gap: 6 }}>
            <Input
              size="small"
              value={column.label}
              placeholder={'第 ' + (index + 1) + ' 列'}
              onChange={(e) =>
                patchColumns(columns.map((item, i) => (i === index ? { ...item, label: e.target.value } : item)))
              }
            />
            <Button
              size="small"
              danger
              type="text"
              disabled={columns.length <= 1}
              onClick={() => patchColumns(columns.filter((_, i) => i !== index))}
            >
              删除
            </Button>
          </div>
        ))}
        <Button
          size="small"
          onClick={() => patchColumns([...columns, { label: '新列', value: nextId('col_') }])}
        >
          添加列
        </Button>
      </div>
    </div>
  );
}

export default AttributePanel;