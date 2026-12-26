// 答题页纯逻辑计算：流程节点树构建、计算规则依赖过滤与跳转/结束规则求值。
import { DATA_TYPES, type SurveySchema } from '../../schema/types';
import type { FlatQuestion } from '../../schema/flatten';
import { isEmptyAnswer } from '../../schema/empty';
import { evaluate, evaluateRule, type EvalContext } from '../../schema/rules/engine';
import { parseRule } from '../../schema/rules/buildExpression';
import { evaluateJump, parseJumpRule, type JumpRuleConfig } from '../../schema/rules/jump';
import {
  CALCULATE_TARGET_TYPES,
  parseCalculateRule,
  type CalculateRuleConfig,
} from '../../schema/rules/calculate';
import type { PublicProjectView } from '../../schema/project';
import type { AnswerValue } from '../../renderer/types';
import {
  fileAnswerable,
  materialSchemaFromOutline,
  structureNodeForCanvas,
  structureSchemaFromOutline,
  type AnswerFlowNode,
  type AnswerOutlineItem,
} from './answerHelpers';

export function buildAnswerFlowNodes(
  project: PublicProjectView | undefined,
  questionCache: Record<string, SurveySchema>,
): AnswerFlowNode[] {
  if (project?.survey?.children?.length) {
    const nodes: AnswerFlowNode[] = [];
    let number = 0;
    let index = 0;
    const walk = (node: SurveySchema, parentSetId?: string) => {
      for (const child of node.children ?? []) {
        if (DATA_TYPES.has(child.type)) {
          number += 1;
          nodes.push({
            kind: 'question',
            parentId: parentSetId,
            question: { id: child.id, title: child.title, type: child.type, schema: child, index, number },
          });
          index += 1;
        } else if (child.type === 'File') {
          if (fileAnswerable(child.attribute?.answerMode)) {
            nodes.push({
              kind: 'question',
              parentId: parentSetId,
              question: { id: child.id, title: child.title, type: child.type, schema: child, index },
            });
            index += 1;
          } else {
            nodes.push({ kind: 'material', parentId: parentSetId, schema: child });
          }
        } else if (child.type === 'Remark' || child.type === 'SplitLine' || child.type === 'QuestionSet') {
          nodes.push({ kind: 'structure', parentId: parentSetId, schema: structureNodeForCanvas(child) });
        }
        const nextParent = child.type === 'QuestionSet' ? child.id : parentSetId;
        if (child.children?.length) walk(child, nextParent);
      }
    };
    walk(project.survey);
    return nodes;
  }
  return (project?.outline ?? []).map<AnswerFlowNode>((item: AnswerOutlineItem, index) => {
    if (item.type === 'Remark' || item.type === 'SplitLine' || item.type === 'QuestionSet') {
      return { kind: 'structure', parentId: item.parentId, schema: structureSchemaFromOutline(item) };
    }
    if (item.type === 'File') {
      const cached = questionCache[item.id];
      if (!cached && !fileAnswerable(item.answerMode)) {
        return { kind: 'material', parentId: item.parentId, schema: materialSchemaFromOutline(item) };
      }
      const base = cached ?? materialSchemaFromOutline(item);
      const schema: SurveySchema = cached
        ? cached
        : {
            ...base,
            attribute: {
              ...base.attribute,
              required: item.required,
              ...(item.visibleRule ? { visibleRule: item.visibleRule } : {}),
            },
          };
      if (fileAnswerable(schema.attribute?.answerMode)) {
        return {
          kind: 'question',
          parentId: item.parentId,
          question: { id: item.id, title: schema.title || '文件资料', type: item.type, schema, index },
        };
      }
      return { kind: 'material', parentId: item.parentId, schema };
    }
    const schema: SurveySchema =
      questionCache[item.id] ?? {
        id: item.id,
        title: `第 ${item.number} 题`,
        type: item.type,
        attribute: {
          required: item.required,
          ...(item.visibleRule ? { visibleRule: item.visibleRule } : {}),
        },
        children: [],
      };
    return {
      kind: 'question',
      parentId: item.parentId,
      question: {
        id: item.id,
        title: schema.title || `第 ${item.number} 题`,
        type: item.type,
        schema,
        index,
        number: item.number,
      },
    };
  });
}

