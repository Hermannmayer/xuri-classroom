import { ArrowLeftOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useIsMobile } from '../hooks/useIsMobile';
import { useSmartBack } from '../navigation/mobileNav';

/** 统一的「返回上一级」按钮（移动端默认交由顶部吸顶 AppBar 接管） */
export default function BackButton({
  to,
  label = '返回',
  style,
  fallback = '/',
  forceShow = false,
}: {
  to?: string;
  label?: string;
  style?: React.CSSProperties;
  fallback?: string;
  forceShow?: boolean;
}) {
  const isMobile = useIsMobile();
  const smartBack = useSmartBack(to || fallback);
  if (isMobile && !forceShow) return null;
  return (
    <Button type="text" size="small" icon={<ArrowLeftOutlined />} onClick={smartBack} style={{ paddingLeft: 0, ...style }}>
      {label}
    </Button>
  );
}
