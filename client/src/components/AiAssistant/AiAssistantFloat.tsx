import { useEffect, useState } from 'react';
import { Button } from 'antd';
import { RobotOutlined } from '@ant-design/icons';
import AiAssistantPanel from './AiAssistantPanel';
import { useAiAssistant } from './AiAssistantContext';

/** 右下角悬浮入口：圆形按钮 + 浮层对话框（zIndex 900，低于 Modal/Drawer 1000+） */
export default function AiAssistantFloat({ isMobile }: { isMobile: boolean }) {
  const { open, setOpen } = useAiAssistant();
  const [overlayOpen, setOverlayOpen] = useState(false);

  useEffect(() => {
    const checkOverlay = () => {
      const hasModalOrDrawer = Boolean(
        document.querySelector(
          '.ant-modal-wrap:not([style*="display: none"]), .ant-drawer-open',
        ),
      );
      setOverlayOpen(hasModalOrDrawer);
    };
    checkOverlay();
    const observer = new MutationObserver(checkOverlay);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    return () => observer.disconnect();
  }, []);

  if (!open) {
    if (overlayOpen) return null;
    return (
      <Button
        type="primary"
        shape="circle"
        size="large"
        aria-label="打开 AI 助手"
        title="打开 AI 助手"
        icon={<RobotOutlined />}
        onClick={() => setOpen(true)}
        style={{
          position: 'fixed',
          right: isMobile ? 16 : 24,
          bottom: isMobile
            ? 'calc(64px + env(safe-area-inset-bottom, 0px) + 16px + var(--sk-batch-bar-offset, 0px))'
            : 28,
          zIndex: 900,
          boxShadow: '0 4px 14px rgba(0, 0, 0, 0.28)',
        }}
      />
    );
  }

  return (
    <>
      {isMobile && (
        <div
          aria-hidden
          onClick={() => setOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.35)',
            zIndex: 899,
          }}
        />
      )}
      <div
        role="dialog"
        aria-label="AI 助手"
        style={
          isMobile
            ? {
                position: 'fixed',
                left: 12,
                right: 12,
                bottom: 'calc(56px + env(safe-area-inset-bottom, 0px) + 12px)',
                height: 'min(520px, calc(100dvh - 160px))',
                zIndex: 900,
                border: '1px solid var(--bp-line)',
                background: 'var(--bp-panel)',
                boxShadow: '0 10px 32px rgba(0, 0, 0, 0.34)',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
              }
            : {
                position: 'fixed',
                right: 24,
                bottom: 24,
                width: 'min(400px, calc(100vw - 48px))',
                height: 'min(620px, calc(100vh - 96px))',
                zIndex: 900,
                border: '1px solid var(--bp-line)',
                background: 'var(--bp-panel)',
                boxShadow: '0 10px 32px rgba(0, 0, 0, 0.34)',
                display: 'flex',
                flexDirection: 'column',
              }
        }
      >
        <AiAssistantPanel onClose={() => setOpen(false)} />
      </div>
    </>
  );
}
