import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { ArrowRightOutlined, LoadingOutlined, ReloadOutlined } from '@ant-design/icons';
import CryptoJS from 'crypto-js';
import LinkAction from './LinkAction';
import { post } from '../api';








const CAPTCHA_TYPE = 'blockPuzzle';

const BG_WIDTH = 310;
const HANDLE = 40;
const MIN_DRAG = 10;

interface CaptchaResponse {
  repCode?: string;
  repMsg?: string;
  success?: boolean;
  repData?: {
    token?: string;
    secretKey?: string;
    originalImageBase64?: string;
    jigsawImageBase64?: string;
  };
}

type Phase = 'loading' | 'ready' | 'checking' | 'ok' | 'fail';

/** 后端 9999 / 「服务出了点问题」对用户没有意义，统一换成能照着做的提示 */
function friendlyMessage(raw?: string): string {
  if (!raw || raw.includes('服务出了点问题')) {
    return '验证码服务暂时不可用，请稍后重试；如果一直失败，请联系管理员';
  }
  return raw;
}

/** AES-ECB-PKCS7 → base64，与后端 aj-captcha AESUtil 对齐 */
function aesEncrypt(text: string, secretKey: string): string {
  return CryptoJS.AES.encrypt(text, CryptoJS.enc.Utf8.parse(secretKey), {
    mode: CryptoJS.mode.ECB,
    padding: CryptoJS.pad.Pkcs7,
  }).toString();
}

/** clientUid 与旧前端一致：localStorage["slider"] = "slider-"，持久化避免每次刷新都换 */
function getClientUid(): string {
  try {
    const saved = localStorage.getItem('slider');
    if (saved) return saved;
    const uuid =
      typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
    const uid = `slider-${uuid}`;
    localStorage.setItem('slider', uid);
    return uid;
  } catch {
    return `slider-${Date.now()}`;
  }
}

