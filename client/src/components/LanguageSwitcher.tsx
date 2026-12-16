import { Button } from 'antd';
import { GlobalOutlined } from '@ant-design/icons';
import { useI18n } from '../i18n/I18nProvider';
import type { SupportedLocale } from '../i18n';

export interface LanguageSwitcherProps {
  onChange?: (next: SupportedLocale) => void;
  compact?: boolean;
}

export default function LanguageSwitcher({ onChange, compact = false }: LanguageSwitcherProps) {
  const { locale, toggleLocale, t } = useI18n();
  const label = locale === 'zh-CN' ? 'EN' : '中文';
  const title = t('layout.switchLanguage', '切换语言');

  const handleClick = () => {
    const next = toggleLocale();
    onChange?.(next);
  };

  return (
    <Button
      type="text"
      size="small"
      aria-label={title}
      title={title}
      icon={<GlobalOutlined />}
      onClick={handleClick}
    >
      {!compact && <span style={{ fontSize: 12 }}>{label}</span>}
    </Button>
  );
}
