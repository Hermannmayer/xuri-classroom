import { Button, Dropdown } from 'antd';
import { GlobalOutlined } from '@ant-design/icons';
import { useI18n } from '../i18n/I18nProvider';
import type { SupportedLocale } from '../i18n';

export interface LanguageSwitcherProps {
  onChange?: (next: SupportedLocale) => void;
  compact?: boolean;
}

export default function LanguageSwitcher({ onChange, compact = false }: LanguageSwitcherProps) {
  const { locale, setLocale, toggleLocale, supportedLocales, t } = useI18n();
  const title = t('layout.switchLanguage', '切换语言');

  // 2 languages: one-tap toggle showing the target language short label
  if (supportedLocales.length <= 2) {
    const other = supportedLocales.find((item) => item.code !== locale);
    const label = other?.shortLabel ?? (locale === 'zh-CN' ? 'EN' : '中文');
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

  // 3+ languages: automatically upgrade to Dropdown selector
  const currentMeta = supportedLocales.find((item) => item.code === locale);
  return (
    <Dropdown
      menu={{
        selectedKeys: [locale],
        items: supportedLocales.map((item) => ({
          key: item.code,
          label: item.label,
        })),
        onClick: ({ key }) => {
          const next = setLocale(key);
          onChange?.(next);
        },
      }}
    >
      <Button type="text" size="small" aria-label={title} title={title} icon={<GlobalOutlined />}>
        {!compact && <span style={{ fontSize: 12 }}>{currentMeta?.shortLabel ?? locale}</span>}
      </Button>
    </Dropdown>
  );
}
