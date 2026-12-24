// Markdown 转换与 XSS 危险标签/伪协议转义单元测试。
import assert from 'node:assert/strict';
import test from 'node:test';
import { markdownToHtml } from './markdown';

test('markdownToHtml renders headings, lists, code blocks, quotes and safe links', () => {
  const md = [
    '# 主标题',
    '',
    '包含 **粗体**、*斜体*、`code` 和 [文档](https://example.com)',
    '',
    '- 项一',
    '- 项二',
    '',
    '> 引用',
    '',
    '```js',
    'const x = "<tag>";',
    '```',
  ].join('\n');
  const html = markdownToHtml(md);

  assert.match(html, /<h1>主标题<\/h1>/);
  assert.match(html, /<strong>粗体<\/strong>/);
  assert.match(html, /<em>斜体<\/em>/);
  assert.match(html, /<code>code<\/code>/);
  assert.match(html, /href="https:\/\/example\.com"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /<ul>/);
  assert.match(html, /<blockquote>/);
  assert.match(html, /&lt;tag&gt;/);
});

test('markdownToHtml escapes raw HTML and refuses javascript links', () => {
  const html = markdownToHtml('<script>alert(1)</script> [点我](javascript:alert(2))');
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('href="javascript:'), false);
  assert.match(html, /&lt;script&gt;/);
});
