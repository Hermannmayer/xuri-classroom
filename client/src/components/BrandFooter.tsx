// 统一的轻量级开源品牌页脚组件。
import { useBrand } from '../extensions/FeatureFlagContext';

export interface BrandFooterProps {
  variant?: 'answer' | 'result' | 'app';
}

/** 根据系统品牌元信息渲染底部署名，不阻塞业务操作。 */
export default function BrandFooter({ variant = 'app' }: BrandFooterProps) {
  const brand = useBrand();
  if (!brand.showFooter) return null;
  const label = brand.footerText || brand.appName || '旭日云课堂';
  const text =
    variant === 'answer'
      ? `由 ${label} 提供技术支持`
      : variant === 'result'
        ? `Powered by ${label}`
        : `Powered by ${label} · 开源免费`;
  return (
    <footer
      style={{
        textAlign: variant === 'result' ? 'right' : 'center',
        fontSize: 11,
        lineHeight: 1.5,
        color: 'var(--xuri-text-muted)',
        padding: variant === 'result' ? '8px 0 0' : '12px 16px',
        userSelect: 'none',
      }}
    >
      {text}
    </footer>
  );
}
