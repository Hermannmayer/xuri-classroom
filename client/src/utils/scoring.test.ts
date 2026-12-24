// 前端评分辅助、答题卡分组与中文自然排序单元测试。
import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_SCORE, countsAsAttempt, formatRank, formatScore, isManualGraded, matchFreeText, sameOptionSet } from './scoring';
import { groupAnswerSheetItems } from './answerSheet';
import { naturalCompareZh, sortByNaturalName } from './naturalSort';

test('scoring helpers match backend semantics', () => {
  assert.equal(matchFreeText('  Java  Script ', 'java script', { ignoreCase: true }), true);
  assert.equal(matchFreeText('京', '北京\n上海', { rule: 'contain' }), true);
  assert.equal(matchFreeText('', '北京'), false);
  assert.equal(sameOptionSet(['b', 'a'], ['a', 'b']), true);
  assert.equal(sameOptionSet(['a'], ['a', 'b']), false);
  assert.equal(isManualGraded({ examAnswerMode: 'manual' }), true);
  assert.equal(isManualGraded({ examAnswerMode: 'onlyOne' }), false);
  assert.equal(countsAsAttempt(0), false);
  assert.equal(countsAsAttempt(1), true);
  assert.equal(formatScore(0), '0');
  assert.equal(formatScore(Number.NaN), EMPTY_SCORE);
  assert.equal(formatRank(0), EMPTY_SCORE);
  assert.equal(formatRank(3), '3');
});

test('groupAnswerSheetItems merges blank variants and detects interleaving', () => {
  const sequential = [
    { id: '1', type: 'Radio' as const, ok: true },
    { id: '2', type: 'FillBlank' as const, ok: false },
    { id: '3', type: 'MultipleBlank' as const, ok: true },
  ];
  const r1 = groupAnswerSheetItems(sequential, (x) => x.type, (x) => x.ok);
  assert.equal(r1.hasMultipleGroups, true);
  assert.equal(r1.isInterleaved, false);
  assert.equal(r1.groups.length, 2);
  assert.equal(r1.groups[1].answeredCount, 1);

  const interleaved = [
    { id: '1', type: 'Radio' as const, ok: true },
    { id: '2', type: 'Judge' as const, ok: true },
    { id: '3', type: 'Radio' as const, ok: false },
  ];
  const r2 = groupAnswerSheetItems(interleaved, (x) => x.type, (x) => x.ok);
  assert.equal(r2.isInterleaved, true);
  assert.deepEqual(r2.groups[0].items.map((x) => x.index), [0, 2]);
});

test('naturalCompareZh sorts Chinese numerals, digits and part markers properly', () => {
  assert.deepEqual(sortByNaturalName(['第十章', '第二章', '第一章'], (x) => x), ['第一章', '第二章', '第十章']);
  assert.deepEqual(sortByNaturalName(['第10讲', '第2讲', '第1讲'], (x) => x), ['第1讲', '第2讲', '第10讲']);
  assert.deepEqual(sortByNaturalName(['复习下', '复习上', '复习中'], (x) => x), ['复习上', '复习中', '复习下']);
  assert.ok(naturalCompareZh('第一章', '第二章') < 0);
  assert.ok(naturalCompareZh('第二章', '第十章') < 0);
  assert.ok(naturalCompareZh('复习上', '复习中') < 0);
  assert.ok(naturalCompareZh('复习中', '复习下') < 0);
});
