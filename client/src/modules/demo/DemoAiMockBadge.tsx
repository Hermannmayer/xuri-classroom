import { Tag } from 'antd';
import ExtensionSlot from '../../extensions/ExtensionSlot';

interface DemoAiMockBadgeProps {
  mocked?: boolean;
  scene?: string;
  includeSlot?: boolean;
}

export default function DemoAiMockBadge({ mocked, scene, includeSlot = true }: DemoAiMockBadgeProps) {
  if (!mocked) return null;
  return (
    <div style={{ marginTop: 8 }}>
      <Tag color="blue" style={{ whiteSpace: 'normal', lineHeight: 1.6, marginInlineEnd: 0 }}>
        演示模拟输出 · 正式部署可接入 DeepSeek / 通义千问 / OpenAI / 本地 Ollama
      </Tag>
      {includeSlot && <ExtensionSlot name="ai.result.footer" slotProps={{ scene }} />}
    </div>
  );
}
