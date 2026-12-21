import { appMessage as message } from '../../utils/antdFeedback';
import { copyText } from '../../utils/clipboard';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button, Card, Col, Input, Radio, Row, Space, Spin } from 'antd';
import { CopyOutlined, DownloadOutlined } from '@ant-design/icons';
import QRCode from 'qrcode';
import BackButton from '../../components/BackButton';
import { get } from '../../api';
import type { ProjectView, SystemInfo } from '../../api/types';
import { DEFAULT_BRAND_NAME } from '../../config/brand';

type PosterTheme = 'blueprint' | 'navy' | 'light' | 'warm';

const THEMES: Record<
  PosterTheme,
  { label: string; bgTop: string; bgBottom: string; cardBg: string; titleColor: string; subColor: string; accent: string; grid?: boolean }
> = {
  blueprint: {
    label: '工程蓝图',
    bgTop: '#152a44',
    bgBottom: '#0f1f36',
    cardBg: '#fffdf8',
    titleColor: '#ffffff',
    subColor: 'rgba(255,255,255,0.82)',
    accent: '#7dd3fc',
    grid: true,
  },
  navy: {
    label: '深蓝典雅',
    bgTop: '#1e3a5f',
    bgBottom: '#0f172a',
    cardBg: '#ffffff',
    titleColor: '#ffffff',
    subColor: 'rgba(255,255,255,0.82)',
    accent: '#38bdf8',
  },
  light: {
    label: '简约白卡',
    bgTop: '#f1f5f9',
    bgBottom: '#e2e8f0',
    cardBg: '#ffffff',
    titleColor: '#0f172a',
    subColor: '#475569',
    accent: '#2563eb',
  },
  warm: {
    label: '暖橙活力',
    bgTop: '#ea580c',
    bgBottom: '#9a3412',
    cardBg: '#ffffff',
    titleColor: '#ffffff',
    subColor: 'rgba(255,255,255,0.85)',
    accent: '#fb923c',
  },
};

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let current = '';
  for (const ch of text) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = ch;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

