import { useEffect, useState } from 'react';
import { AutoComplete, Button, Checkbox, Form, Input, Modal, Select, Space } from 'antd';
import { copyProject } from '../../api/project';
import type { ProjectView } from '../../api';
import { appMessage as message } from '../../utils/antdFeedback';

export interface ProjectCopyTarget {
  id: string;
  name?: string;
  mode?: string;
  category?: string;
  parentId?: string;
}

interface CopyFormValues {
  name: string;
  category?: string;
  parentId?: string;
  copySetting: boolean;
  copyPartners: boolean;
}

export default function ProjectCopyModal({
  target,
  categories,
  folders,
  onClose,
  onCopied,
}: {
  target: ProjectCopyTarget | null;
  categories: string[];
  folders: { id: string; name: string }[];
  onClose: () => void;
  onCopied: (created: ProjectView, openEditor: boolean) => void;
}) {
  const [form] = Form.useForm<CopyFormValues>();
  const [submitting, setSubmitting] = useState<'stay' | 'edit' | null>(null);

  useEffect(() => {
    if (!target) return;
    form.setFieldsValue({
      name: `${(target.name || '未命名').trim()}（副本）`,
      category: target.category || '',
      parentId: target.parentId && target.parentId !== '0' ? target.parentId : '0',
      copySetting: true,
      copyPartners: false,
    });
  }, [target, form]);

  const handleSubmit = async (openEditor: boolean) => {
    if (!target || submitting) return;
    const values = await form.validateFields();
    setSubmitting(openEditor ? 'edit' : 'stay');
    try {
      const created = await copyProject({
        sourceId: target.id,
        name: values.name.trim(),
        category: values.category ?? '',
        parentId: values.parentId ?? '0',
        copySetting: values.copySetting,
        copyPartners: values.copyPartners,
      });
      message.success(openEditor ? '已复制为草稿，正在进入编辑页' : '已复制为新草稿');
      onCopied(created, openEditor);
    } catch (e) {
      message.error((e as Error).message || '复制失败');
    } finally {
      setSubmitting(null);
    }
  };

  const label = target?.mode === 'survey' ? '问卷' : '试卷';

  return (
    <Modal
      title={`复制${label}`}
      open={!!target}
      onCancel={onClose}
      destroyOnHidden
      width={500}
      footer={
        <Space>
          <Button onClick={onClose} disabled={!!submitting}>
            取消
          </Button>
          <Button
            loading={submitting === 'stay'}
            disabled={submitting === 'edit'}
            onClick={() => void handleSubmit(false)}
          >
            仅复制
          </Button>
          <Button
            type="primary"
            loading={submitting === 'edit'}
            disabled={submitting === 'stay'}
            onClick={() => void handleSubmit(true)}
          >
            复制并进入编辑
          </Button>
        </Space>
      }
    >
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item
          name="name"
          label={`新${label}名称`}
          rules={[{ required: true, whitespace: true, message: `请填写新${label}名称` }]}
        >
          <Input maxLength={120} autoFocus placeholder={`例如：${target?.name || '期末考核'}-B卷`} />
        </Form.Item>

        <Form.Item name="category" label="分类" extra="可自由输入；留空表示未分类">
          <AutoComplete
            allowClear
            placeholder="例如：保育员 / 养老护理员 / 职业培训师"
            options={categories.map((name) => ({ value: name }))}
          />
        </Form.Item>

        <Form.Item name="parentId" label="存放文件夹">
          <Select
            options={[
              { value: '0', label: '根目录' },
              ...folders.map((f) => ({ value: f.id, label: f.name })),
            ]}
          />
        </Form.Item>

        <Form.Item
          name="copySetting"
          valuePropName="checked"
          style={{ marginBottom: 8 }}
          extra="新副本固定为未发布草稿，不会复制历史答卷、成绩统计与考试场次。"
        >
          <Checkbox>复制{label}与答题设置（时长、及格线、乱序、防作弊等）</Checkbox>
        </Form.Item>

        <Form.Item
          name="copyPartners"
          valuePropName="checked"
          style={{ marginBottom: 0 }}
          extra="适合给同一班级出 B 卷或补考卷；默认不勾选，避免未改完就被学员看到。"
        >
          <Checkbox>同时复制原{label}的班级 / 学员授权</Checkbox>
        </Form.Item>
      </Form>
    </Modal>
  );
}
