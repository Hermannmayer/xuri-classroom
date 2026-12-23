import { appMessage as message } from '../../../utils/antdFeedback';
/**
 * 编辑器内「文件资料题」属性编辑子组件。
 */
import { useEffect, useRef, useState } from 'react';
import { Button, Input, InputNumber, Select, Space, Switch, Upload, type UploadProps } from 'antd';
import { DeleteOutlined, FolderOpenOutlined, UploadOutlined } from '@ant-design/icons';
import { uploadQuestionFile } from '../../../api/file';
import type { DataSource, SurveySchema } from '../../../schema/types';
import { loadFileMeta, rememberFileMeta } from '../../../renderer/questions/File';
import FilePickerModal from '../../../components/FilePickerModal';

const ANSWER_MODE_HINTS: Record<string, string> = {
  none: '学员端只读，不会有作答框；资料随本试卷一起清理。',
  upload: '学员在上传区传文件作答，附件随答卷一起提交；资料随本试卷一起清理。',
  text: '学员在资料下方填写文本作答；资料随本试卷一起清理。',
  choice: '学员在这一题的选项里选择作答；资料随本试卷一起清理。',
};

function dataSourceFromText(text: string, previous: DataSource[]): DataSource[] {
  const taken = new Set(previous.map((item) => item.value));
  const used = new Set<string>();
  const result: DataSource[] = [];
  for (const raw of text.split('\n')) {
    const label = raw.trim();
    if (!label) continue;
    const known = previous.find((item) => item.label === label && !used.has(item.value));
    let value = known?.value ?? '';
    if (!value) {
      let seq = result.length + 1;
      while (taken.has('o' + seq) || used.has('o' + seq)) seq += 1;
      value = 'o' + seq;
    }
    used.add(value);
    result.push(known ? { ...known, label } : { label, value });
  }
  return result;
}

