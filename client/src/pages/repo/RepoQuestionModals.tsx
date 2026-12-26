// 题库题目页弹窗集合：批量设置、题目编辑、选项富文本编辑、AI 体检、导出与导入向导。
import type { Dispatch, SetStateAction } from 'react';
import { Button, Checkbox, Form, Input, InputNumber, Modal, Select } from 'antd';
import type { FormInstance } from 'antd';
import { DeleteOutlined, FontSizeOutlined, PlusOutlined } from '@ant-design/icons';
import { appMessage as message } from '../../utils/antdFeedback';
import { post } from '../../api';
import type { SurveySchema } from '../../schema/types';
import RichTextContent from '../../components/RichTextContent';
import RichTextEditor from '../../components/RichTextEditor';
import RepoExportModal, { type RepoExportTarget } from './RepoExportModal';
import AiRepoAuditDrawer from './ai/AiRepoAuditDrawer';
import ImportWizard from '../../features/import/ImportWizard';
import { importRepoQuestions } from '../../api/import';

export interface QuestionOptionDraft {
  id: string;
  text: string;
}

export interface QuestionModalRow {
  id: string;
  repoId?: string;
}

function hasHtmlMarkup(text?: string): boolean {
  return Boolean(text && /<\/?[a-z][\s\S]*>/i.test(text));
}

