import { DATA_TYPES, type QuestionType, type SurveySchema } from '../types';
import type { AnswerValue } from '../../renderer/types';
import { evaluateVisible } from './engine';

export interface VisibilityNode {
  id: string;
  type: QuestionType;
  parentId?: string;
  visibleRule?: string;
  title?: string;
  /** 标记是否为作答题（DATA_TYPES 或可作答的 File 题），用于判断空题组自动隐藏 */
  isQuestion?: boolean;
}

/** 从完整 SurveySchema 树收集所有带父题组关系的节点（包含题组/说明/分割线/文件资料/作答题） */
export function collectVisibilityNodes(root?: SurveySchema): VisibilityNode[] {
  if (!root?.children?.length) return [];
  const out: VisibilityNode[] = [];
  const walk = (node: SurveySchema, parentSetId?: string) => {
    for (const child of node.children ?? []) {
      const isData = DATA_TYPES.has(child.type);
      const isAnswerableFile =
        child.type === 'File' &&
        ['upload', 'text', 'choice'].includes(String(child.attribute?.answerMode ?? ''));
      if (
        isData ||
        child.type === 'File' ||
        child.type === 'QuestionSet' ||
        child.type === 'Remark' ||
        child.type === 'SplitLine'
      ) {
        out.push({
          id: child.id,
          type: child.type,
          parentId: parentSetId,
          visibleRule: child.attribute?.visibleRule,
          title: child.title,
          isQuestion: isData || isAnswerableFile,
        });
      }
      const nextParent = child.type === 'QuestionSet' ? child.id : parentSetId;
      if (child.children?.length) walk(child, nextParent);
    }
  };
  walk(root);
  return out;
}

/**
 * 含层级继承与空题组收起的显隐求值：
 * 1. 所有节点（含题组/说明/分割线）均参与 visibleRule 求值，并向后续/依赖规则传播 displays 状态；
 * 2. 任意祖先题组隐藏时，后代节点自动继承隐藏（实现“父题组可见 AND 子题规则成立”）；
 * 3. 若题组下存在作答题但全部隐藏，自动隐藏该题组标头，避免出现空壳虚线框。
 */
export function evaluateHierarchyVisible(
  nodes: VisibilityNode[],
  values: Record<string, AnswerValue>,
  initialDisplays?: Record<string, boolean>,
): Record<string, boolean> {
  const rules: Record<string, string | undefined> = {};
  const titles: Record<string, string> = {};
  const parentMap = new Map<string, string>();

  for (const node of nodes) {
    if (node.title) titles[node.id] = node.title;
    if (node.visibleRule) rules[node.id] = node.visibleRule;
    if (node.parentId) parentMap.set(node.id, node.parentId);
  }

  const displays: Record<string, string | undefined> = {};
  for (const node of nodes) {
    displays[node.id] = initialDisplays?.[node.id] === false ? 'hidden' : 'visible';
  }

  let effective: Record<string, boolean> = {};

  for (let pass = 0; pass < 3; pass += 1) {
    const raw: Record<string, boolean> = {};
    for (const node of nodes) {
      const rule = rules[node.id];
      if (!rule) continue;
      const evaluated = evaluateVisible({ [node.id]: rule }, { values, titles, displays });
      if (Object.prototype.hasOwnProperty.call(evaluated, node.id)) {
        raw[node.id] = evaluated[node.id];
        displays[node.id] = raw[node.id] === false ? 'hidden' : 'visible';
      }
    }

    const nextEffective: Record<string, boolean> = {};

    // 1. 自顶向下：继承祖先题组的隐藏状态
    for (const node of nodes) {
      let visible = raw[node.id] !== false;
      if (visible) {
        let cursor = parentMap.get(node.id);
        const seen = new Set<string>([node.id]);
        while (cursor && !seen.has(cursor)) {
          seen.add(cursor);
          if (raw[cursor] === false) {
            visible = false;
            break;
          }
          cursor = parentMap.get(cursor);
        }
      }
      nextEffective[node.id] = visible;
    }

    // 2. 自底向上：若题组包含作答题但所有作答题均不可见，自动隐藏该题组标头
    const setStats = new Map<string, { totalQuestions: number; visibleQuestions: number }>();
    for (const node of nodes) {
      if (node.type === 'QuestionSet') {
        setStats.set(node.id, { totalQuestions: 0, visibleQuestions: 0 });
      }
    }
    for (const node of nodes) {
      if (!node.isQuestion) continue;
      let cursor = parentMap.get(node.id);
      const seen = new Set<string>([node.id]);
      while (cursor && !seen.has(cursor)) {
        seen.add(cursor);
        const stat = setStats.get(cursor);
        if (stat) {
          stat.totalQuestions += 1;
          if (nextEffective[node.id] !== false) stat.visibleQuestions += 1;
        }
        cursor = parentMap.get(cursor);
      }
    }
    for (const [setId, stat] of setStats.entries()) {
      if (stat.totalQuestions > 0 && stat.visibleQuestions === 0) {
        nextEffective[setId] = false;
      }
    }

    let changed = false;
    for (const node of nodes) {
      const nextDisp = nextEffective[node.id] === false ? 'hidden' : 'visible';
      if (displays[node.id] !== nextDisp) {
        displays[node.id] = nextDisp;
        changed = true;
      }
    }
    effective = nextEffective;
    if (!changed) break;
  }

  return effective;
}
