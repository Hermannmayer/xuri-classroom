// 系统设置统一搜索索引：汇总内置设置项与扩展申报的关键词，支持跳转到对应 tab 并高亮锚点。
import type { ExtensionSettingTab } from '../../../extensions/types';

export interface SettingSearchEntry {
  tabKey: string;
  groupTitle: string;
  pageTitle: string;
  itemLabel: string;
  anchorId: string;
  keywords: string[];
}

export const BUILTIN_SETTING_SEARCH_ENTRIES: SettingSearchEntry[] = [
  {
    tabKey: 'basic',
    groupTitle: '品牌与站点',
    pageTitle: '基础与页脚',
    itemLabel: '系统名称、简称、Logo、备案号与 Favicon',
    anchorId: 'basic-info',
    keywords: ['名称', '标题', 'logo', '图标', 'favicon', '备案', '版权', '副标题'],
  },
  {
    tabKey: 'basic',
    groupTitle: '品牌与站点',
    pageTitle: '基础与页脚',
    itemLabel: '底栏（页脚）开关、展示场景与自定义链接',
    anchorId: 'basic-footer',
    keywords: ['页脚', '底栏', 'footer', '标语', '公安备案', '链接'],
  },
  {
    tabKey: 'access',
    groupTitle: '账号与安全',
    pageTitle: '登录与注册',
    itemLabel: '登录验证码、开放注册与默认角色',
    anchorId: 'access-login',
    keywords: ['验证码', '注册', '开放注册', '默认角色', '登录', '选班级', 'captcha'],
  },
  {
    tabKey: 'access',
    groupTitle: '账号与安全',
    pageTitle: '登录与注册',
    itemLabel: '匿名答卷自动清理与保留天数',
    anchorId: 'access-anonymous',
    keywords: ['匿名', '清理', '保留天数', '隐私', '答卷'],
  },
  {
    tabKey: 'oauth',
    groupTitle: '账号与安全',
    pageTitle: '第三方登录',
    itemLabel: 'OAuth / 微信 / 企业微信 / 钉钉登录',
    anchorId: 'oauth-panel',
    keywords: ['oauth', 'sso', '第三方', '微信', '企微', '钉钉', '单点登录'],
  },
  {
    tabKey: 'protection',
    groupTitle: '账号与安全',
    pageTitle: '内容防护与导出',
    itemLabel: '全站水印与水印内容（姓名 / 手机号）',
    anchorId: 'protection-watermark',
    keywords: ['水印', 'watermark', '姓名', '手机号', '打码', '防护'],
  },
  {
    tabKey: 'protection',
    groupTitle: '账号与安全',
    pageTitle: '内容防护与导出',
    itemLabel: '防复制与右键/开发者工具拦截',
    anchorId: 'protection-copy',
    keywords: ['防复制', '右键', 'f12', '开发者工具', 'copy'],
  },
  {
    tabKey: 'protection',
    groupTitle: '账号与安全',
    pageTitle: '内容防护与导出',
    itemLabel: '导出密码保护',
    anchorId: 'export-password',
    keywords: ['导出密码', '题库导出', '答卷导出', 'password'],
  },
  {
    tabKey: 'protection',
    groupTitle: '账号与安全',
    pageTitle: '内容防护与导出',
    itemLabel: 'PDF 渲染并发数与考试期间暂停导出',
    anchorId: 'export-pdf',
    keywords: ['pdf', '导出并发', '暂停导出', '考试期间'],
  },
  {
    tabKey: 'storage',
    groupTitle: '存储与教学',
    pageTitle: '存储与上传限制',
    itemLabel: '整站单文件上限 / 公开答题附件上限',
    anchorId: 'storage-global-limit',
    keywords: ['上传大小', '文件大小', '200mb', '2048', '上限', '限制', '附件大小', 'maxfilesize'],
  },
  {
    tabKey: 'storage',
    groupTitle: '存储与教学',
    pageTitle: '存储与上传限制',
    itemLabel: '个人 / 老师 / 课程三档配额与扩展名白名单',
    anchorId: 'storage-scene-policy',
    keywords: ['配额', '档位', '扩展名', '白名单', '个人', '老师', '课程', '视频大小'],
  },
  {
    tabKey: 'storage',
    groupTitle: '存储与教学',
    pageTitle: '存储与上传限制',
    itemLabel: '图片自动压缩与最大宽度策略',
    anchorId: 'storage-image-policy',
    keywords: ['图片压缩', 'jpeg', '原图', '宽度', 'image'],
  },
  {
    tabKey: 'storage',
    groupTitle: '存储与教学',
    pageTitle: '存储与上传限制',
    itemLabel: '存储空间占用看板',
    anchorId: 'storage-usage',
    keywords: ['空间', '占用', '磁盘', '回收站', '容量'],
  },
  {
    tabKey: 'ai',
    groupTitle: '存储与教学',
    pageTitle: 'AI 模型与配额',
    itemLabel: 'AI 开关、供应商、API Key、模型、Token 配额与学员端伴学',
    anchorId: 'ai-config',
    keywords: ['ai', '大模型', 'api key', 'token', '配额', 'deepseek', 'qwen', 'openai', '提示词', '学员ai', '错题讲解', '伴学'],
  },
  {
    tabKey: 'system',
    groupTitle: '运维与授权',
    pageTitle: '系统与更新',
    itemLabel: '版本检查、更新源与数据库结构升级',
    anchorId: 'system-update',
    keywords: ['更新', '版本', '升级', '数据库', 'schema', 'github', '镜像'],
  },
  {
    tabKey: 'system',
    groupTitle: '运维与授权',
    pageTitle: '系统与更新',
    itemLabel: '导出诊断日志',
    anchorId: 'system-diagnostics',
    keywords: ['日志', '诊断', '报错', '排障', 'zip'],
  },
  {
    tabKey: 'backup',
    groupTitle: '运维与授权',
    pageTitle: '数据备份与恢复',
    itemLabel: '备份任务与数据恢复',
    anchorId: 'backup-panel',
    keywords: ['备份', '恢复', 'backup', 'restore', 'sql'],
  },
];

const GROUP_LABELS: Record<string, string> = {
  brand: '品牌与站点',
  security: '账号与安全',
  storage: '存储与教学',
  business: '存储与教学',
  ops: '运维与授权',
};

export function buildSettingSearchEntries(extTabs: ExtensionSettingTab[]): SettingSearchEntry[] {
  const hasWhiteLabel = extTabs.some((ext) => ext.key === 'white-label');
  const entries = hasWhiteLabel
    ? BUILTIN_SETTING_SEARCH_ENTRIES.filter((entry) => entry.tabKey !== 'basic')
    : [...BUILTIN_SETTING_SEARCH_ENTRIES];
  for (const ext of extTabs) {
    const groupTitle = GROUP_LABELS[ext.group] || '扩展设置';
    entries.push({
      tabKey: ext.key,
      groupTitle,
      pageTitle: ext.label,
      itemLabel: ext.description || ext.label,
      anchorId: '',
      keywords: [ext.key, ext.label, ...(ext.keywords ?? [])],
    });
    for (const sec of ext.sectionItems ?? []) {
      entries.push({
        tabKey: ext.key,
        groupTitle,
        pageTitle: ext.label,
        itemLabel: sec.label,
        anchorId: sec.id,
        keywords: [ext.label, sec.label, ...(sec.keywords ?? [])],
      });
    }
  }
  return entries;
}
