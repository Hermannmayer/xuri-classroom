import { App, message as staticMessage, Modal as staticModalFallback, notification as staticNotification } from 'antd';
import type { MessageInstance } from 'antd/es/message/interface';
import type { ModalStaticFunctions } from 'antd/es/modal/confirm';
import type { NotificationInstance } from 'antd/es/notification/interface';
import { useEffect } from 'react';

let currentMessage: MessageInstance = staticMessage;
let currentNotification: NotificationInstance = staticNotification;
let currentModal: Omit<ModalStaticFunctions, 'warn'> = staticModalFallback as unknown as Omit<ModalStaticFunctions, 'warn'>;

/** 挂载在 <ThemeProvider><AntApp> 内部，将带主题 Token 的实例同步给全局桥接器 */
export function AntdAppBridge() {
  const { message, modal, notification } = App.useApp();
  useEffect(() => {
    currentMessage = message;
    currentModal = modal;
    currentNotification = notification;
  }, [message, modal, notification]);
  return null;
}

export const appMessage: MessageInstance = new Proxy({} as MessageInstance, {
  get(_target, prop) {
    const fn = currentMessage[prop as keyof MessageInstance];
    return typeof fn === 'function' ? fn.bind(currentMessage) : fn;
  },
}) as MessageInstance;

export const appNotification: NotificationInstance = new Proxy({} as NotificationInstance, {
  get(_target, prop) {
    const fn = currentNotification[prop as keyof NotificationInstance];
    return typeof fn === 'function' ? fn.bind(currentNotification) : fn;
  },
}) as NotificationInstance;

export const appModal = new Proxy({} as Omit<ModalStaticFunctions, 'warn'>, {
  get(_target, prop) {
    const fn = currentModal[prop as keyof Omit<ModalStaticFunctions, 'warn'>];
    return typeof fn === 'function' ? fn.bind(currentModal) : fn;
  },
});