export default function LoginCaptcha({
  onVerified,
}: {
  onVerified: (captchaVerification: string) => void;
}) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [msg, setMsg] = useState('');
  const [images, setImages] = useState<{ bg: string; piece: string }>();
  const [dims, setDims] = useState({ bgW: 0, pieceW: 0 });
  const [left, setLeft] = useState(0);
  const bgRef = useRef<HTMLImageElement>(null);
  const leftRef = useRef(0);
  const drag = useRef<{ startX: number; startLeft: number } | null>(null);
  const tokenRef = useRef('');
  const secretRef = useRef('');
  const mountedRef = useRef(true);
  const retryTimerRef = useRef<number | null>(null);
  const reqSeqRef = useRef(0);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const refresh = useCallback(async () => {
    clearRetryTimer();
    const seq = ++reqSeqRef.current;
    setPhase('loading');
    setMsg('');
    setLeft(0);
    leftRef.current = 0;
    tokenRef.current = '';
    secretRef.current = '';
    setImages(undefined);
    try {
      const res = await post<CaptchaResponse>('/captcha/get', {
        captchaType: CAPTCHA_TYPE,
        ts: Date.now(),
        clientUid: getClientUid(),
      });
      if (!mountedRef.current || reqSeqRef.current !== seq) return;
      const data = res?.repData;
      if (
        res?.repCode !== '0000' ||
        !data?.token ||
        !data.secretKey ||
        !data.originalImageBase64 ||
        !data.jigsawImageBase64
      ) {
        setPhase('fail');
        setMsg(friendlyMessage(res?.repMsg));
        return;
      }
      tokenRef.current = data.token;
      secretRef.current = data.secretKey;
      setImages({ bg: data.originalImageBase64, piece: data.jigsawImageBase64 });
      setPhase('ready');
    } catch (e) {
      if (!mountedRef.current || reqSeqRef.current !== seq) return;
      console.error('captcha get failed', e);
      setPhase('fail');
      setMsg('验证码加载失败，请检查网络后重试');
    }
  }, [clearRetryTimer]);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    return () => {
      mountedRef.current = false;
      reqSeqRef.current += 1;
      clearRetryTimer();
    };
  }, [refresh, clearRetryTimer]);

  const moveTo = (next: number) => {
    const barWidth = bgRef.current?.clientWidth ?? BG_WIDTH;
    const clamped = Math.max(0, Math.min(Math.max(0, barWidth - HANDLE), next));
    leftRef.current = clamped;
    setLeft(clamped);
  };

  const check = async () => {
    clearRetryTimer();
    const seq = ++reqSeqRef.current;
    const barWidth = bgRef.current?.clientWidth ?? BG_WIDTH;

    const x = Math.round((leftRef.current * BG_WIDTH) / barWidth);
    const pointJson = aesEncrypt(JSON.stringify({ x, y: 5 }), secretRef.current);
    setPhase('checking');
    try {
      const res = await post<CaptchaResponse>('/captcha/check', {
        captchaType: CAPTCHA_TYPE,
        ts: Date.now(),
        token: tokenRef.current,
        pointJson,
      });
      if (!mountedRef.current || reqSeqRef.current !== seq) return;
      if (res?.repCode === '0000') {
        setPhase('ok');
        setMsg('验证成功');

        onVerified(aesEncrypt(`${tokenRef.current}---${JSON.stringify({ x, y: 5 })}`, secretRef.current));
        return;
      }
      setPhase('fail');

      setMsg(res?.repCode === '6111' ? '验证失败，请重试' : friendlyMessage(res?.repMsg));
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        if (mountedRef.current) void refresh();
      }, 1000);
    } catch {
      if (!mountedRef.current || reqSeqRef.current !== seq) return;
      setPhase('fail');
      setMsg('验证失败，请重试');
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        if (mountedRef.current) void refresh();
      }, 1000);
    }
  };

  /** 键盘也能完成验证：方向键微调，Enter/空格提交（role=slider 的标准交互） */
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (phase !== 'ready') return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      moveTo(leftRef.current + (e.key === 'ArrowRight' ? 2 : -2));
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      moveTo(0);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (leftRef.current >= MIN_DRAG) void check();
    }
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (phase !== 'ready') return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // 个别浏览器/合成事件拿不到 pointer 捕获，拖动依然走 pointermove
    }
    drag.current = { startX: e.clientX, startLeft: leftRef.current };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    moveTo(drag.current.startLeft + (e.clientX - drag.current.startX));
  };

  const onPointerUp = () => {
    if (!drag.current) return;
    drag.current = null;
    if (leftRef.current < MIN_DRAG) {
      moveTo(0);
      return;
    }
    void check();
  };

  const pieceRatio = dims.bgW > 0 && dims.pieceW > 0 ? dims.pieceW / dims.bgW : 47 / BG_WIDTH;
  const hint =
    phase === 'ok'
      ? '验证成功'
      : phase === 'fail'
        ? msg || '验证失败，请重试'
        : phase === 'checking'
          ? '校验中…'
          : '向右拖动滑块完成验证';

  return (
    <div style={{ marginBottom: 18 }}>
      <div
        style={{
          fontSize: 10,
          letterSpacing: '0.18em',
          color: 'var(--bp-text-soft)',
          textTransform: 'uppercase',
          marginBottom: 8,
        }}
      >
        Security check / 安全验证
      </div>

      <div
        className="bp-corners"
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: BG_WIDTH,
          border: '1px solid var(--bp-line)',
          background: 'var(--bp-panel-strong)',
        }}
      >
        {images ? (
          <div style={{ position: 'relative', overflow: 'hidden' }}>
            <img
              ref={bgRef}
              alt="验证码底图"
              src={`data:image/png;base64,${images.bg}`}
              draggable={false}
              onLoad={(e) => {
                const bgW = e.currentTarget.naturalWidth;
                setDims((d) => ({ ...d, bgW }));
              }}
              onError={() => {
                setPhase('fail');
                setMsg('验证码图片加载失败，请重试');
              }}
              style={{ width: '100%', display: 'block', userSelect: 'none' }}
            />
            <img
              alt=""
              src={`data:image/png;base64,${images.piece}`}
              draggable={false}
              onLoad={(e) => {
                const pieceW = e.currentTarget.naturalWidth;
                setDims((d) => ({ ...d, pieceW }));
              }}
              onError={() => {
                setPhase('fail');
                setMsg('验证码图片加载失败，请重试');
              }}
              style={{
                position: 'absolute',
                left,
                top: 0,
                width: `${pieceRatio * 100}%`,
                height: '100%',
                pointerEvents: 'none',
                userSelect: 'none',
              }}
            />
            <button
              type="button"
              aria-label="刷新验证码"
              title="刷新验证码"
              onClick={() => void refresh()}
              style={{
                position: 'absolute',
                top: 4,
                right: 4,
                width: 26,
                height: 26,
                padding: 0,
                border: 0,
                cursor: 'pointer',
                color: 'var(--bp-on-primary)',
                background: 'var(--xuri-bg-media-overlay)',
                lineHeight: '26px',
              }}
            >
              <ReloadOutlined />
            </button>
            {phase === 'loading' && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'var(--bp-mask)',
                  fontSize: 11,
                  color: 'var(--bp-text-soft)',
                }}
              >
                <LoadingOutlined style={{ marginRight: 6 }} />
                验证码加载中…
              </div>
            )}
            {phase === 'fail' && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: 12,
                  textAlign: 'center',
                  background: 'var(--bp-mask)',
                  fontSize: 11,
                  color: 'var(--bp-text-soft)',
                }}
              >
                <span>{msg || '验证码加载失败，请重试'}</span>
                <LinkAction onClick={() => void refresh()}>重新加载</LinkAction>
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              height: 155,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              fontSize: 11,
              color: 'var(--bp-text-soft)',
            }}
          >
            {phase === 'fail' ? (
              <>
                <span>{msg || '验证码加载失败'}</span>
                <LinkAction onClick={() => void refresh()}>重试</LinkAction>
              </>
            ) : (
              <>
                <LoadingOutlined />
                验证码加载中…
              </>
            )}
          </div>
        )}

        <div
          style={{
            position: 'relative',
            height: HANDLE,
            borderTop: '1px solid var(--bp-line)',
            background: 'var(--bp-fill-weak)',
            userSelect: 'none',
            touchAction: 'none',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              bottom: 0,
              width: left,
              background: 'var(--bp-blue-weak)',
              pointerEvents: 'none',
            }}
          />
          <span
            aria-live="polite"
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
              color: phase === 'fail' ? 'var(--bp-orange)' : 'var(--bp-text-soft)',
              pointerEvents: 'none',
            }}
          >
            {hint}
          </span>
          <div
            role="slider"
            aria-label="向右拖动完成验证"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(left)}
            aria-valuetext={`已拖动 ${Math.round(left)} 像素`}
            aria-disabled={phase !== 'ready'}
            tabIndex={phase === 'ready' ? 0 : -1}
            title="拖动到拼图缺口位置；也可用方向键微调，Enter 提交"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={onKeyDown}
            style={{
              position: 'absolute',
              left,
              top: 0,
              width: HANDLE,
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: phase === 'ok' ? 'var(--bp-handle-bg)' : 'var(--bp-handle-bg-idle)',
              border: '1px solid var(--bp-line)',
              color: 'var(--bp-on-primary)',
              cursor: phase === 'ready' ? 'grab' : 'default',
              touchAction: 'none',
            }}
          >
            {phase === 'ok' ? '✓' : <ArrowRightOutlined />}
          </div>
        </div>
      </div>
    </div>
  );
}
