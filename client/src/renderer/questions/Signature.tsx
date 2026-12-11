/** 签名题：Canvas 手写 → PNG → 上传，答案按后端约定存 { 空位id: fileId } */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { App, Button, Modal, Segmented } from 'antd';
import {
  CheckOutlined,
  ClearOutlined,
  CloseOutlined,
  EditOutlined,
  ExpandOutlined,
  FullscreenOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import { useParams } from 'react-router-dom';
import { post } from '../../api';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useThemeMode } from '../../theme/ThemeProvider';
import type { AnswerValue, QuestionComponentProps } from '../types';
import { blankId } from './answers';
import { QuestionFrame, useAnswerState } from './shared';
import '../../styles/signature.css';




const PEN_SIZES = [
  { label: '细', value: 2 },
  { label: '中', value: 3.5 },
  { label: '粗', value: 5 },
];


const THIN_RATIO = 0.45;


const FAST_SPEED = 2.2;


const INK_FALLBACK = '#111111';
const PAPER_FALLBACK = '#ffffff';

function themeColor(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function inkColor(): string {
  return themeColor('--bp-paper-ink', INK_FALLBACK);
}

function paperColor(): string {
  return themeColor('--bp-paper', PAPER_FALLBACK);
}


const PREVIEW_CACHE_LIMIT = 20;


const FILE_TYPE_ANSWER_ATTACHMENT = 4;




interface InkPoint {
  x: number;
  y: number;
  w: number;
}

interface InkStroke {
  points: InkPoint[];
}



const previewCache = new Map<string, string>();

function rememberPreview(fileId: string, dataUrl: string) {
  if (previewCache.size >= PREVIEW_CACHE_LIMIT) previewCache.clear();
  previewCache.set(fileId, dataUrl);
}

/** ------ 取值 / 坐标 ------ */

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** 从答案里取签名文件 id：优先空位 id，兜底取第一个字符串值 */
function signatureFileId(answer: AnswerValue, blank: string): string {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return '';
  const map = answer as Record<string, unknown>;
  const hit = map[blank];
  if (typeof hit === 'string' && hit) return hit;
  for (const value of Object.values(map)) {
    if (typeof value === 'string' && value) return value;
  }
  return '';
}

/* ------ 画布 ------ */

/** 按设备像素比重设后备缓冲（不放大在高分屏上笔迹会发虚），返回 CSS 像素坐标系的上下文 */
function canvasContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = inkColor();
  return ctx;
}

