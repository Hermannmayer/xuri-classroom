import { useState } from 'react';
import { Button, Input, Modal, Radio } from 'antd';
import { DeleteOutlined, FontSizeOutlined, OrderedListOutlined, PlusOutlined } from '@ant-design/icons';
import RichTextContent from '../components/RichTextContent';
import RichTextEditor from '../components/RichTextEditor';
import { isRichOptionLabel } from '../renderer/questions/answers';
import type { SurveySchema } from '../schema/types';

interface OptionDraft {
  index: number;
  value: string;
}

const MAX_OPTIONS = 30;

/** 选项编辑：支持普通文字、富文本/图片，以及每行一个的批量粘贴导入 */
export default function OptionEditor({
  schema,
  onPatch,
  ownerType,
  ownerId,
  questionId,
}: {
  schema: SurveySchema;
  onPatch: (patch: Partial<SurveySchema>) => void;
  ownerType?: 'project' | 'repo';
  ownerId?: string;
  questionId?: string;
}) {
  const options = schema.dataSource ?? [];
  const [editing, setEditing] = useState<OptionDraft>();
  const [draft, setDraft] = useState('');
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [batchMode, setBatchMode] = useState<'replace' | 'append'>('replace');

  if (options.length === 0 || schema.type === 'Cascader') return null;

  const richOf = (value: string, label: string) => {
    const child = (schema.children ?? []).find((item) => item.id === value);
    return Boolean(child?.attribute?.richTitle) || isRichOptionLabel(label);
  };

  const sync = (next: { label: string; value: string }[], dropUnused = false) => {
    const nextIds = new Set(next.map((o) => o.value));
    const baseChildren = dropUnused
      ? (schema.children ?? []).filter((child) => nextIds.has(child.id))
      : (schema.children ?? []);
    const children = baseChildren.map((child) => {
      const hit = next.find((option) => option.value === child.id);
      if (!hit) return child;
      const attribute = { ...(child.attribute ?? {}) };
      if (isRichOptionLabel(hit.label)) attribute.richTitle = true;
      else delete attribute.richTitle;
      return { ...child, title: hit.label, attribute };
    });

    for (const option of next) {
      if (!children.some((child) => child.id === option.value)) {
        children.push({
          id: option.value,
          title: option.label,
          type: 'Option',
          attribute: isRichOptionLabel(option.label) ? { richTitle: true } : {},
        });
      }
    }
    onPatch({ dataSource: next, children });
  };

  const changeLabel = (index: number, label: string) => {
    sync(options.map((option, i) => (i === index ? { ...option, label } : option)));
  };

  const remove = (index: number) => {
    if (options.length <= 1) return;
    const nextOptions = options.filter((_, i) => i !== index);
    sync(nextOptions, true);
  };

  const add = () => {
    if (options.length >= MAX_OPTIONS) return;
    const value = 'opt_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    sync([...options, { label: '', value }]);
  };

  const applyBatch = () => {
    const lines = batchText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (!lines.length) {
      setBatchOpen(false);
      return;
    }
    const base = batchMode === 'append' ? options : [];
    const remaining = Math.max(0, MAX_OPTIONS - base.length);
    const created = lines.slice(0, remaining).map((label, idx) => ({
      label,
      value:
        batchMode === 'replace' && options[idx]?.value
          ? options[idx].value
          : 'opt_' + Date.now().toString(36) + '_' + idx + '_' + Math.random().toString(36).slice(2, 5),
    }));
    const next = [...base, ...created];
    if (next.length > 0) sync(next, batchMode === 'replace');
    setBatchOpen(false);
    setBatchText('');
  };

  const openRich = (index: number, value: string) => {
    setEditing({ index, value });
    setDraft(options[index]?.label ?? '');
  };

  const saveRich = () => {
    if (!editing) return;
    const html = draft.trim();
    changeLabel(editing.index, html === '<p></p>' ? '' : html);
    setEditing(undefined);
  };

  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>选项（{options.length}）</span>
        <Button
          size="small"
          type="link"
          icon={<OrderedListOutlined />}
          style={{ padding: 0, height: 'auto', fontSize: 11 }}
          onClick={() => {
            setBatchText(options.map((o) => o.label).join('\n'));
            setBatchMode('replace');
            setBatchOpen(true);
          }}
        >
          批量粘贴
        </Button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {options.map((option, index) => {
          const rich = richOf(option.value, option.label);
          const tag = index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
          return (
            <div key={option.value} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ width: 18, fontSize: 11, color: 'var(--bp-text-soft)' }}>{tag}</span>
              {rich ? (
                <div className="option-rich-preview">
                  <RichTextContent html={option.label} className="rich-text-content" />
                </div>
              ) : (
                <Input
                  size="small"
                  value={option.label}
                  placeholder={'选项 ' + tag}
                  onChange={(e) => changeLabel(index, e.target.value)}
                />
              )}
              <Button
                size="small"
                type="text"
                icon={<FontSizeOutlined />}
                title="富文本 / 图片"
                onClick={() => openRich(index, option.value)}
              />
              <Button
                size="small"
                type="text"
                icon={<DeleteOutlined />}
                disabled={options.length <= 1}
                onClick={() => remove(index)}
              />
            </div>
          );
        })}
      </div>
      <Button
        size="small"
        type="dashed"
        block
        icon={<PlusOutlined />}
        style={{ marginTop: 6 }}
        disabled={options.length >= MAX_OPTIONS}
        onClick={add}
      >
        添加选项
      </Button>

      <Modal
        open={batchOpen}
        title="批量粘贴选项"
        width={480}
        okText="应用选项"
        cancelText="取消"
        destroyOnHidden
        onOk={applyBatch}
        onCancel={() => setBatchOpen(false)}
      >
        <div style={{ marginBottom: 8 }}>
          <Radio.Group size="small" value={batchMode} onChange={(e) => setBatchMode(e.target.value)}>
            <Radio.Button value="replace">替换现有选项</Radio.Button>
            <Radio.Button value="append">追加到末尾</Radio.Button>
          </Radio.Group>
        </div>
        <Input.TextArea
          rows={8}
          value={batchText}
          onChange={(e) => setBatchText(e.target.value)}
          placeholder={'每行输入一个选项，例如：\n火车班操作工\n船舶班操作工\n门机司机\n挖掘机司机'}
        />
        <div style={{ marginTop: 6, fontSize: 11, color: 'var(--bp-text-soft)' }}>
          每行自动生成一个选项（最多支持 {MAX_OPTIONS} 项），空行会自动忽略。
        </div>
      </Modal>

      <Modal
        open={Boolean(editing)}
        title={'选项 ' + (editing ? String.fromCharCode(65 + editing.index) : '') + ' 富文本'}
        width={680}
        okText="确定"
        cancelText="取消"
        destroyOnHidden
        onOk={saveRich}
        onCancel={() => setEditing(undefined)}
      >
        <RichTextEditor
          value={draft}
          onChange={setDraft}
          minHeight={160}
          placeholder="输入选项文字，可插入图片、公式和加粗"
          ownerType={ownerType}
          ownerId={ownerId}
          questionId={questionId}
        />
        <div style={{ marginTop: 8, fontSize: 11, color: 'var(--bp-text-soft)' }}>
          支持在选项里插入图片；保存后按富文本渲染。
        </div>
      </Modal>
    </div>
  );
}
