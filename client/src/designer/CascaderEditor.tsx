import { useMemo, useState } from 'react';
import { Button, Input, Modal } from 'antd';
import { EditOutlined } from '@ant-design/icons';
import type { DataSource, SurveySchema } from '../schema/types';
import { newId } from './defaults';

function serializeTree(nodes: DataSource[] | undefined, depth = 0): string {
  const lines: string[] = [];
  for (const node of nodes ?? []) {
    lines.push(`${'  '.repeat(depth)}${node.label}`);
    if (node.children?.length) {
      lines.push(serializeTree(node.children, depth + 1));
    }
  }
  return lines.join('\n');
}

function parseIndentedTree(text: string): DataSource[] {
  const roots: DataSource[] = [];
  const stack: Array<{ depth: number; node: DataSource }> = [];
  for (const rawLine of text.split(/\r?\n/)) {
    if (!rawLine.trim()) continue;
    const expanded = rawLine.replace(/\t/g, '  ');
    const leadingSpaces = expanded.match(/^ */)?.[0].length ?? 0;
    const depth = Math.floor(leadingSpaces / 2);
    const label = expanded.trim();
    const node: DataSource = { label, value: newId() };

    while (stack.length > 0 && stack[stack.length - 1].depth >= depth) {
      stack.pop();
    }
    if (stack.length === 0) {
      roots.push(node);
    } else {
      const parent = stack[stack.length - 1].node;
      parent.children = parent.children ?? [];
      parent.children.push(node);
    }
    stack.push({ depth, node });
  }
  return roots;
}

function countLeaves(nodes?: DataSource[]): number {
  let total = 0;
  for (const n of nodes ?? []) {
    if (n.children?.length) total += countLeaves(n.children);
    else total += 1;
  }
  return total;
}

/** 级联题层级编辑器：用两空格缩进表示父子层级，简单直观且支持任意多级 */
export default function CascaderEditor({
  schema,
  onPatch,
}: {
  schema: SurveySchema;
  onPatch: (patch: Partial<SurveySchema>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const leafCount = useMemo(() => countLeaves(schema.dataSource), [schema.dataSource]);

  const handleOpen = () => {
    setDraft(serializeTree(schema.dataSource));
    setOpen(true);
  };

  const handleSave = () => {
    const parsed = parseIndentedTree(draft);
    if (parsed.length === 0) return;
    onPatch({ dataSource: parsed });
    setOpen(false);
  };

  return (
    <div style={{ marginBottom: 12, padding: '8px 10px', border: '1px solid var(--bp-line-soft)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>级联层级选项</div>
          <div style={{ fontSize: 11, color: 'var(--bp-hint)', marginTop: 2 }}>
            当前共 {(schema.dataSource ?? []).length} 个一级项 / {leafCount} 个末级项
          </div>
        </div>
        <Button size="small" icon={<EditOutlined />} onClick={handleOpen}>
          编辑层级
        </Button>
      </div>

      <Modal
        open={open}
        title="编辑级联层级选项"
        width={520}
        okText="保存层级"
        cancelText="取消"
        destroyOnHidden
        onOk={handleSave}
        onCancel={() => setOpen(false)}
      >
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginBottom: 8, lineHeight: 1.6 }}>
          每行一个选项，使用 <b>2 个空格（或 Tab）缩进</b> 表示下一级：
        </div>
        <Input.TextArea
          rows={12}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={'生产部\n  装卸一队\n    门机班\n    叉车班\n  装卸二队\n安环部\n  安全监督组'}
          style={{ fontFamily: 'monospace' }}
        />
      </Modal>
    </div>
  );
}
