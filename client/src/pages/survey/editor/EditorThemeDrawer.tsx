import { appMessage as message } from '../../../utils/antdFeedback';
/**
 * 编辑器主题与逻辑总览抽屉。
 */
import { useState } from 'react';
import { Button, Drawer, Input, Space, Tabs, Upload } from 'antd';
import { FolderOpenOutlined, UploadOutlined } from '@ant-design/icons';
import FilePickerModal from '../../../components/FilePickerModal';
import type { SurveySchema } from '../../../schema/types';
import type { FlatQuestion } from '../../../schema/flatten';
import { parseRule } from '../../../schema/rules/buildExpression';

interface EditorThemeDrawerProps {
  open: boolean;
  onClose: () => void;
  survey: SurveySchema;
  setSurvey: (next: SurveySchema) => void;
  themeText: { backgroundImage: string; headerImage: string };
  setThemeText: React.Dispatch<React.SetStateAction<{ backgroundImage: string; headerImage: string }>>;
  uploadThemeImage: (file: File, field: 'backgroundImage' | 'headerImage') => boolean | Promise<boolean>;
  flatQuestions: FlatQuestion[];
  onSelectQuestion: (questionId: string) => void;
}

export default function EditorThemeDrawer({
  open,
  onClose,
  survey,
  setSurvey,
  themeText,
  setThemeText,
  uploadThemeImage,
  flatQuestions,
  onSelectQuestion,
}: EditorThemeDrawerProps) {
  const [pickerField, setPickerField] = useState<'backgroundImage' | 'headerImage' | null>(null);
  return (
    <Drawer
      title="主题 / 逻辑"
      open={open}
      onClose={onClose}
      size={400}
      extra={
        <Button
          type="primary"
          onClick={() => {
            setSurvey({
              ...survey,
              attribute: {
                ...survey.attribute,
                backgroundImage: themeText.backgroundImage || undefined,
                headerImage: themeText.headerImage || undefined,
              },
            });
            onClose();
            message.success('主题已应用，记得保存');
          }}
        >
          应用
        </Button>
      }
    >
      <Tabs
        items={[
          {
            key: 'theme',
            label: '主题',
            children: (
              <>
                <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 12 }}>
                  背景图用于答题页整页铺底；页眉图显示在答题页/打印页顶部。可上传，也可直接填 URL。
                </div>
                {([
                  { key: 'backgroundImage', label: '背景图', hint: '建议 1920×1080，铺满整页' },
                  { key: 'headerImage', label: '页眉图', hint: '建议 1200×300，显示在顶部' },
                ] as const).map((item) => (
                  <div key={item.key} style={{ marginBottom: 18 }}>
                    <div style={{ fontSize: 11, marginBottom: 6 }}>{item.label}</div>
                    {themeText[item.key] ? (
                      <img
                        src={themeText[item.key]}
                        alt={item.label}
                        style={{
                          width: '100%',
                          maxHeight: 120,
                          objectFit: 'cover',
                          border: '1px solid var(--bp-line)',
                          marginBottom: 8,
                          display: 'block',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          height: 64,
                          border: '1px dashed var(--bp-line)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 11,
                          color: 'var(--bp-text-soft)',
                          marginBottom: 8,
                        }}
                      >
                        未设置
                      </div>
                    )}
                    <Space wrap>
                      <Upload
                        accept="image/*"
                        showUploadList={false}
                        beforeUpload={(file) => uploadThemeImage(file as File, item.key)}
                      >
                        <Button size="small" icon={<UploadOutlined />}>
                          {themeText[item.key] ? '替换' : '上传'}
                        </Button>
                      </Upload>
                      <Button size="small" icon={<FolderOpenOutlined />} onClick={() => setPickerField(item.key)}>
                        从文件库选择
                      </Button>
                      <Button
                        size="small"
                        danger
                        disabled={!themeText[item.key]}
                        onClick={() => setThemeText((value) => ({ ...value, [item.key]: '' }))}
                      >
                        清除
                      </Button>
                    </Space>
                    <Input
                      value={themeText[item.key]}
                      onChange={(e) => setThemeText((value) => ({ ...value, [item.key]: e.target.value }))}
                      placeholder="或直接填图片 URL"
                      style={{ marginTop: 8 }}
                    />
                    <div style={{ fontSize: 10, color: 'var(--bp-text-soft)', marginTop: 4 }}>{item.hint}</div>
                  </div>
                ))}
              </>
            ),
          },
          {
            key: 'logic',
            label: '逻辑总览',
            children: (
              <div>
                <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 10 }}>
                  这里是所有配了规则的题目，点一条可以跳到对应题继续编辑。
                </div>
                {flatQuestions
                  .filter((q) => {
                    const a = q.schema.attribute;
                    return a?.visibleRule || a?.requiredRule || a?.jumpRule || a?.calculate;
                  })
                  .map((q) => {
                    const a = q.schema.attribute;
                    const label = (qid?: string) => {
                      const hit = flatQuestions.find((x) => x.id === qid);
                      return hit ? `第${hit.number}题` : '?';
                    };
                    const describe = (raw?: string) => {
                      const rule = parseRule(raw);
                      if (!rule || !rule.conditionItem.length) return '未设置';
                      const parts = rule.conditionItem.map(
                        (it) =>
                          `${label(it.qId)} ${it.condition === 'CHECKED' ? '选中' : it.condition === 'UNCHECKED' ? '未选中' : it.condition === 'ANSWERED' ? '已作答' : it.condition === 'NOT_ANSWERED' ? '未作答' : it.condition === 'SHOW' ? '已显示' : it.condition === 'HIDE' ? '未显示' : it.condition === '>' ? '大于' : it.condition === '<' ? '小于' : '等于'} ${it.compare ?? ''}`,
                      );
                      return parts.join(rule.conditionLogic === 'AND' ? ' 且 ' : ' 或 ');
                    };
                    return (
                      <div
                        key={q.id}
                        onClick={() => {
                          onSelectQuestion(q.id);
                          onClose();
                        }}
                        style={{
                          border: '1px dashed var(--bp-line)',
                          padding: 8,
                          marginBottom: 8,
                          cursor: 'pointer',
                          fontSize: 11,
                          lineHeight: 1.8,
                        }}
                      >
                        <div style={{ fontSize: 12, marginBottom: 2 }}>
                          {q.number}. {q.title || q.type}
                        </div>
                        {a?.visibleRule && <div>显隐：{describe(a.visibleRule)}</div>}
                        {a?.requiredRule && <div>必填：{describe(a.requiredRule)}</div>}
                        {a?.jumpRule && <div style={{ color: 'var(--bp-text-soft)' }}>跳转：{a.jumpRule}</div>}
                        {a?.calculate && <div style={{ color: 'var(--bp-text-soft)' }}>计算：{a.calculate}</div>}
                      </div>
                    );
                  })}
                {flatQuestions.every((q) => {
                  const a = q.schema.attribute;
                  return !a?.visibleRule && !a?.requiredRule && !a?.jumpRule && !a?.calculate;
                }) && <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>还没有任何规则</div>}
              </div>
            ),
          },
        ]}
      />
      <FilePickerModal
        open={Boolean(pickerField)}
        title="选择主题图片"
        contextKey="survey:theme"
        multiple={false}
        accept="image/*"
        publicRead
        onCancel={() => setPickerField(null)}
        onOk={(ids) => {
          const target = pickerField;
          setPickerField(null);
          if (target && ids[0]) {
            setThemeText((value) => ({ ...value, [target]: '/api/public/preview/' + ids[0] }));
          }
        }}
      />
    </Drawer>
  );
}