export function buildJumpRulesMap(flatQuestions: FlatQuestion[]): Map<string, JumpRuleConfig> {
  const rules = new Map<string, JumpRuleConfig>();
  for (const question of flatQuestions) {
    const rule = parseJumpRule(question.schema.attribute?.jumpRule);
    if (rule) rules.set(question.id, rule);
  }
  return rules;
}

export function buildCalculateRulesList(flatQuestions: FlatQuestion[]) {
  const byId = new Map<string, CalculateRuleConfig>();
  for (const question of flatQuestions) {
    const rule = parseCalculateRule(question.schema.attribute?.calculate);
    if (rule && rule.questionIds.length) byId.set(question.id, rule);
  }
  const dependsOn = (sourceId: string, targetId: string, seen: Set<string>): boolean => {
    if (sourceId === targetId) return true;
    if (seen.has(sourceId)) return false;
    seen.add(sourceId);
    const source = byId.get(sourceId);
    return source ? source.questionIds.some((id) => dependsOn(id, targetId, seen)) : false;
  };
  const list: { id: string; schema: SurveySchema; rule: CalculateRuleConfig }[] = [];
  for (const question of flatQuestions) {
    const rule = byId.get(question.id);
    if (!rule || !CALCULATE_TARGET_TYPES.has(question.type)) continue;
    const questionIds = rule.questionIds.filter((sourceId) => {
      const keep = !dependsOn(sourceId, question.id, new Set());
      if (!keep) console.warn('计算规则的来源题目存在自引用或循环引用，已跳过：' + sourceId);
      return keep;
    });
    if (!questionIds.length) continue;
    list.push({ id: question.id, schema: question.schema, rule: { ...rule, questionIds } });
  }
  return list;
}

export function evalRuleExprText(
  raw: string | undefined,
  ctx: EvalContext,
): { configured: boolean; passed: boolean } {
  if (!raw || !raw.trim()) return { configured: false, passed: false };
  const parsed = parseRule(raw);
  if (parsed) {
    const res = evaluateRule(parsed, ctx);
    return { configured: true, passed: res.success && res.result };
  }
  const res = evaluate(raw, ctx);
  return { configured: true, passed: res.success && res.result };
}

export function computeJumpFlowState(opts: {
  flatQuestions: FlatQuestion[];
  displays: Record<string, boolean>;
  jumpRules: Map<string, JumpRuleConfig>;
  values: Record<string, AnswerValue>;
  ruleTitles: Record<string, string>;
  displaysForEngine: Record<string, string>;
}): { skipped: Set<string>; autoEndId?: string } {
  const { flatQuestions, displays, jumpRules, values, ruleTitles, displaysForEngine } = opts;
  const skipped = new Set<string>();
  let autoEndId: string | undefined;
  const ctx: EvalContext = { values, titles: ruleTitles, displays: displaysForEngine };
  const indexById = new Map(flatQuestions.map((q, idx) => [q.id, idx]));

  for (let i = 0; i < flatQuestions.length; i += 1) {
    const q = flatQuestions[i];
    if (displays[q.id] === false || skipped.has(q.id)) continue;

    const finishEval = evalRuleExprText(q.schema.attribute?.finishRule, ctx);
    if (finishEval.configured && finishEval.passed) {
      autoEndId = q.id;
      break;
    }

    const rule = jumpRules.get(q.id);
    if (!rule || isEmptyAnswer(values[q.id], true)) continue;
    const jump = evaluateJump(rule, ctx);
    if (!jump) continue;
    if (jump.end) {
      autoEndId = q.id;
      break;
    }
    const targetIdx = indexById.get(jump.targetQuestionId ?? '') ?? -1;
    if (targetIdx > i) {
      for (let k = i + 1; k < targetIdx; k += 1) {
        skipped.add(flatQuestions[k].id);
      }
    }
  }

  return { skipped, autoEndId };
}