/** 问卷/考试分享海报生成页：基于项目链接与二维码生成可下载 PNG 海报 */
export default function SurveyPoster() {
  const { id } = useParams();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [project, setProject] = useState<ProjectView>();
  const [theme, setTheme] = useState<PosterTheme>('blueprint');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('微信扫一扫或长按识别二维码参与作答');
  const [footer, setFooter] = useState(DEFAULT_BRAND_NAME);
  const [qrUrl, setQrUrl] = useState('');

  const shareUrl = id ? `${window.location.origin}/s/${id}` : '';

  useEffect(() => {
    if (!id) return;
    let alive = true;
    Promise.all([
      get<ProjectView>('/api/project', { id }),
      get<SystemInfo>('/api/system').catch(() => undefined),
    ])
      .then(([p, sys]) => {
        if (!alive) return;
        setProject(p);
        setTitle(p?.name || '未命名问卷');
        if (sys?.name) setFooter(sys.name);
      })
      .catch((e: Error) => message.error(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    if (!shareUrl) return;
    QRCode.toDataURL(shareUrl, { width: 340, margin: 2, color: { dark: '#0f172a', light: '#ffffff' } })
      .then(setQrUrl)
      .catch(() => undefined);
  }, [shareUrl]);

  useEffect(() => {
    if (!canvasRef.current || !qrUrl) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = THEMES[theme];
    const w = canvas.width;
    const h = canvas.height;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, palette.bgTop);
    grad.addColorStop(1, palette.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    if (palette.grid) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      for (let x = 28; x < w; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 28; y < h; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }

    ctx.fillStyle = palette.accent;
    ctx.fillRect(60, 86, 48, 6);

    ctx.fillStyle = palette.subColor;
    ctx.font = '500 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(project?.mode === 'exam' ? '在线考试邀请' : '问卷调查邀请', 60, 128);

    ctx.fillStyle = palette.titleColor;
    ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
    const titleLines = wrapText(ctx, title || '未命名问卷', w - 120);
    titleLines.forEach((line, idx) => {
      ctx.fillText(line, 60, 198 + idx * 56);
    });

    const cardX = 60;
    const cardY = 390;
    const cardW = w - 120;
    const cardH = 520;
    ctx.fillStyle = palette.cardBg;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 20);
    ctx.fill();

    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, (w - 340) / 2, cardY + 56, 340, 340);
      ctx.fillStyle = '#334155';
      ctx.font = '500 22px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(subtitle || '微信扫一扫或长按识别二维码参与作答', w / 2, cardY + 454, cardW - 64);

      ctx.fillStyle = palette.subColor;
      ctx.font = '500 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(footer || DEFAULT_BRAND_NAME, w / 2, h - 72);
      ctx.textAlign = 'left';
    };
    img.src = qrUrl;
  }, [theme, title, subtitle, footer, qrUrl, project?.mode]);

  const downloadPoster = () => {
    if (!canvasRef.current) return;
    const a = document.createElement('a');
    a.href = canvasRef.current.toDataURL('image/png');
    a.download = `${(title || '分享海报').replace(/[\\/:*?"<>|]/g, '_')}.png`;
    a.click();
  };

  const copyShareUrl = async () => {
    if (await copyText(shareUrl)) {
      message.success('链接已复制');
    } else {
      message.error('复制失败，请手动复制');
    }
  };

  if (loading) {
    return (
      <div style={{ padding: 60, textAlign: 'center' }}>
        <Spin />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1080 }}>
      <BackButton label="返回概述" fallback={`/survey/${id}`} style={{ marginBottom: 4 }} />
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 10, letterSpacing: '0.2em', color: 'var(--bp-text-soft)' }}>POSTER / 分享海报</div>
        <div className="bp-title" style={{ fontSize: 16, marginTop: 4 }}>
          分享海报生成
        </div>
      </div>
      <Row gutter={[16, 16]}>
        <Col xs={24} md={10}>
          <Card
            className="bp-corners"
            title={<span className="bp-title">海报配置</span>}
            style={{ border: '1px solid var(--bp-line)', background: 'var(--bp-panel)' }}
          >
            <Space direction="vertical" size={14} style={{ width: '100%' }}>
              <div>
                <div style={{ fontSize: 12, marginBottom: 6 }}>主题风格</div>
                <Radio.Group value={theme} onChange={(e) => setTheme(e.target.value as PosterTheme)}>
                  {Object.entries(THEMES).map(([k, v]) => (
                    <Radio.Button key={k} value={k}>
                      {v.label}
                    </Radio.Button>
                  ))}
                </Radio.Group>
              </div>
              <div>
                <div style={{ fontSize: 12, marginBottom: 6 }}>海报标题</div>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} />
              </div>
              <div>
                <div style={{ fontSize: 12, marginBottom: 6 }}>引导提示</div>
                <Input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} maxLength={40} />
              </div>
              <div>
                <div style={{ fontSize: 12, marginBottom: 6 }}>底部署名</div>
                <Input value={footer} onChange={(e) => setFooter(e.target.value)} maxLength={30} />
              </div>
              <Space wrap>
                <Button type="primary" icon={<DownloadOutlined />} onClick={downloadPoster}>
                  下载 PNG 海报
                </Button>
                <Button icon={<CopyOutlined />} onClick={() => void copyShareUrl()}>
                  复制答题链接
                </Button>
              </Space>
            </Space>
          </Card>
        </Col>
        <Col xs={24} md={14}>
          <Card
            className="bp-corners"
            title={<span className="bp-title">实时预览</span>}
            style={{ border: '1px solid var(--bp-line)', background: 'var(--bp-panel)', textAlign: 'center' }}
          >
            <canvas
              ref={canvasRef}
              width={750}
              height={1080}
              style={{ width: '100%', maxWidth: 375, height: 'auto', borderRadius: 10, border: '1px solid var(--bp-line)' }}
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
}
