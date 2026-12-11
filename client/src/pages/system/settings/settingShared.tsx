/**
 * 系统设置共享 UI 辅助组件与工具函数。
 */
import type { ReactNode } from 'react';
import { Button } from 'antd';
import { SaveOutlined } from '@ant-design/icons';
import { useIsMobile } from '../../../hooks/useIsMobile';

export interface SettingTabProps {
  canUpdate: boolean;
  onDirtyChange: (dirty: boolean) => void;
}

export function formatBytes(n?: number | null): string {
  if (!n || n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function ProtectionRow({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  const isMobile = useIsMobile();
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ width: isMobile ? '100%' : 96, flex: '0 0 auto', fontSize: 13 }}>{label}</span>
        {children}
      </div>
      <div style={{ marginTop: 4, paddingLeft: isMobile ? 0 : 108, fontSize: 11, color: 'var(--bp-text-soft)' }}>
        {hint}
      </div>
    </div>
  );
}

export function SaveBar({ loading, onSave }: { loading: boolean; onSave: () => void }) {
  return (
    <div className="sk-settings-savebar">
      <Button type="primary" icon={<SaveOutlined />} loading={loading} onClick={onSave}>
        保存
      </Button>
    </div>
  );
}
