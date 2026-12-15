import { useMemo } from 'react';
import { Badge, Button, Popover, Tag } from 'antd';
import { CheckCircleOutlined, ExclamationCircleOutlined } from '@ant-design/icons';
import { DATA_TYPES, type QuestionType, type SurveySchema } from '../../../schema/types';
import { parseJumpRule } from '../../../schema/rules/jump';
import { parseCalculateRule } from '../../../schema/rules/calculate';
import { parseRule } from '../../../schema/rules/buildExpression';

export interface DiagnosticIssue {
  nodeId: string;
  label: string;
  reason: string;
  level: 'warning' | 'info';
}

const OBJECTIVE_TYPES = new Set<QuestionType>(['Radio', 'Checkbox', 'Judge', 'Select']);

function collectIssues(root: SurveySchema, scoringEnabled: boolean): DiagnosticIssue[] {
  const issues: DiagnosticIssue[] = [];
  const allIds = new Set<string>();
  const optionIdsByQuestion = new Map<string, Set<string>>();
  const walkIds = (nodes?: SurveySchema[]) => {
    for (const n of nodes ?? []) {
      allIds.add(n.id);
      if (DATA_TYPES.has(n.type)) {
        const optIds = new Set<string>();
        for (const c of n.children ?? []) {
          if (c.id) optIds.add(c.id);
        }
        for (const d of n.dataSource ?? []) {
          if (d.value) optIds.add(d.value);
        }
        optionIdsByQuestion.set(n.id, optIds);
      }
      walkIds(n.children);
    }
  };
  walkIds(root.children);

  const checkRuleConditions = (raw: string | undefined, ruleName: string, nodeId: string, label: string) => {
    const parsed = parseRule(raw);
    if (!parsed?.conditionItem?.length) return;
    let missingQ = false;
    let missingO = false;
    for (const item of parsed.conditionItem) {
      if (item.qId && !allIds.has(item.qId)) {
        missingQ = true;
      } else if (item.qId && Array.isArray(item.oId) && item.oId.length > 0) {
        const validOpts = optionIdsByQuestion.get(item.qId);
        if (validOpts && item.oId.some((oid) => oid && !validOpts.has(oid))) {
          missingO = true;
        }
      }
    }
    if (missingQ) {
      issues.push({ nodeId, label, reason: `${ruleName}引用了已删除的题目`, level: 'warning' });
    }
    if (missingO) {
      issues.push({ nodeId, label, reason: `${ruleName}引用了已删除的选项`, level: 'warning' });
    }
  };

  let qIndex = 0;
  const walk = (nodes?: SurveySchema[]) => {
    for (const n of nodes ?? []) {
      const isData = DATA_TYPES.has(n.type);
      if (isData) qIndex += 1;
      const label = n.title?.trim() || (isData ? `第 ${qIndex} 题` : n.type);

      if (n.type === 'QuestionSet' && !(n.children?.length)) {
        issues.push({ nodeId: n.id, label: `题组「${label}」`, reason: '题组内暂无题目', level: 'info' });
      }

      if (scoringEnabled && isData) {
        const score = n.attribute?.examScore;
        if (typeof score !== 'number' || score <= 0) {
          issues.push({ nodeId: n.id, label: `第 ${qIndex} 题「${label}」`, reason: '未设置分值', level: 'warning' });
        }
        if (OBJECTIVE_TYPES.has(n.type)) {
          const hasCorrect = (n.children ?? []).some((c) => Boolean(c.attribute?.examCorrectAnswer));
          if (!hasCorrect) {
            issues.push({ nodeId: n.id, label: `第 ${qIndex} 题「${label}」`, reason: '未设置正确答案', level: 'warning' });
          }
        }
      }

      checkRuleConditions(n.attribute?.visibleRule, '显隐规则', n.id, label);
      checkRuleConditions(n.attribute?.requiredRule, '必填规则', n.id, label);
      checkRuleConditions(n.attribute?.jumpRule, '跳转规则', n.id, label);
      const jmp = parseJumpRule(n.attribute?.jumpRule);
      if (jmp?.targetQuestionId && !allIds.has(jmp.targetQuestionId)) {
        issues.push({ nodeId: n.id, label, reason: '跳转目标指向已删除的题目', level: 'warning' });
      }
      const calc = parseCalculateRule(n.attribute?.calculate);
      if (calc?.questionIds?.some((qid) => !allIds.has(qid))) {
        issues.push({ nodeId: n.id, label, reason: '计算规则引用了已删除的题目', level: 'warning' });
      }

      if (n.children?.length && n.type !== 'Radio' && n.type !== 'Checkbox' && n.type !== 'Judge' && n.type !== 'Select') {
        walk(n.children);
      }
    }
  };
  walk(root.children);
  return issues;
}

/** 顶部工具栏轻量试卷体检：非阻断提示，点击条目可直接定位到对应题目/题组 */
export default function EditorDiagnostics({
  survey,
  scoringEnabled,
  onSelect,
}: {
  survey: SurveySchema;
  scoringEnabled: boolean;
  onSelect: (nodeId: string) => void;
}) {
  const issues = useMemo(() => collectIssues(survey, scoringEnabled), [survey, scoringEnabled]);

  const content = issues.length === 0 ? (
    <div style={{ padding: '4px 2px', fontSize: 12, color: 'var(--bp-text-soft)', display: 'flex', alignItems: 'center', gap: 6 }}>
      <CheckCircleOutlined style={{ color: '#52c41a' }} />
      未发现缺分值、缺答案、空题组或失效规则
    </div>
  ) : (
    <div style={{ maxWidth: 340, maxHeight: 300, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
      {issues.map((issue, idx) => (
        <div
          key={`${issue.nodeId}-${idx}`}
          onClick={() => onSelect(issue.nodeId)}
          style={{
            padding: '6px 8px',
            border: '1px solid var(--bp-line-soft)',
            cursor: 'pointer',
            fontSize: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{issue.label}</span>
          <Tag color={issue.level === 'warning' ? 'orange' : 'blue'} style={{ margin: 0, fontSize: 11, flexShrink: 0 }}>
            {issue.reason}
          </Tag>
        </div>
      ))}
    </div>
  );

  return (
    <Popover title={`试卷体检（${issues.length} 项提醒）`} content={content} trigger="click" placement="bottomRight">
      <Badge count={issues.length} size="small" overflowCount={99} offset={[-2, 2]}>
        <Button
          icon={issues.length > 0 ? <ExclamationCircleOutlined /> : <CheckCircleOutlined />}
          style={issues.length > 0 ? { color: 'var(--bp-orange)' } : undefined}
        >
          体检
        </Button>
      </Badge>
    </Popover>
  );
}
