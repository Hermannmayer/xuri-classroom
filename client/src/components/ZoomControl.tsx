/** 界面缩放档位控件：支持桌面平铺与移动端紧凑下拉，统一小/中/大/特大四档 */
import { Button, Dropdown } from 'antd';
import { FontSizeOutlined } from '@ant-design/icons';
import { ZOOM_OPTIONS, snapZoom } from '../utils/uiZoom';

export { ZOOM_OPTIONS, ZOOM_PRESETS, ZOOM_MIN, ZOOM_MAX, snapZoom } from '../utils/uiZoom';

export interface ZoomControlProps {
  value: number;
  onChange: (value: number) => void;
  hideLabel?: boolean;
  compact?: boolean;
  label?: string;
}

/** 4 档界面缩放控件：小(90%) / 中(100%) / 大(115%) / 特大(130%) */
export default function ZoomControl({
  value,
  onChange,
  hideLabel,
  compact = false,
  label = '界面缩放',
}: ZoomControlProps) {
  const active = snapZoom(value);
  const current = ZOOM_OPTIONS.find((item) => item.value === active) ?? ZOOM_OPTIONS[1];

  if (compact) {
    return (
      <Dropdown
        trigger={['click']}
        menu={{
          selectedKeys: [String(active)],
          items: ZOOM_OPTIONS.map((item) => ({
            key: String(item.value),
            label: `${item.label}（${item.pct}）`,
          })),
          onClick: ({ key }) => onChange(Number(key)),
        }}
      >
        <Button
          type="text"
          size="small"
          aria-label={`${label}：${current.label}`}
          title={`${label}：${current.label}（${current.pct}）`}
          icon={<FontSizeOutlined />}
        >
          {current.label}
        </Button>
      </Dropdown>
    );
  }

  return (
    <div className="sk-zoom" role="group" aria-label={label}>
      {!hideLabel && <span className="sk-zoom-label">缩放</span>}
      <div className="sk-zoom-track">
        {ZOOM_OPTIONS.map((preset) => (
          <button
            key={preset.value}
            type="button"
            className={`sk-zoom-step${preset.value === active ? ' is-active' : ''}`}
            aria-pressed={preset.value === active}
            title={`${preset.label}（${preset.pct}）`}
            onClick={() => onChange(preset.value)}
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
}