/** 画一条笔画 */
function traceStroke(
  ctx: CanvasRenderingContext2D,
  stroke: InkStroke,
  width: number,
  height: number,
  from = 0,
) {
  const points = stroke.points.map((point) => ({
    x: point.x * width,
    y: point.y * height,
    w: Math.max(1, point.w * height),
  }));
  if (points.length === 0) return;
  if (points.length === 1) {

    const only = points[0];
    ctx.beginPath();
    ctx.fillStyle = inkColor();
    ctx.arc(only.x, only.y, only.w / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  for (let i = Math.max(1, from); i < points.length; i += 1) {
    const prev = points[i - 1];
    const current = points[i];
    const before = points[i - 2] ?? prev;
    const startX = (before.x + prev.x) / 2;
    const startY = (before.y + prev.y) / 2;
    const endX = (prev.x + current.x) / 2;
    const endY = (prev.y + current.y) / 2;
    ctx.beginPath();
    ctx.lineWidth = current.w;
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(prev.x, prev.y, endX, endY);
    ctx.stroke();

    if (i === points.length - 1) {
      ctx.beginPath();
      ctx.lineWidth = current.w;
      ctx.moveTo(endX, endY);
      ctx.lineTo(current.x, current.y);
      ctx.stroke();
    }
  }
}

/** 重绘整块画布（撤销、清空、尺寸变化都走这里） */
function repaint(canvas: HTMLCanvasElement, strokes: InkStroke[], extra?: InkStroke | null) {
  const ctx = canvasContext(canvas);
  if (!ctx) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  ctx.clearRect(0, 0, width, height);
  for (const stroke of strokes) traceStroke(ctx, stroke, width, height);
  if (extra) traceStroke(ctx, extra, width, height);
}

/** 导出用的是画布的 2 倍分辨率（上限 1600px 宽），缩略图和打印都够清晰 */
function exportSignature(canvas: HTMLCanvasElement, strokes: InkStroke[]): string {
  const rawW = Math.max(320, Math.round((canvas.clientWidth || 640) * 2));
  const rawH = Math.max(120, Math.round((canvas.clientHeight || 200) * 2));
  const scale = rawW > 1600 ? 1600 / rawW : 1;
  const width = Math.round(rawW * scale);
  const height = Math.round(rawH * scale);
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('当前浏览器不支持 canvas，无法导出签名');
  ctx.fillStyle = paperColor();
  ctx.fillRect(0, 0, width, height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = inkColor();
  for (const stroke of strokes) traceStroke(ctx, stroke, width, height);
  return out.toDataURL('image/png');
}

/** dataURL → Blob：上传要的是二进制 */
function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  const head = comma >= 0 ? dataUrl.slice(0, comma) : '';
  const mime = /:(.*?);/.exec(head)?.[1] || 'image/png';
  const binary = atob(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** ------ 组件 ------ */

export default function Signature(props: QuestionComponentProps) {
  const { schema, mode, disabled, number } = props;
  const { message } = App.useApp();


  const params = useParams<{ id?: string }>();
  const projectId = params.id ?? '';
  const { mode: themeMode } = useThemeMode();
  const isMobile = useIsMobile();
  const isCoarsePointer =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  const useFullscreenOverlay = isMobile || isCoarsePointer;
  const [answer, setAnswer] = useAnswerState(props);
  const blank = blankId(schema) ?? schema.id;
  const fileId = signatureFileId(answer, blank);
  const locked = mode !== 'answer' || Boolean(disabled);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const expandedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<InkStroke[]>([]);
  const draftRef = useRef<InkStroke | null>(null);
  const pointerRef = useRef<number | null>(null);
  const lastRef = useRef<{ x: number; y: number; t: number } | null>(null);

  const [pen, setPen] = useState(PEN_SIZES[1].value);

  const [inkCount, setInkCount] = useState(0);

  const [touched, setTouched] = useState(false);

  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [viewport, setViewport] = useState(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 375, h: 812 },
  );
  const isPortrait = viewport.h > viewport.w;
  const [uploading, setUploading] = useState(false);
  const [brokenPreview, setBrokenPreview] = useState(false);

  const rotated = useFullscreenOverlay && expanded && isPortrait;
  const activeCanvas = () => (expanded ? expandedCanvasRef.current : canvasRef.current);


  const showPad = locked || editing || !fileId;
  const cachedPreview = fileId ? previewCache.get(fileId) : undefined;

  const imageSrc = cachedPreview ?? (fileId ? '/api/public/preview/' + fileId : '');
  const showImage = Boolean(cachedPreview) || (Boolean(imageSrc) && !brokenPreview);


  useEffect(() => {
    setEditing(false);
    setExpanded(false);
    setPreviewOpen(false);
  }, [schema.id]);

  useEffect(() => {
    setBrokenPreview(false);
  }, [fileId]);

  useEffect(() => {
    if (!expanded || !useFullscreenOverlay) return undefined;
    const update = () => {
      const vv = window.visualViewport;
      setViewport({
        w: Math.round(vv?.width || window.innerWidth),
        h: Math.round(vv?.height || window.innerHeight),
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    const orientation = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (o: string) => Promise<void>; unlock?: () => void })
      | undefined;
    orientation?.lock?.('landscape').catch(() => undefined);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
      try {
        orientation?.unlock?.();
      } catch {
        // ignore unsupported unlock
      }
    };
  }, [expanded, useFullscreenOverlay]);

  useEffect(() => {
    if (!expanded || !useFullscreenOverlay) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [expanded, useFullscreenOverlay]);

  useEffect(() => {
    if (!showPad) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    repaint(canvas, strokesRef.current, draftRef.current);
    const observer = new ResizeObserver(() => repaint(canvas, strokesRef.current, draftRef.current));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [showPad, expanded, themeMode]);

  useEffect(() => {
    if (!showPad || !expanded) return undefined;
    const raf = requestAnimationFrame(() => {
      const canvas = expandedCanvasRef.current;
      if (canvas) repaint(canvas, strokesRef.current, draftRef.current);
    });
    const canvas = expandedCanvasRef.current;
    if (!canvas) return () => cancelAnimationFrame(raf);
    repaint(canvas, strokesRef.current, draftRef.current);
    const observer = new ResizeObserver(() => repaint(canvas, strokesRef.current, draftRef.current));
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [showPad, expanded, useFullscreenOverlay, isPortrait, viewport.w, viewport.h, themeMode]);

  /** 速度 → 线宽：运笔越快越细；压感只认手写笔（鼠标恒为 0.5、触摸恒为 1，用了反而失真） */
  const widthUnit = (canvas: HTMLCanvasElement, speed: number, pressure: number) => {
    const swift = Math.min(1, speed / FAST_SPEED);
    const base = pen * (1 - swift * (1 - THIN_RATIO));
    const weight = pressure > 0 ? 0.65 + pressure * 0.7 : 1;
    return Math.max(1, base * weight) / Math.max(1, canvas.clientHeight);
  };

  const pointOf = (
    event: React.PointerEvent<HTMLCanvasElement>,
    canvas: HTMLCanvasElement,
    isRotated: boolean,
  ) => {
    const rect = canvas.getBoundingClientRect();
    if (isRotated) {
      return {
        x: clamp01(rect.height ? (event.clientY - rect.top) / rect.height : 0),
        y: clamp01(rect.width ? 1 - (event.clientX - rect.left) / rect.width : 0),
      };
    }
    return {
      x: clamp01(rect.width ? (event.clientX - rect.left) / rect.width : 0),
      y: clamp01(rect.height ? (event.clientY - rect.top) / rect.height : 0),
    };
  };

  const handleDown = (event: React.PointerEvent<HTMLCanvasElement>, isRotated = false) => {
    if (locked || event.button !== 0) return;
    const canvas = activeCanvas();
    if (!canvas) return;
    const point = pointOf(event, canvas, isRotated);

    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // 合成事件或指针已失效时浏览器会抛 NotFoundError，忽略即可，画布照样能画
    }
    pointerRef.current = event.pointerId;
    lastRef.current = { x: point.x, y: point.y, t: event.timeStamp };
    const pressure = event.pointerType === 'pen' ? event.pressure : 0;
    const width = widthUnit(canvas, 0, pressure);
    draftRef.current = { points: [{ x: point.x, y: point.y, w: width }] };
    setTouched(true);

    const ctx = canvasContext(canvas);
    if (ctx) {
      ctx.beginPath();
      ctx.fillStyle = inkColor();
      ctx.arc(
        point.x * canvas.clientWidth,
        point.y * canvas.clientHeight,
        (width * canvas.clientHeight) / 2,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  };

  const handleMove = (event: React.PointerEvent<HTMLCanvasElement>, isRotated = false) => {
    const draft = draftRef.current;
    const canvas = activeCanvas();
    const last = lastRef.current;
    if (locked || !draft || !canvas || !last || pointerRef.current !== event.pointerId) return;
    const point = pointOf(event, canvas, isRotated);

    const distance = Math.hypot(
      (point.x - last.x) * canvas.clientWidth,
      (point.y - last.y) * canvas.clientHeight,
    );
    const speed = distance / Math.max(1, event.timeStamp - last.t);
    const pressure = event.pointerType === 'pen' ? event.pressure : 0;
    draft.points.push({ x: point.x, y: point.y, w: widthUnit(canvas, speed, pressure) });
    lastRef.current = { x: point.x, y: point.y, t: event.timeStamp };
    const ctx = canvasContext(canvas);
    if (ctx) {
      traceStroke(ctx, draft, canvas.clientWidth, canvas.clientHeight, draft.points.length - 1);
    }
  };

  const handleUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointerRef.current !== event.pointerId) return;
    const canvas = activeCanvas();
    const draft = draftRef.current;
    pointerRef.current = null;
    draftRef.current = null;
    lastRef.current = null;
    if (canvas?.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (!canvas || !draft || draft.points.length === 0) return;
    strokesRef.current = [...strokesRef.current, draft];
    setInkCount(strokesRef.current.length);

    repaint(canvas, strokesRef.current);
  };

  const undo = () => {
    if (strokesRef.current.length === 0) return;
    strokesRef.current = strokesRef.current.slice(0, -1);
    setInkCount(strokesRef.current.length);
    setTouched(strokesRef.current.length > 0);
    if (canvasRef.current) repaint(canvasRef.current, strokesRef.current);
    if (expandedCanvasRef.current) repaint(expandedCanvasRef.current, strokesRef.current);
  };

  const clear = () => {
    strokesRef.current = [];
    draftRef.current = null;
    pointerRef.current = null;
    setInkCount(0);
    setTouched(false);
    if (canvasRef.current) repaint(canvasRef.current, []);
    if (expandedCanvasRef.current) repaint(expandedCanvasRef.current, []);
  };

  const startResign = () => {
    clear();
    setBrokenPreview(false);
    setPreviewOpen(false);
    setEditing(true);
  };

  const save = async () => {
    const canvas = activeCanvas();
    if (!canvas || strokesRef.current.length === 0) {
      message.warning('请先手写签名');
      return;
    }
    if (!projectId) {
      message.error('当前页面缺少试卷信息，无法保存签名');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = exportSignature(canvas, strokesRef.current);
      const form = new FormData();
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const ts = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      const rand4 = Math.random().toString(36).slice(2, 6);
      form.append('file', dataUrlToBlob(dataUrl), `签名_${ts}_${rand4}.png`);
      form.append('projectId', projectId);
      form.append('questionId', schema.id);
      form.append('fileType', String(FILE_TYPE_ANSWER_ATTACHMENT));
      form.append('publicUpload', 'true');
      const uploaded = await post<{ id?: string }>('/api/public/upload', form);
      if (!uploaded?.id) throw new Error('上传失败：接口没有返回文件 id');
      rememberPreview(uploaded.id, dataUrl);
      setAnswer({ [blank]: uploaded.id });
      strokesRef.current = [];
      setInkCount(0);
      setTouched(false);
      setEditing(false);
      setExpanded(false);
      message.success('签名已保存');
    } catch (error) {
      message.error((error as Error).message || '签名上传失败，请重试');
    } finally {
      setUploading(false);
    }
  };

  const hint = locked
    ? mode === 'answer'
      ? '本题已设为不可作答'
      : '设计器中只读预览，答题时可手写签名'
    : schema.attribute?.placeholder || '请在此手写签名';

  return (
    <QuestionFrame schema={schema} number={number}>
      <div className="sk-sign">
        {showPad ? (
          <>
            <div className={locked ? 'sk-sign-pad locked' : 'sk-sign-pad'}>
              <canvas
                ref={canvasRef}
                className="sk-sign-canvas"
                role="img"
                aria-label="手写签名区域"
                onPointerDown={handleDown}
                onPointerMove={handleMove}
                onPointerUp={handleUp}
                onPointerCancel={handleUp}
              />
              {!touched && <span className="sk-sign-hint">{hint}</span>}
            </div>
            {!locked && (
              <div className="sk-sign-tools">
                <span className="sk-sign-tools-label">笔粗</span>
                <Segmented
                  size="small"
                  value={pen}
                  options={PEN_SIZES}
                  onChange={(value) => setPen(Number(value))}
                />
                <Button
                  size="small"
                  icon={useFullscreenOverlay ? <FullscreenOutlined /> : <ExpandOutlined />}
                  onClick={() => setExpanded(true)}
                >
                  {useFullscreenOverlay ? '全屏横屏签名' : '放大签名'}
                </Button>
                <Button size="small" icon={<UndoOutlined />} disabled={inkCount === 0} onClick={undo}>
                  撤销
                </Button>
                <Button size="small" icon={<ClearOutlined />} disabled={inkCount === 0} onClick={clear}>
                  清空
                </Button>
                <Button
                  size="small"
                  type="primary"
                  icon={<CheckOutlined />}
                  loading={uploading}
                  disabled={inkCount === 0}
                  onClick={() => void save()}
                >
                  保存签名
                </Button>
              </div>
            )}
            {!locked && inkCount > 0 && (
              <div style={{ marginTop: 6, fontSize: 12, color: 'var(--bp-orange)' }}>
                已手写签名，请点击「保存签名」以写入答卷
              </div>
            )}
          </>
        ) : (
          <div className="sk-sign-thumb-wrap">
            {showImage ? (
              <img
                className="sk-sign-thumb sk-sign-thumb-clickable"
                src={imageSrc}
                alt="已上传的手写签名"
                title="点击放大查看"
                onClick={() => setPreviewOpen(true)}
                onError={() => setBrokenPreview(true)}
              />
            ) : (
              <div className="sk-sign-broken">签名已保存，当前环境无法预览原图</div>
            )}
            <div className="sk-sign-tools">
              {showImage && (
                <Button size="small" icon={<ExpandOutlined />} onClick={() => setPreviewOpen(true)}>
                  放大查看
                </Button>
              )}
              {!locked && (
                <Button size="small" icon={<EditOutlined />} onClick={startResign}>
                  重签
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      {!locked && showPad && expanded && useFullscreenOverlay && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="sk-sign-fullscreen"
              role="dialog"
              aria-modal="true"
              aria-label="全屏横屏手写签名"
              style={{
                width: viewport.w,
                height: viewport.h,
                zoom: (() => {
                  const z = Number(document.documentElement.style.zoom);
                  return Number.isFinite(z) && z > 0 ? 1 / z : 1;
                })(),
              }}
            >
              <div
                className={rotated ? 'sk-sign-fs-stage rotated' : 'sk-sign-fs-stage'}
                style={
                  rotated
                    ? { width: viewport.h, height: viewport.w }
                    : { width: viewport.w, height: viewport.h }
                }
              >
                <div className="sk-sign-fs-bar">
                  <span className="sk-sign-fs-title">请横屏手写签名</span>
                  <div className="sk-sign-fs-actions">
                    <Segmented
                      size="small"
                      value={pen}
                      options={PEN_SIZES}
                      onChange={(value) => setPen(Number(value))}
                    />
                    <Button size="small" icon={<UndoOutlined />} disabled={inkCount === 0} onClick={undo}>
                      撤销
                    </Button>
                    <Button size="small" icon={<ClearOutlined />} disabled={inkCount === 0} onClick={clear}>
                      清空
                    </Button>
                    <Button size="small" icon={<CloseOutlined />} onClick={() => setExpanded(false)}>
                      取消
                    </Button>
                    <Button
                      size="small"
                      type="primary"
                      icon={<CheckOutlined />}
                      loading={uploading}
                      disabled={inkCount === 0}
                      onClick={() => void save()}
                    >
                      保存签名
                    </Button>
                  </div>
                </div>
                <div className="sk-sign-fs-pad">
                  <canvas
                    ref={expandedCanvasRef}
                    className="sk-sign-canvas"
                    role="img"
                    aria-label="全屏横屏手写签名区域"
                    onPointerDown={(e) => handleDown(e, rotated)}
                    onPointerMove={(e) => handleMove(e, rotated)}
                    onPointerUp={handleUp}
                    onPointerCancel={handleUp}
                  />
                  {!touched && <span className="sk-sign-hint">{hint}</span>}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {!locked && showPad && expanded && !useFullscreenOverlay && (
        <Modal
          title="放大手写签名"
          open
          onCancel={() => setExpanded(false)}
          width="min(92vw, 960px)"
          centered
          destroyOnHidden
          footer={
            <div className="sk-sign-modal-footer">
              <div className="sk-sign-tools">
                <span className="sk-sign-tools-label">笔粗</span>
                <Segmented
                  size="small"
                  value={pen}
                  options={PEN_SIZES}
                  onChange={(value) => setPen(Number(value))}
                />
                <Button size="small" icon={<UndoOutlined />} disabled={inkCount === 0} onClick={undo}>
                  撤销
                </Button>
                <Button size="small" icon={<ClearOutlined />} disabled={inkCount === 0} onClick={clear}>
                  清空
                </Button>
              </div>
              <div className="sk-sign-tools">
                <Button onClick={() => setExpanded(false)}>收起</Button>
                <Button
                  type="primary"
                  icon={<CheckOutlined />}
                  loading={uploading}
                  disabled={inkCount === 0}
                  onClick={() => void save()}
                >
                  保存签名
                </Button>
              </div>
            </div>
          }
        >
          <div className="sk-sign-pad sk-sign-pad-large">
            <canvas
              ref={expandedCanvasRef}
              className="sk-sign-canvas"
              role="img"
              aria-label="放大手写签名区域"
              onPointerDown={(e) => handleDown(e, false)}
              onPointerMove={(e) => handleMove(e, false)}
              onPointerUp={handleUp}
              onPointerCancel={handleUp}
            />
            {!touched && <span className="sk-sign-hint">{hint}</span>}
          </div>
        </Modal>
      )}

      <Modal
        title="签名预览"
        open={previewOpen}
        onCancel={() => setPreviewOpen(false)}
        width="min(92vw, 860px)"
        centered
        destroyOnHidden
        footer={
          <div className="sk-sign-tools" style={{ justifyContent: 'flex-end', marginTop: 0 }}>
            {!locked && (
              <Button icon={<EditOutlined />} onClick={startResign}>
                重签
              </Button>
            )}
            <Button type="primary" onClick={() => setPreviewOpen(false)}>
              关闭
            </Button>
          </div>
        }
      >
        {showImage && (
          <div className="sk-sign-preview-box">
            <img className="sk-sign-preview-img" src={imageSrc} alt="手写签名大图" />
          </div>
        )}
      </Modal>
    </QuestionFrame>
  );
}
