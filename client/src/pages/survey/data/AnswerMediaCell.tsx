/** 答卷签名与上传附件预览组件 */
import { Image, Space, Tag } from 'antd';
import { PaperClipOutlined } from '@ant-design/icons';
import type { AnswerValue } from '../../../renderer/types';
import type { QuestionType } from '../../../schema/types';
import { EMPTY } from '../../../utils/answerFormat';

const MEDIA_TYPES = new Set<QuestionType>(['Signature', 'Upload', 'Barcode']);

export function isMediaQuestionType(type?: QuestionType): boolean {
  return Boolean(type && MEDIA_TYPES.has(type));
}

export function extractFileIds(value: AnswerValue): string[] {
  if (!value) return [];
  if (typeof value === 'string') return value.trim() ? [value.trim()] : [];
  if (Array.isArray(value)) {
    return value.flatMap((item) => extractFileIds(item as AnswerValue));
  }
  if (typeof value !== 'object') return [];
  const out: string[] = [];
  for (const item of Object.values(value as Record<string, unknown>)) {
    if (typeof item === 'string' && item.trim()) {
      out.push(item.trim());
    } else if (Array.isArray(item)) {
      for (const sub of item) {
        if (typeof sub === 'string' && sub.trim()) out.push(sub.trim());
      }
    }
  }
  return out;
}

export default function AnswerMediaCell({
  type,
  value,
  compact = false,
}: {
  type?: QuestionType;
  value: AnswerValue;
  compact?: boolean;
}) {
  const ids = extractFileIds(value);
  if (ids.length === 0) {
    return <span style={{ color: 'var(--bp-text-soft)' }}>{EMPTY}</span>;
  }

  if (type === 'Signature') {
    const height = compact ? 32 : 72;
    return (
      <Image.PreviewGroup>
        <Space size={6} wrap>
          {ids.map((id) => (
            <Image
              key={id}
              src={`/api/public/preview/${encodeURIComponent(id)}`}
              alt="手写签名"
              height={height}
              style={{
                objectFit: 'contain',
                border: '1px solid var(--bp-line)',
                background: '#fff',
                borderRadius: 4,
              }}
            />
          ))}
        </Space>
      </Image.PreviewGroup>
    );
  }

  return (
    <Space size={4} wrap>
      {ids.map((id, idx) => (
        <a
          key={id}
          href={`/api/public/preview/${encodeURIComponent(id)}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
        >
          <Tag icon={<PaperClipOutlined />} style={{ marginInlineEnd: 0 }}>
            {compact ? `附件${ids.length > 1 ? idx + 1 : ''}` : `查看附件 ${idx + 1}`}
          </Tag>
        </a>
      ))}
    </Space>
  );
}