export function RepoQuestionModals<T extends QuestionModalRow>(props: {
  repoId: string;
  repoName?: string;
  total: number;
  selectedKeys: string[];
  batchOpen: boolean;
  setBatchOpen: (open: boolean) => void;
  applyBatchEdit: () => Promise<void>;
  batchSaving: boolean;
  batchTags: string[];
  setBatchTags: (tags: string[]) => void;
  batchAppendTag: boolean;
  setBatchAppendTag: (val: boolean) => void;
  batchDifficulty?: string;
  setBatchDifficulty: (val?: string) => void;
  batchScore: number | null;
  setBatchScore: (val: number | null) => void;
  tagOptions: string[];
  editing: T | null;
  setEditing: (row: T | null) => void;
  saveEdit: () => void;
  saving: boolean;
  editForm: FormInstance;
  isChoice: boolean;
  isJudge: boolean;
  isMulti: boolean;
  isMultipleBlank: boolean;
  options: QuestionOptionDraft[];
  setOptions: Dispatch<SetStateAction<QuestionOptionDraft[]>>;
  changeOption: (id: string, text: string) => void;
  addOption: () => void;
  removeOption: (id: string) => void;
  correct: string | string[];
  setCorrect: (val: string | string[]) => void;
  optionPlainText: (html: string) => string;
  blanks: string[];
  setBlanks: Dispatch<SetStateAction<string[]>>;
  editChildren: SurveySchema[];
  editDescription: string;
  setEditDescription: (val: string) => void;
  editingOption?: QuestionOptionDraft;
  setEditingOption: (opt?: QuestionOptionDraft) => void;
  optionDraft: string;
  setOptionDraft: (val: string) => void;
  auditOpen: boolean;
  canApplyAiAudit: boolean;
  closeAudit: () => void;
  exportTarget: RepoExportTarget | null;
  setExportTarget: (target: RepoExportTarget | null) => void;
  importOpen: boolean;
  setImportOpen: (open: boolean) => void;
  onReload: () => Promise<void>;
}) {
  const {
    repoId,
    repoName,
    total,
    selectedKeys,
    batchOpen,
    setBatchOpen,
    applyBatchEdit,
    batchSaving,
    batchTags,
    setBatchTags,
    batchAppendTag,
    setBatchAppendTag,
    batchDifficulty,
    setBatchDifficulty,
    batchScore,
    setBatchScore,
    tagOptions,
    editing,
    setEditing,
    saveEdit,
    saving,
    editForm,
    isChoice,
    isJudge,
    isMulti,
    isMultipleBlank,
    options,
    setOptions,
    changeOption,
    addOption,
    removeOption,
    correct,
    setCorrect,
    optionPlainText,
    blanks,
    setBlanks,
    editChildren,
    editDescription,
    setEditDescription,
    editingOption,
    setEditingOption,
    optionDraft,
    setOptionDraft,
    auditOpen,
    canApplyAiAudit,
    closeAudit,
    exportTarget,
    setExportTarget,
    importOpen,
    setImportOpen,
    onReload,
  } = props;

  return (
    <>
      <Modal
        title={'批量设置（' + selectedKeys.length + ' 道题）'}
        open={batchOpen}
        onCancel={() => setBatchOpen(false)}
        onOk={() => void applyBatchEdit()}
        confirmLoading={batchSaving}
        okText="应用"
        cancelText="取消"
        destroyOnHidden
      >
        <Form layout="vertical" size="small">
          <Form.Item label="标签">
            <Select
              mode="tags"
              allowClear
              value={batchTags}
              placeholder="输入标签后回车，可多个"
              onChange={(value) => setBatchTags(value)}
              options={tagOptions.map((tag) => ({ value: tag, label: tag }))}
            />
          </Form.Item>
          <Form.Item>
            <Checkbox checked={batchAppendTag} onChange={(e) => setBatchAppendTag(e.target.checked)}>
              追加到原标签（不勾选则用上面的标签覆盖）
            </Checkbox>
          </Form.Item>
          <Form.Item label="难度">
            <Select
              allowClear
              value={batchDifficulty}
              placeholder="不修改"
              onChange={(value) => setBatchDifficulty(value)}
              options={[
                { value: '易', label: '易' },
                { value: '中', label: '中' },
                { value: '难', label: '难' },
                { value: '__clear__', label: '清空难度' },
              ]}
            />
          </Form.Item>
          <Form.Item label="每题分值">
            <InputNumber
              min={0}
              step={0.5}
              style={{ width: '100%' }}
              value={batchScore ?? undefined}
              placeholder="不修改"
              onChange={(value) => setBatchScore(value === null ? null : Number(value))}
            />
          </Form.Item>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)' }}>
            不填的项保持原样；标签可以追加或覆盖。
          </div>
        </Form>
      </Modal>

      <Modal
        title="编辑题目"
        open={!!editing}
        width="min(720px, 94vw)"
        onCancel={() => setEditing(null)}
        onOk={saveEdit}
        confirmLoading={saving}
        okText="保存"
        cancelText="取消"
        destroyOnHidden
        styles={{ body: { maxHeight: '70vh', overflowY: 'auto' } }}
      >
        <Form form={editForm} layout="vertical" size="small" preserve={false}>
          <Form.Item
            name="title"
            label="题干"
            rules={[{ required: true, whitespace: true, message: '请输入题干' }]}
          >
            <Input.TextArea autoSize={{ minRows: 3, maxRows: 8 }} placeholder="请输入题干" />
          </Form.Item>

          {isChoice && (
            <Form.Item label={isJudge ? '选项（正确/错误）' : '选项（最多 8 个）'}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {options.map((opt, index) => (
                  <div key={opt.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 18, color: 'var(--bp-text-soft)' }}>
                      {String.fromCharCode(65 + index)}
                    </span>
                    {hasHtmlMarkup(opt.text) ? (
                      <div className="option-rich-preview">
                        <RichTextContent html={opt.text} />
                      </div>
                    ) : (
                      <Input
                        value={opt.text}
                        placeholder={`选项 ${String.fromCharCode(65 + index)}`}
                        onChange={(e) => changeOption(opt.id, e.target.value)}
                      />
                    )}
                    <Button
                      type="text"
                      icon={<FontSizeOutlined />}
                      title="富文本 / 图片"
                      onClick={() => {
                        setEditingOption(opt);
                        setOptionDraft(opt.text);
                      }}
                    />
                    {!isJudge && (
                      <Button
                        type="text"
                        danger
                        icon={<DeleteOutlined />}
                        disabled={options.length <= 1}
                        onClick={() => removeOption(opt.id)}
                      />
                    )}
                  </div>
                ))}
                {!isJudge && (
                  <Button icon={<PlusOutlined />} disabled={options.length >= 8} onClick={addOption}>
                    添加选项
                  </Button>
                )}
              </div>
            </Form.Item>
          )}

          <Form.Item label={isMultipleBlank ? '正确答案（逐空填写）' : '正确答案'}>
            {isChoice ? (
              isMulti ? (
                <Select
                  mode="multiple"
                  allowClear
                  value={Array.isArray(correct) ? correct : []}
                  placeholder="选择正确选项（可多选）"
                  onChange={(v) => setCorrect(v)}
                  options={options.map((opt, index) => ({
                    value: opt.id,
                    label: `${String.fromCharCode(65 + index)}. ${optionPlainText(opt.text)}`,
                  }))}
                />
              ) : (
                <Select
                  allowClear
                  value={typeof correct === 'string' && correct ? correct : undefined}
                  placeholder={isJudge ? '选择正确/错误' : '选择正确选项'}
                  onChange={(v) => setCorrect(v ?? '')}
                  options={options.map((opt, index) => ({
                    value: opt.id,
                    label: isJudge
                      ? optionPlainText(opt.text)
                      : `${String.fromCharCode(65 + index)}. ${optionPlainText(opt.text)}`,
                  }))}
                />
              )
            ) : isMultipleBlank ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {blanks.map((value, index) => (
                  <div key={index} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 48, flexShrink: 0, fontSize: 11, color: 'var(--bp-text-soft)' }}>
                      空 {index + 1}
                    </span>
                    <Input
                      value={value}
                      placeholder={editChildren[index]?.title || `第 ${index + 1} 空的正确答案`}
                      onChange={(e) =>
                        setBlanks((prev) => prev.map((item, i) => (i === index ? e.target.value : item)))
                      }
                    />
                  </div>
                ))}
              </div>
            ) : (
              <Input.TextArea
                autoSize={{ minRows: 1, maxRows: 4 }}
                value={typeof correct === 'string' ? correct : ''}
                placeholder="填写正确答案"
                onChange={(e) => setCorrect(e.target.value)}
              />
            )}
          </Form.Item>

          <Form.Item label="描述">
            <RichTextEditor
              value={editDescription}
              onChange={setEditDescription}
              placeholder="输入题目描述，可插入图片"
              ownerType="repo"
              ownerId={editing?.repoId ?? repoId}
              questionId={editing?.id}
            />
          </Form.Item>

          <Form.Item name="score" label="分值">
            <InputNumber min={0} step={0.5} style={{ width: 160 }} placeholder="选填" />
          </Form.Item>
          <div style={{ display: 'flex', gap: 12 }}>
            <Form.Item name="chapter" label="章节" style={{ flex: 1 }}>
              <Input placeholder="例如：第一章 基础护理" />
            </Form.Item>
            <Form.Item name="difficulty" label="难度" style={{ width: 160 }}>
              <Select
                allowClear
                placeholder="选填"
                options={[
                  { value: '易', label: '易' },
                  { value: '中', label: '中' },
                  { value: '难', label: '难' },
                ]}
              />
            </Form.Item>
          </div>
          <Form.Item name="analysis" label="解析">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder="选填" />
          </Form.Item>
          <Form.Item name="tags" label="标签">
            <Select
              mode="tags"
              allowClear
              placeholder="输入后回车添加标签"
              options={tagOptions.map((t) => ({ value: t, label: t }))}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(editingOption)}
        title={`选项 ${editingOption ? String.fromCharCode(65 + options.findIndex((opt) => opt.id === editingOption.id)) : ''} 富文本`}
        width={680}
        okText="确定"
        cancelText="取消"
        destroyOnHidden
        onOk={() => {
          if (!editingOption) return;
          const html = optionDraft.trim();
          setOptions((prev) =>
            prev.map((opt) =>
              opt.id === editingOption.id ? { ...opt, text: html === '<p></p>' ? '' : html } : opt,
            ),
          );
          setEditingOption(undefined);
        }}
        onCancel={() => setEditingOption(undefined)}
      >
        <RichTextEditor
          value={optionDraft}
          onChange={setOptionDraft}
          minHeight={160}
          placeholder="输入选项文字，可插入图片、公式和加粗"
          ownerType="repo"
          ownerId={repoId}
          questionId={editing?.id}
        />
        <div style={{ marginTop: 8, fontSize: 11, color: 'var(--bp-text-soft)' }}>
          支持在选项里插入图片；保存后按富文本渲染。
        </div>
      </Modal>

      <AiRepoAuditDrawer
        open={auditOpen}
        repoId={repoId}
        totalQuestions={total}
        canApply={canApplyAiAudit}
        onClose={closeAudit}
        onApplied={() => void onReload()}
      />

      <RepoExportModal target={exportTarget} onClose={() => setExportTarget(null)} />

      <ImportWizard
        open={importOpen}
        target="repo"
        formats={['text', 'word', 'ai']}
        repoName={repoName}
        onClose={() => setImportOpen(false)}
        onSubmit={async ({ preview, format, sourceText, sourceFile }) => {
          if (format === 'ai' || format === 'word') {
            await importRepoQuestions({ repoId, questions: preview.flat });
            message.success('已导入 ' + preview.flat.length + ' 题');
            await onReload();
            return;
          }
          const form = new FormData();
          form.append('repoId', repoId);
          form.append('kind', sourceFile ? 'word' : 'text');
          if (sourceFile) form.append('file', sourceFile);
          else form.append('text', sourceText ?? '');
          await post<void>('/api/repo/import', form);
          message.success('已导入 ' + preview.stats.total + ' 题');
          await onReload();
        }}
      />
    </>
  );
}
