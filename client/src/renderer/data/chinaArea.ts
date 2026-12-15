import rawPca from './chinaArea.json';

export interface AreaOption {
  label: string;
  value: string;
  children?: AreaOption[];
}

type PcaMap = Record<string, Record<string, string[]>>;

let cachedOptions: AreaOption[] | null = null;
const provinceSet = new Set<string>(Object.keys(rawPca as PcaMap));

/** 懒构建中国省/市/区三级 Cascader 选项 */
export function getChinaAreaOptions(): AreaOption[] {
  if (cachedOptions) return cachedOptions;
  const pca = rawPca as PcaMap;
  cachedOptions = Object.entries(pca).map(([province, cities]) => ({
    label: province,
    value: province,
    children: Object.entries(cities).map(([city, districts]) => ({
      label: city,
      value: city,
      children: districts.map((district) => ({ label: district, value: district })),
    })),
  }));
  return cachedOptions;
}

/**
 * 将空格拼接的地址字符串拆回 [省, 市, 区] 与 详细地址：
 * 兼容旧格式 "浙江省 杭州市 西湖区" 以及新格式 "浙江省 杭州市 西湖区 文三路100号"。
 */
export function parseAddressValue(raw: string): { region: string[]; detail: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { region: [], detail: '' };
  const parts = trimmed.split(/\s+/);
  const pca = rawPca as PcaMap;
  const p = parts[0];
  if (p && provinceSet.has(p)) {
    const cities = pca[p] ?? {};
    const c = parts[1];
    if (c && cities[c]) {
      const districts = cities[c];
      const d = parts[2];
      if (d && districts.includes(d)) {
        return { region: [p, c, d], detail: parts.slice(3).join(' ') };
      }
      return { region: [p, c], detail: parts.slice(2).join(' ') };
    }
    // 兼容直辖市省略“市辖区”的旧数据，如 "北京市 海淀区 xxx"
    const directCities = Object.keys(cities);
    if (directCities.length === 1 && c && cities[directCities[0]]?.includes(c)) {
      return { region: [p, directCities[0], c], detail: parts.slice(2).join(' ') };
    }
    return { region: [p], detail: parts.slice(1).join(' ') };
  }
  return { region: [], detail: trimmed };
}

export function formatAddressValue(region: string[], detail: string): string {
  return [...region.map((s) => s.trim()).filter(Boolean), detail.trim()].filter(Boolean).join(' ');
}
