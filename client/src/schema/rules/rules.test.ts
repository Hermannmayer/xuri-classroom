// 问卷规则引擎与计算公式单元测试。
import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate, parseRef, resolveRef } from './engine';
import { buildCalculateRule, calculateValue, parseCalculateRule } from './calculate';

test('parseRef and resolveRef handle prefixes, defaults and nested options', () => {
  assert.deepEqual(parseRef('#{q1.o1}'), {
    raw: '#{q1.o1}',
    prefix: '',
    qId: 'q1',
    oId: 'o1',
    subId: undefined,
    defaultValue: undefined,
  });
  assert.equal(parseRef('#{}'), undefined);
  assert.equal(parseRef('plain'), undefined);

  const ctx = {
    values: { q1: { o1: true }, q2: { b1: '12' }, empty: '' },
    displays: { q1: 'visible', h1: 'hidden' },
    scores: { q1: 5 },
    titles: { q1: '第一题' },
  };
  assert.equal(resolveRef(parseRef('#{q1.o1}')!, ctx), true);
  assert.equal(resolveRef(parseRef('#{q1.o2}')!, ctx), false);
  assert.equal(resolveRef(parseRef('#{+q1}')!, ctx), true);
  assert.equal(resolveRef(parseRef('#{+empty}')!, ctx), false);
  assert.equal(resolveRef(parseRef('#{-h1}')!, ctx), false);
  assert.equal(resolveRef(parseRef('#{$q1}')!, ctx), 5);
  assert.equal(resolveRef(parseRef('#{_q1}')!, ctx), '第一题');
  assert.equal(resolveRef(parseRef('#{missing|fallback}')!, ctx), 'fallback');
});

test('evaluate supports AND/OR/NOT, comparisons and fails gracefully on invalid syntax', () => {
  const ctx = { values: { age: '20', city: { hz: true }, tags: { vip: true } } };
  assert.deepEqual(evaluate('AND(#{age} > 18, #{city.hz})', ctx), { success: true, result: true });
  assert.deepEqual(evaluate('OR(#{age} < 18, #{tags.vip})', ctx), { success: true, result: true });
  assert.deepEqual(evaluate('NOT(#{age} == 19)', ctx), { success: true, result: true });
  assert.deepEqual(evaluate('', ctx), { success: true, result: false });
  assert.equal(evaluate('AND(#{age} > 18', ctx).success, false);
});

test('calculateValue handles sum/avg/product/max/min/count, precision and empty sources', () => {
  const raw = buildCalculateRule({ operation: 'avg', questionIds: ['a', 'b', 'c'], coefficient: 2, precision: 2 });
  assert.ok(raw);
  const parsed = parseCalculateRule(raw)!;
  const map: Record<string, unknown> = { a: '10', b: { x: 20 }, c: 5 };
  assert.equal(calculateValue(parsed, (id) => map[id]), 23.33);

  assert.equal(calculateValue({ operation: 'sum', questionIds: ['m1', 'm2'], coefficient: 1, precision: 0 }, () => undefined), undefined);
  assert.equal(calculateValue({ operation: 'product', questionIds: ['a', 'b'], coefficient: 1, precision: 0 }, (id) => (id === 'a' ? 3 : 4)), 12);
  assert.equal(calculateValue({ operation: 'max', questionIds: ['a', 'b'], coefficient: 1, precision: 0 }, (id) => (id === 'a' ? 3 : 9)), 9);
  assert.equal(calculateValue({ operation: 'min', questionIds: ['a', 'b'], coefficient: 1, precision: 0 }, (id) => (id === 'a' ? 3 : 9)), 3);
  assert.equal(calculateValue({ operation: 'count', questionIds: ['a', 'b', 'c'], coefficient: 1, precision: 0 }, (id) => map[id]), 3);
  assert.equal(parseCalculateRule('not json'), undefined);
  assert.equal(parseCalculateRule('{"operation":"evil"}'), undefined);
});
