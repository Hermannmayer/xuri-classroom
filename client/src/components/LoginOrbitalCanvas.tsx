import { useEffect, useRef } from 'react';

interface OrbitalNode {
  orbitIndex: number;
  angle: number;
  speed: number;
  size: number;
  accent: boolean;
}

/**
 * 工程蓝图分度盘与轨道背景画布（登录页专用）
 * 特点：清晰克制的工程刻度线 + 缓慢旋转弧段 + 轻微鼠标视差
 * 自动响应 prefers-reduced-motion 与 data-xuri-login-fx / data-xuri-orbit-fx 开关
 */
export default function LoginOrbitalCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const mediaReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let sweepAngle = 0;

    // 轻微平滑视差（最大 ±14px）
    let targetPx = 0;
    let targetPy = 0;
    let curPx = 0;
    let curPy = 0;

    const nodes: OrbitalNode[] = [
      { orbitIndex: 0, angle: 0.45, speed: 0.0014, size: 3.4, accent: true },
      { orbitIndex: 0, angle: 3.6, speed: 0.0014, size: 2.3, accent: false },
      { orbitIndex: 1, angle: 1.25, speed: -0.00095, size: 2.8, accent: false },
      { orbitIndex: 1, angle: 4.35, speed: -0.00095, size: 3.2, accent: true },
      { orbitIndex: 2, angle: 2.15, speed: 0.0006, size: 2.5, accent: false },
      { orbitIndex: 2, angle: 5.25, speed: 0.0006, size: 2.8, accent: false },
    ];

    const isFxDisabled = () => {
      const ds = document.documentElement.dataset;
      return (
        mediaReduce.matches ||
        ds.xuriLoginFx === 'off' ||
        ds.xuriOrbitFx === 'off' ||
        ds.xuriExamQuiet === 'true'
      );
    };

    const isDarkMode = () => {
      const ds = document.documentElement.dataset;
      return ds.mode === 'dark' || ds.theme === 'dark';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (width <= 0 || height <= 0) return;
      targetPx = ((e.clientX / width) - 0.5) * 28;
      targetPy = ((e.clientY / height) - 0.5) * 20;
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (animate: boolean) => {
      ctx.clearRect(0, 0, width, height);
      const dark = isDarkMode();

      curPx += (targetPx - curPx) * 0.05;
      curPy += (targetPy - curPy) * 0.05;
      if (animate) {
        sweepAngle += 0.0022;
      }

      const strokeMain = dark ? 'rgba(130, 185, 245, 0.24)' : 'rgba(30, 58, 95, 0.20)';
      const strokeSub = dark ? 'rgba(130, 185, 245, 0.12)' : 'rgba(30, 58, 95, 0.11)';
      const accentColor = dark ? 'rgba(255, 138, 92, 0.84)' : 'rgba(194, 65, 12, 0.78)';
      const accentSoft = dark ? 'rgba(255, 138, 92, 0.34)' : 'rgba(194, 65, 12, 0.30)';
      const nodeColor = dark ? 'rgba(147, 197, 253, 0.72)' : 'rgba(30, 58, 95, 0.62)';

      const cx = (width >= 960 ? width * 0.27 : width * 0.5) - curPx;
      const cy = height * 0.5 - curPy;
      const baseR = Math.min(width, height) * 0.25;
      const radii = [baseR * 0.74, baseR * 1.2, baseR * 1.72];

      // 十字基准轴线
      ctx.save();
      ctx.strokeStyle = strokeSub;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(cx - radii[2] * 1.22, cy);
      ctx.lineTo(cx + radii[2] * 1.22, cy);
      ctx.moveTo(cx, cy - radii[2] * 1.22);
      ctx.lineTo(cx, cy + radii[2] * 1.22);
      ctx.stroke();
      ctx.restore();

      // 同心工程刻度轨道
      radii.forEach((r, idx) => {
        ctx.save();
        ctx.strokeStyle = idx === 1 ? strokeMain : strokeSub;
        ctx.lineWidth = idx === 1 ? 1.3 : 1;
        if (idx === 2) {
          ctx.setLineDash([7, 8]);
        }
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();

        // 24 方向细刻度
        ctx.setLineDash([]);
        const ticks = idx === 1 ? 24 : 12;
        for (let k = 0; k < ticks; k++) {
          const theta = (k * Math.PI * 2) / ticks;
          const major = k % 3 === 0;
          const inner = r - (major ? 7 : 3);
          const outer = r + (major ? 7 : 3);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(theta) * inner, cy + Math.sin(theta) * inner);
          ctx.lineTo(cx + Math.cos(theta) * outer, cy + Math.sin(theta) * outer);
          ctx.stroke();
        }
        ctx.restore();
      });

      // 中轨焦橙色分度扫描弧
      ctx.save();
      ctx.strokeStyle = accentSoft;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, radii[1], sweepAngle, sweepAngle + Math.PI * 0.34);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, radii[0], -sweepAngle * 1.2, -sweepAngle * 1.2 + Math.PI * 0.26);
      ctx.stroke();
      ctx.restore();

      // 轨道坐标节点
      const coords: { x: number; y: number; accent: boolean; size: number }[] = [];
      for (const n of nodes) {
        if (animate) {
          n.angle += n.speed;
        }
        const r = radii[n.orbitIndex];
        const x = cx + Math.cos(n.angle) * r;
        const y = cy + Math.sin(n.angle) * r;
        coords.push({ x, y, accent: n.accent, size: n.size });
      }

      ctx.save();
      ctx.strokeStyle = strokeSub;
      ctx.lineWidth = 1;
      for (let i = 0; i < coords.length; i++) {
        const next = coords[(i + 1) % coords.length];
        ctx.beginPath();
        ctx.moveTo(coords[i].x, coords[i].y);
        ctx.lineTo(next.x, next.y);
        ctx.stroke();
      }
      ctx.restore();

      for (const p of coords) {
        ctx.save();
        ctx.fillStyle = p.accent ? accentColor : nodeColor;
        ctx.fillRect(p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
        if (p.accent) {
          ctx.strokeStyle = accentColor;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(p.x - 8, p.y - 8, 16, 16);
        }
        ctx.restore();
      }
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const loop = () => {
      if (isFxDisabled()) {
        ctx.clearRect(0, 0, width, height);
        return;
      }
      drawFrame(true);
      rafId = window.requestAnimationFrame(loop);
    };

    if (!isFxDisabled()) {
      rafId = window.requestAnimationFrame(loop);
    }

    const observer = new MutationObserver(() => {
      window.cancelAnimationFrame(rafId);
      if (isFxDisabled()) {
        ctx.clearRect(0, 0, width, height);
      } else {
        rafId = window.requestAnimationFrame(loop);
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-mode', 'data-theme', 'data-xuri-login-fx', 'data-xuri-orbit-fx'],
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      observer.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="sk-login-orbital-canvas" aria-hidden="true" />;
}
