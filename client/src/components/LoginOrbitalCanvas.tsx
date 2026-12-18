import { useEffect, useRef } from 'react';

interface OrbitalNode {
  orbitIndex: number;
  angle: number;
  speed: number;
  size: number;
  accent: boolean;
}

/**
 * 工程蓝图轨道背景画布（登录页专用，轻量低开销）
 * 自动响应：
 *  - prefers-reduced-motion: reduce
 *  - html[data-xuri-login-fx="off"] / html[data-xuri-orbit-fx="off"]
 *  - 亮色 / 深色模式切换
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

    const nodes: OrbitalNode[] = [
      { orbitIndex: 0, angle: 0.4, speed: 0.0011, size: 3.2, accent: true },
      { orbitIndex: 0, angle: 3.5, speed: 0.0011, size: 2.2, accent: false },
      { orbitIndex: 1, angle: 1.2, speed: -0.0008, size: 2.6, accent: false },
      { orbitIndex: 1, angle: 4.3, speed: -0.0008, size: 3.0, accent: true },
      { orbitIndex: 2, angle: 2.1, speed: 0.00055, size: 2.4, accent: false },
      { orbitIndex: 2, angle: 5.2, speed: 0.00055, size: 2.8, accent: false },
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

      const strokeMain = dark ? 'rgba(130, 185, 245, 0.14)' : 'rgba(30, 58, 95, 0.11)';
      const strokeSub = dark ? 'rgba(130, 185, 245, 0.08)' : 'rgba(30, 58, 95, 0.065)';
      const accentColor = dark ? 'rgba(255, 138, 92, 0.72)' : 'rgba(194, 65, 12, 0.68)';
      const nodeColor = dark ? 'rgba(147, 197, 253, 0.6)' : 'rgba(30, 58, 95, 0.5)';

      // 轨道圆心偏向左侧品牌栏，在桌面端形成非对称蓝图视差
      const cx = width >= 960 ? width * 0.28 : width * 0.5;
      const cy = height * 0.52;
      const baseR = Math.min(width, height) * 0.24;
      const radii = [baseR * 0.72, baseR * 1.18, baseR * 1.68];

      // 十字基准轴线
      ctx.save();
      ctx.strokeStyle = strokeSub;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(cx - radii[2] * 1.25, cy);
      ctx.lineTo(cx + radii[2] * 1.25, cy);
      ctx.moveTo(cx, cy - radii[2] * 1.25);
      ctx.lineTo(cx, cy + radii[2] * 1.25);
      ctx.stroke();
      ctx.restore();

      // 同心工程刻度轨道
      radii.forEach((r, idx) => {
        ctx.save();
        ctx.strokeStyle = idx === 1 ? strokeMain : strokeSub;
        ctx.lineWidth = idx === 1 ? 1.2 : 1;
        if (idx === 2) {
          ctx.setLineDash([6, 8]);
        }
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();

        // 12 方向刻度短线
        ctx.setLineDash([]);
        for (let k = 0; k < 12; k++) {
          const theta = (k * Math.PI) / 6;
          const inner = r - (k % 3 === 0 ? 6 : 3);
          const outer = r + (k % 3 === 0 ? 6 : 3);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(theta) * inner, cy + Math.sin(theta) * inner);
          ctx.lineTo(cx + Math.cos(theta) * outer, cy + Math.sin(theta) * outer);
          ctx.stroke();
        }
        ctx.restore();
      });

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

      // 节点间极淡三角连线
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

      // 绘制节点与十字取景框
      for (const p of coords) {
        ctx.save();
        ctx.fillStyle = p.accent ? accentColor : nodeColor;
        ctx.fillRect(p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
        if (p.accent) {
          ctx.strokeStyle = accentColor;
          ctx.lineWidth = 1;
          ctx.strokeRect(p.x - 7, p.y - 7, 14, 14);
        }
        ctx.restore();
      }
    };

    resize();
    window.addEventListener('resize', resize);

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
      observer.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="sk-login-orbital-canvas" aria-hidden="true" />;
}
