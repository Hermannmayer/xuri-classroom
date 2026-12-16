import { Button, Dropdown } from 'antd';
import { DownOutlined, GlobalOutlined } from '@ant-design/icons';
import { useI18n } from '../i18n/I18nProvider';
import type { SupportedLocale } from '../i18n';

export interface LanguageSwitcherProps {
  onChange?: (next: SupportedLocale) => void;
  compact?: boolean;
}

/** 语言切换菜单：始终展示当前语言与下拉选项，避免单按钮显示目标语言造成语义歧义 */
export default function LanguageSwitcher({ onChange, compact = false }: LanguageSwitcherProps) {
  const { locale, setLocale, supportedLocales, t } = useI18n();
  const title = t('layout.switchLanguage', '切换语言');
  const currentMeta = supportedLocales.find((item) => item.code === locale);
  const currentLabel = currentMeta?.shortLabel ?? locale;

  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      menu={{
        selectedKeys: [locale],
        items: supportedLocales.map((item) => ({
          key: item.code,
          label: item.label,
        })),
        onClick: ({ key }) => {
          if (key === locale) return;
          const next = setLocale(key);
          onChange?.(next);
        },
      }}
    >
      <Button
        type="text"
        size="small"
        aria-label={`${title}: ${currentMeta?.label ?? currentLabel}`}
        title={title}
        icon={<GlobalOutlined />}
      >
        {!compact && (
          <span style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            {currentLabel}
            <DownOutlined style={{ fontSize: 10, opacity: 0.65 }} />
          </span>
        )}
      </Button>
    </Dropdown>
  );
}