export default function FileQuestionEditor({
  schema,
  projectId,
  onAttributeChange,
  onNodeChange,
  onFileIdsChange,
}: {
  schema: SurveySchema;
  projectId: string;
  onAttributeChange: (patch: Record<string, unknown>) => void;
  onNodeChange: (patch: Partial<SurveySchema>) => void;
  onFileIdsChange: (update: (ids: string[]) => string[]) => void;
}) {
  const attribute = schema.attribute ?? {};
  const fileIds = Array.isArray(attribute.fileIds) ? attribute.fileIds : [];
  const idKey = fileIds.join('|');
  const [names, setNames] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const answerMode = attribute.answerMode ?? 'none';
  const optionsText = (schema.dataSource ?? []).map((item) => item.label ?? '').join('\n');
  const [optionText, setOptionText] = useState(optionsText);
  const optionsTextRef = useRef(optionsText);

  useEffect(() => {
    if (optionsText === optionsTextRef.current) return;
    optionsTextRef.current = optionsText;
    setOptionText(optionsText);
  }, [optionsText]);

  const changeAnswerMode = (value: string) => {
    const patch: Record<string, unknown> = { answerMode: value };
    if (value === 'upload') {
      patch.maxFileCount = attribute.maxFileCount ?? 1;
      patch.maxFileSize = attribute.maxFileSize ?? 10;
    }
    if (value === 'text') patch.rows = attribute.rows ?? 4;
    if (value === 'choice') patch.multiple = attribute.multiple ?? false;
    onAttributeChange(patch);
  };

  const changeOptions = (text: string) => {
    setOptionText(text);
    const dataSource = dataSourceFromText(text, schema.dataSource ?? []);
    optionsTextRef.current = dataSource.map((item) => item.label).join('\n');
    onNodeChange({ dataSource });
  };

  useEffect(() => {
    let alive = true;
    const ids = idKey ? idKey.split('|') : [];
    if (!ids.length) return undefined;
    void Promise.all(ids.map(async (fileId) => [fileId, await loadFileMeta(fileId)] as const)).then((entries) => {
      if (!alive) return;
      setNames((previous) => {
        const next = { ...previous };
        for (const [fileId, meta] of entries) {
          if (meta.name) next[fileId] = meta.name;
        }
        return next;
      });
    });
    return () => {
      alive = false;
    };
  }, [idKey]);

  const uploadProps: UploadProps = {
    multiple: true,
    showUploadList: false,
    customRequest: (options) => {
      setUploading((count) => count + 1);
      void (async () => {
        const file = options.file as File;
        try {
          const uploaded = await uploadQuestionFile(file, {
            ownerType: 'project',
            ownerId: projectId,
            questionId: schema.id,
          });
          if (!uploaded?.id) throw new Error('上传失败：接口没有返回文件 id');
          const name = uploaded.originalName || file.name;
          rememberFileMeta(uploaded.id, { kind: 'other', name });
          setNames((previous) => ({ ...previous, [uploaded.id]: name }));
          onFileIdsChange((ids) => [...ids, uploaded.id]);
          options.onSuccess?.(uploaded);
          message.success(`${name} 已上传，记得保存`);
        } catch (error) {
          options.onError?.(error as Error);
          message.error((error as Error).message || '上传失败，请重试');
        } finally {
          setUploading((count) => Math.max(0, count - 1));
        }
      })();
    },
  };

  return (
    <div style={{ border: '1px solid var(--bp-line)', padding: 10, margin: '12px 0' }}>
      <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 8 }}>文件资料</div>
      <Space size={8} wrap>
        <Upload {...uploadProps}>
          <Button size="small" icon={<UploadOutlined />} loading={uploading > 0}>
            上传资料
          </Button>
        </Upload>
        <Button size="small" icon={<FolderOpenOutlined />} onClick={() => setPickerOpen(true)}>
          从文件库选择
        </Button>
      </Space>
      {fileIds.length ? (
        <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {fileIds.map((fileId) => {
            const name = names[fileId] || `文件 ${fileId.slice(0, 8)}`;
            return (
              <li key={fileId} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, minWidth: 0 }}>
                <span title={name} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {name}
                </span>
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  aria-label={`移除 ${name}`}
                  onClick={() => onFileIdsChange((ids) => ids.filter((id) => id !== fileId))}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <div style={{ fontSize: 11, color: 'var(--bp-hint)', marginTop: 8 }}>还没有上传资料</div>
      )}
      <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', margin: '12px 0 4px' }}>资料标题（显示在列表上方）</div>
      <Input
        value={attribute.fileTitle ?? ''}
        placeholder="例如：请先阅读下面的课程资料"
        onChange={(event) => onAttributeChange({ fileTitle: event.target.value })}
        style={{ marginBottom: 10 }}
      />
      <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 4 }}>展示方式</div>
      <Select
        value={attribute.fileDisplay ?? 'auto'}
        style={{ width: '100%' }}
        onChange={(value) => onAttributeChange({ fileDisplay: value })}
        options={[
          { value: 'auto', label: '自动预览' },
          { value: 'download', label: '仅下载' },
        ]}
      />
      <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', margin: '12px 0 4px' }}>作答方式</div>
      <Select
        value={answerMode}
        style={{ width: '100%' }}
        onChange={(value) => changeAnswerMode(value)}
        options={[
          { value: 'none', label: '不需要作答（只展示资料）' },
          { value: 'upload', label: '上传文件' },
          { value: 'text', label: '文本作答' },
          { value: 'choice', label: '选择项' },
        ]}
      />
      {answerMode === 'upload' ? (
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 4 }}>最多上传几个</div>
            <InputNumber
              min={1}
              max={50}
              precision={0}
              style={{ width: '100%' }}
              value={attribute.maxFileCount ?? 1}
              onChange={(value) => onAttributeChange({ maxFileCount: value ?? 1 })}
            />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 4 }}>单文件上限 MB</div>
            <InputNumber
              min={1}
              max={2048}
              style={{ width: '100%' }}
              value={attribute.maxFileSize ?? 10}
              onChange={(value) => onAttributeChange({ maxFileSize: value ?? 10 })}
            />
          </div>
        </div>
      ) : null}
      {answerMode === 'text' ? (
        <>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', margin: '8px 0 4px' }}>输入框行数</div>
          <InputNumber
            min={1}
            max={50}
            precision={0}
            style={{ width: '100%' }}
            value={attribute.rows ?? 4}
            onChange={(value) => onAttributeChange({ rows: value ?? 4 })}
          />
        </>
      ) : null}
      {answerMode === 'choice' ? (
        <>
          <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', margin: '8px 0 4px' }}>选项（一行一个）</div>
          <Input.TextArea
            value={optionText}
            autoSize={{ minRows: 3, maxRows: 10 }}
            placeholder={'第一个选项\n第二个选项'}
            onChange={(event) => changeOptions(event.target.value)}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <Switch
              size="small"
              checked={Boolean(attribute.multiple)}
              onChange={(checked) => onAttributeChange({ multiple: checked })}
            />
            <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>允许多选</span>
          </div>
        </>
      ) : null}
      <div style={{ fontSize: 10, color: 'var(--bp-hint)', marginTop: 6, lineHeight: 1.7 }}>
        {ANSWER_MODE_HINTS[answerMode]}
      </div>
      <FilePickerModal
        open={pickerOpen}
        contextKey="survey:file-question"
        onCancel={() => setPickerOpen(false)}
        onOk={(ids, files) => {
          onFileIdsChange((current) => {
            const merged = [...current];
            for (const id of ids) if (!merged.includes(id)) merged.push(id);
            return merged;
          });
          setNames((previous) => {
            const next = { ...previous };
            for (const file of files) if (file.originalName) next[file.id] = file.originalName;
            return next;
          });
          setPickerOpen(false);
        }}
      />
    </div>
  );
}
