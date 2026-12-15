/** 规则配置 → 表达式字符串 */

export interface ConditionItem {
  qId: string;
  condition: 'CHECKED' | 'UNCHECKED' | 'ANSWERED' | 'NOT_ANSWERED' | 'SHOW' | 'HIDE' | '>' | '<' | '==';
  oId?: string[];
  compare?: string;
}

export interface RuleConfig {
  conditionLogic: 'AND' | 'OR';
  conditionItem: ConditionItem[];
}

function escapeCompare(raw: string): string {
  return raw.replace(/([,()\\])/g, '\\$1');
}

/** 输出形如 `AND(OR(#{q1.o1} ,#{q1.o2}) ,NOT(#{+q2}))` */
export function buildExpression(rule: RuleConfig): string {
  const parts: string[] = [];

  for (const item of rule.conditionItem) {
    const { qId, condition } = item;

    if (condition === 'CHECKED' || condition === 'UNCHECKED') {
      const oIds = (item.oId ?? []).filter(Boolean);
      if (oIds.length === 0) continue;
      const options = oIds.map((o) => `#{${qId}.${o}}`).join(' ,');
      if (condition === 'CHECKED') {
        parts.push(oIds.length === 1 ? options : `OR(${options})`);
      } else {
        parts.push(oIds.length === 1 ? `NOT(${options})` : `NOT(OR(${options}))`);
      }
    } else if (condition === 'ANSWERED') {
      parts.push(`AND(#{+${qId}})`);
    } else if (condition === 'NOT_ANSWERED') {
      parts.push(`NOT(#{+${qId}})`);
    } else if (condition === 'SHOW') {
      parts.push(`AND(#{-${qId}})`);
    } else if (condition === 'HIDE') {
      parts.push(`NOT(#{-${qId}})`);
    } else if (condition === '>' || condition === '<' || condition === '==') {
      parts.push(`#{${qId}} ${condition} ${escapeCompare(item.compare ?? '')}`);
    }
  }

  if (parts.length === 0) return '';
  return rule.conditionLogic === 'AND' ? `AND(${parts.join(' ,')})` : `OR(${parts.join(' ,')})`;
}


export function parseRule(raw?: string | RuleConfig | null): RuleConfig | undefined {
  if (!raw) return undefined;
  if (typeof raw !== 'string') return raw;
  try {
    const parsed = JSON.parse(raw) as RuleConfig;
    if (parsed && Array.isArray(parsed.conditionItem)) return parsed;
    return undefined;
  } catch {
    return undefined;
  }
}
