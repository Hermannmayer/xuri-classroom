import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { Select, Spin, type SelectProps } from 'antd';

export interface StaffOption {
  id?: string;
  userId?: string;
  name?: string;
  username?: string;
  deptName?: string;
  phone?: string;
  disabled?: boolean;
}

export interface StaffSelectProps {
  users: StaffOption[];
  value?: string | string[];
  onChange?: (value: any) => void;
  multiple?: boolean;
  allowClear?: boolean;
  placeholder?: string;
  style?: CSSProperties;
  disabled?: boolean;
  loading?: boolean;
  size?: 'small' | 'middle' | 'large';
  maxTagCount?: number | 'responsive';
  disabledIds?: string[] | Set<string>;
  onSearch?: (keyword: string) => void;
  /** 设为 false 时配合 onSearch 做服务端检索 */
  filterOption?: boolean;
  notFoundContent?: ReactNode;
  ariaLabel?: string;
}

export default function StaffSelect({
  users,
  value,
  onChange,
  multiple = false,
  allowClear = true,
  placeholder = '选择老师',
  style,
  disabled = false,
  loading = false,
  size,
  maxTagCount = 'responsive',
  disabledIds,
  onSearch,
  filterOption = true,
  notFoundContent,
  ariaLabel,
}: StaffSelectProps) {
  const disabledSet = useMemo(() => {
    if (!disabledIds) return new Set<string>();
    return disabledIds instanceof Set ? disabledIds : new Set(disabledIds);
  }, [disabledIds]);

  const groupedOptions = useMemo<NonNullable<SelectProps['options']>>(() => {
    const groups = new Map<
      string,
      { value: string; label: string; searchText: string; sub: string; disabled: boolean }[]
    >();

    for (const u of users) {
      const id = u.userId || u.id || '';
      if (!id) continue;
      const groupName = (u.deptName || '').trim() || '未分组';
      const displayName = (u.name || '').trim() || (u.username || '').trim() || id;
      const subParts = [u.username && u.username !== displayName ? u.username : '', u.phone || ''].filter(Boolean);
      const sub = subParts.join(' · ');
      const isDisabled = Boolean(u.disabled) || disabledSet.has(id);

      const list = groups.get(groupName) ?? [];
      list.push({
        value: id,
        label: u.deptName ? `${displayName} · ${u.deptName}` : displayName,
        searchText: `${displayName} ${u.username || ''} ${u.phone || ''} ${groupName}`.toLowerCase(),
        sub,
        disabled: isDisabled,
      });
      groups.set(groupName, list);
    }

    const entries = Array.from(groups.entries()).sort(([a], [b]) => {
      if (a === '未分组') return 1;
      if (b === '未分组') return -1;
      return a.localeCompare(b, 'zh-Hans-CN');
    });

    // 只有一个分组且为未分组时平铺展示，避免多余分组头
    if (entries.length === 1 && entries[0][0] === '未分组') {
      return entries[0][1];
    }

    return entries.map(([groupLabel, items]) => ({
      label: `${groupLabel}（${items.length}）`,
      title: groupLabel,
      options: items,
    }));
  }, [users, disabledSet]);

  return (
    <Select
      mode={multiple ? 'multiple' : undefined}
      style={{ width: '100%', ...style }}
      size={size}
      disabled={disabled}
      loading={loading}
      allowClear={allowClear}
      showSearch
      maxTagCount={multiple ? maxTagCount : undefined}
      value={value}
      onChange={onChange}
      onSearch={onSearch}
      optionLabelProp="label"
      filterOption={
        filterOption
          ? (input, option) => {
              const kw = input.trim().toLowerCase();
              if (!kw) return true;
              const searchText = String((option as { searchText?: string } | undefined)?.searchText ?? '');
              return searchText.includes(kw);
            }
          : false
      }
      options={groupedOptions}
      optionRender={(option) => {
        const data = option.data as { label?: string; sub?: string; disabled?: boolean };
        const mainText = (data.label || '').split(' · ')[0];
        return (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{mainText}</span>
            <span style={{ fontSize: 11, color: 'var(--bp-text-soft)', flexShrink: 0 }}>
              {data.disabled ? '已添加' : data.sub}
            </span>
          </div>
        );
      }}
      placeholder={placeholder}
      notFoundContent={notFoundContent ?? (loading ? <Spin size="small" /> : '没有匹配的人员')}
      aria-label={ariaLabel}
    />
  );
}
