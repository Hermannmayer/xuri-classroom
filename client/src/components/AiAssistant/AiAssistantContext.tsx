import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { chatWithAi, getAiStatus, type AiChatAction, type AiStatus } from '../../api/ai';
import { LOGOUT_EVENT } from '../../utils/answerStorage';
import { usePageContext, type AiPageContextInfo } from './usePageContext';

















export interface AiChatBubble {
  id: string;
  role: 'user' | 'assistant' | 'divider';
  content: string;

  error?: string;

  contextLabel?: string;

  model?: string;

  totalTokens?: number;

  action?: AiChatAction;
  mocked?: boolean;
}

export interface AiAssistantValue {
  messages: AiChatBubble[];
  sending: boolean;

  status?: AiStatus;
  statusLoading: boolean;

  context: AiPageContextInfo;

  open: boolean;
  setOpen: (open: boolean) => void;
  send: (text: string) => Promise<void>;
  stopGenerating: () => void;
  clear: () => void;
  refreshStatus: () => void;
}

const SESSION_HISTORY_KEY = 'sk-ai-chat-history';

function loadSessionHistory(): AiChatBubble[] {
  try {
    const raw = window.sessionStorage.getItem(SESSION_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-40) : [];
  } catch {
    return [];
  }
}

function saveSessionHistory(list: AiChatBubble[]) {
  try {
    window.sessionStorage.setItem(SESSION_HISTORY_KEY, JSON.stringify(list.slice(-40)));
  } catch {
    // ignore storage errors
  }
}

const AiAssistantContext = createContext<AiAssistantValue | null>(null);

let bubbleSeq = 0;

function newBubbleId(): string {
  bubbleSeq += 1;
  return `ai-bubble-${Date.now()}-${bubbleSeq}`;
}

export function AiAssistantProvider({ children }: { children: ReactNode }) {
  const context = usePageContext();
  const [messages, setMessages] = useState<AiChatBubble[]>(() => loadSessionHistory());
  const messagesRef = useRef<AiChatBubble[]>(messages);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const timeoutTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const lastContextLabelRef = useRef<string | undefined>(context.label);
  const [status, setStatus] = useState<AiStatus>();
  const [statusLoading, setStatusLoading] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    saveSessionHistory(messages);
  }, [messages]);

  useEffect(() => {
    const prevLabel = lastContextLabelRef.current;
    lastContextLabelRef.current = context.label;
    if (prevLabel && context.label && prevLabel !== context.label && messagesRef.current.length > 0) {
      const divider: AiChatBubble = {
        id: newBubbleId(),
        role: 'divider',
        content: `已切换到「${context.label}」`,
      };
      messagesRef.current = [...messagesRef.current, divider];
      setMessages(messagesRef.current);
    }
  }, [context.label]);

  const refreshStatus = useCallback(() => {
    setStatusLoading(true);
    getAiStatus()
      .then((next) => setStatus(next))
      // 拿不到状态不算错误：真正的错误会在发送时以中文原因返回，这里不挡用户
      .catch(() => setStatus(undefined))
      .finally(() => setStatusLoading(false));
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || sendingRef.current) {
        return;
      }
      const userBubble: AiChatBubble = { id: newBubbleId(), role: 'user', content };

      const history = [...messagesRef.current, userBubble]
        .filter((item) => item.role !== 'divider' && !item.error && item.content.trim().length > 0)
        .map((item) => ({ role: item.role as 'user' | 'assistant', content: item.content }));
      messagesRef.current = [...messagesRef.current, userBubble];
      setMessages(messagesRef.current);
      sendingRef.current = true;
      setSending(true);
      const controller = new AbortController();
      abortRef.current = controller;
      if (timeoutTimerRef.current !== null) {
        window.clearTimeout(timeoutTimerRef.current);
      }
      const timeoutTimer = window.setTimeout(() => controller.abort(), 120_000);
      timeoutTimerRef.current = timeoutTimer;
      try {
        const reply = await chatWithAi(
          { messages: history, context: context.payload },
          { signal: controller.signal },
        );
        if (!mountedRef.current || controller.signal.aborted) return;
        const bubble: AiChatBubble = {
          id: newBubbleId(),
          role: 'assistant',
          content: reply.reply || '（AI 没有返回内容）',
          contextLabel: reply.contextLabel,
          model: reply.model,
          totalTokens: reply.totalTokens,
          mocked: reply.mocked,
          action: reply.action,
        };
        messagesRef.current = [...messagesRef.current, bubble];
        setMessages(messagesRef.current);
      } catch (error) {
        if (!mountedRef.current) return;
        const msg = (error as Error)?.message || 'AI 暂时不可用，请稍后再试';
        const bubble: AiChatBubble = { id: newBubbleId(), role: 'assistant', content: '', error: msg };
        messagesRef.current = [...messagesRef.current, bubble];
        setMessages(messagesRef.current);
        if (!controller.signal.aborted) {
          refreshStatus();
        }
      } finally {
        window.clearTimeout(timeoutTimer);
        if (timeoutTimerRef.current === timeoutTimer) {
          timeoutTimerRef.current = null;
        }
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        sendingRef.current = false;
        if (mountedRef.current) {
          setSending(false);
        }
      }
    },
    [context.payload, refreshStatus],
  );

  const stopGenerating = useCallback(() => {
    if (timeoutTimerRef.current !== null) {
      window.clearTimeout(timeoutTimerRef.current);
      timeoutTimerRef.current = null;
    }
    abortRef.current?.abort();
  }, []);

  const clear = useCallback(() => {
    if (timeoutTimerRef.current !== null) {
      window.clearTimeout(timeoutTimerRef.current);
      timeoutTimerRef.current = null;
    }
    abortRef.current?.abort();
    messagesRef.current = [];
    setMessages([]);
    try {
      window.sessionStorage.removeItem(SESSION_HISTORY_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const handleLogout = () => {
      clear();
      setOpen(false);
    };
    window.addEventListener(LOGOUT_EVENT, handleLogout);
    return () => {
      mountedRef.current = false;
      window.removeEventListener(LOGOUT_EVENT, handleLogout);
      if (timeoutTimerRef.current !== null) {
        window.clearTimeout(timeoutTimerRef.current);
        timeoutTimerRef.current = null;
      }
      abortRef.current?.abort();
    };
  }, [clear]);

  const value = useMemo<AiAssistantValue>(
    () => ({
      messages,
      sending,
      status,
      statusLoading,
      context,
      open,
      setOpen,
      send,
      stopGenerating,
      clear,
      refreshStatus,
    }),
    [clear, context, messages, open, refreshStatus, send, sending, status, statusLoading, stopGenerating],
  );

  return <AiAssistantContext.Provider value={value}>{children}</AiAssistantContext.Provider>;
}

/** 组件内部用它拿状态；放在 provider 外面时会直接抛错（比拿到 undefined 再炸更容易定位） */
export function useAiAssistant(): AiAssistantValue {
  const value = useContext(AiAssistantContext);
  if (!value) {
    throw new Error('useAiAssistant 必须在 <AiAssistantProvider> 内使用');
  }
  return value;
}
