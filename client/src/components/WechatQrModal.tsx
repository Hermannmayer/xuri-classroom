/** PC 端微信扫码授权弹窗：动态加载微信 wxLogin.js 并渲染扫码容器 */
import { useEffect, useId, useState } from 'react';
import { Alert, Modal, Spin } from 'antd';
import type { OAuthStartResponse } from '../api/oauth';

declare global {
  interface Window {
    WxLogin?: new (config: {
      self_redirect?: boolean;
      id: string;
      appid: string;
      scope: string;
      redirect_uri: string;
      state: string;
      style?: string;
    }) => unknown;
  }
}

let wxScriptPromise: Promise<void> | null = null;

function loadWxLoginScript(): Promise<void> {
  if (typeof window !== 'undefined' && window.WxLogin) {
    return Promise.resolve();
  }
  if (!wxScriptPromise) {
    wxScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://res.wx.qq.com/connect/zh_CN/htmledition/js/wxLogin.js';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        wxScriptPromise = null;
        reject(new Error('微信扫码组件加载失败'));
      };
      document.head.appendChild(script);
    });
  }
  return wxScriptPromise;
}

interface WechatQrModalProps {
  open: boolean;
  title?: string;
  qr?: OAuthStartResponse['qr'];
  onClose: () => void;
}

/** 渲染微信开放平台扫码登录/绑定二维码弹窗 */
export default function WechatQrModal({ open, title = '微信扫码登录', qr, onClose }: WechatQrModalProps) {
  const containerId = `wx_qr_${useId().replace(/:/g, '_')}`;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!open || !qr?.appId || !qr.redirectUri || !qr.state) return;
    let alive = true;
    setLoading(true);
    setError(undefined);
    loadWxLoginScript()
      .then(() => {
        if (!alive || !window.WxLogin) return;
        const container = document.getElementById(containerId);
        if (container) container.innerHTML = '';
        new window.WxLogin({
          self_redirect: false,
          id: containerId,
          appid: qr.appId!,
          scope: qr.scope || 'snsapi_login',
          redirect_uri: qr.redirectUri!,
          state: qr.state!,
        });
      })
      .catch((e: Error) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, qr, containerId]);

  return (
    <Modal open={open} title={title} footer={null} onCancel={onClose} destroyOnHidden width={380}>
      <div style={{ textAlign: 'center', padding: '8px 0' }}>
        {error ? (
          <Alert type="error" showIcon title={error} description="请检查网络后重试，或确认已配置正确的微信网站应用 AppID。" />
        ) : (
          <>
            {loading && (
              <div style={{ padding: 40 }}>
                <Spin />
              </div>
            )}
            <div id={containerId} style={{ minHeight: 320, display: loading ? 'none' : 'flex', justifyContent: 'center' }} />
            <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', marginTop: 8 }}>
              打开手机微信扫一扫，确认授权后将自动返回系统
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
