/** 国内第三方登录平台接入指引与开放平台直达链接（微信、企业微信、钉钉、QQ、飞书） */
export type OAuthChannelKey = 'wechatWeb' | 'wechatOfficial' | 'wecom' | 'dingtalk' | 'qq' | 'feishu';

export interface OAuthChannelGuide {
  key: OAuthChannelKey;
  label: string;
  callbackChannel: string;
  consoleUrl: string;
  consoleLabel: string;
  docUrl: string;
  requirement: string;
  domainOnly?: boolean;
  steps: string[];
  idLabel?: string;
  secretLabel?: string;
}

export const OAUTH_CHANNEL_GUIDES: OAuthChannelGuide[] = [
  {
    key: 'wechatWeb',
    label: '微信网站应用（PC 扫码）',
    callbackChannel: 'wechat-web',
    consoleUrl: 'https://open.weixin.qq.com/',
    consoleLabel: '微信开放平台',
    docUrl: 'https://developers.weixin.qq.com/doc/oplatform/Website_App/WeChat_Login/Wechat_Login.html',
    requirement: '需企业主体 + 微信开放平台开发者资质认证 + 公网域名',
    domainOnly: true,
    steps: [
      '前往微信开放平台创建「网站应用」并完成审核。',
      '在应用详情的「授权回调域」填入本系统域名（不含协议与路径）。',
      '复制 AppID 与 AppSecret 填入下方并开启开关后保存。',
    ],
    idLabel: 'AppID',
    secretLabel: 'AppSecret',
  },
  {
    key: 'wechatOfficial',
    label: '微信公众号（微信内打开）',
    callbackChannel: 'wechat-official',
    consoleUrl: 'https://mp.weixin.qq.com/',
    consoleLabel: '微信公众平台',
    docUrl: 'https://developers.weixin.qq.com/doc/offiaccount/OA_Web_Apps/Wechat_webpage_authorization.html',
    requirement: '需已认证服务号（联调阶段可先用微信公众平台测试号）',
    domainOnly: true,
    steps: [
      '进入「设置与开发 → 公众号设置 → 功能设置」。',
      '在「网页授权域名」填入本系统域名并按平台提示完成域名校验。',
      '在「基本配置」复制 AppID 与 AppSecret 填入下方并开启保存。',
    ],
    idLabel: 'AppID',
    secretLabel: 'AppSecret',
  },
  {
    key: 'wecom',
    label: '企业微信（扫码 / 工作台免登）',
    callbackChannel: 'wecom',
    consoleUrl: 'https://work.weixin.qq.com/wework_admin/frame',
    consoleLabel: '企业微信管理后台',
    docUrl: 'https://developer.work.weixin.qq.com/document/path/98151',
    requirement: '免费创建企业与自建应用，支持局域网或公网域名',
    domainOnly: true,
    steps: [
      '在「我的企业」底部复制 CorpID；在「应用管理 → 自建应用」创建应用并获取 AgentID 与 Secret。',
      '在该应用的「企业微信授权登录 → Web 网页」添加授权回调域（本系统域名）。',
      '将 CorpID、AgentID、Secret 填入下方并开启保存。',
    ],
  },
  {
    key: 'dingtalk',
    label: '钉钉登录',
    callbackChannel: 'dingtalk',
    consoleUrl: 'https://open-dev.dingtalk.com/',
    consoleLabel: '钉钉开放平台',
    docUrl: 'https://open.dingtalk.com/document/orgapp/obtain-identity-credentials',
    requirement: '企业内部应用免费创建，需开通「登录与分享」权限',
    steps: [
      '在「应用开发 → 企业内部应用」新建网页应用。',
      '在「分享与登录 → 回调域名」粘贴下方完整回调地址。',
      '在「凭证与基础信息」复制 Client ID (AppKey) 与 Client Secret 填入下方并开启保存。',
    ],
    idLabel: 'Client ID (AppKey)',
    secretLabel: 'Client Secret',
  },
  {
    key: 'qq',
    label: 'QQ 互联',
    callbackChannel: 'qq',
    consoleUrl: 'https://connect.qq.com/',
    consoleLabel: 'QQ 互联',
    docUrl: 'https://wiki.connect.qq.com/%E4%BD%BF%E7%94%A8authorization_code%E8%8E%B7%E5%8F%96access_token',
    requirement: '个人或企业均可申请，需已 ICP 备案的公网域名',
    steps: [
      '在「应用管理 → 创建网站应用」提交已备案域名信息。',
      '在「网站回调域」粘贴下方完整回调地址并等待审核通过。',
      '复制 AppID 与 AppKey 填入下方并开启保存。',
    ],
    idLabel: 'AppID',
    secretLabel: 'AppKey',
  },
  {
    key: 'feishu',
    label: '飞书登录',
    callbackChannel: 'feishu',
    consoleUrl: 'https://open.feishu.cn/app',
    consoleLabel: '飞书开放平台',
    docUrl: 'https://open.feishu.cn/document/common-capabilities/sso/web-application-sso/web-app-overview',
    requirement: '免费创建企业自建应用，审批较快',
    steps: [
      '创建企业自建应用，并在「安全设置 → 重定向 URL」粘贴下方完整回调地址。',
      '在「凭证与基础信息」复制 App ID 与 App Secret 填入下方并开启保存。',
      '确认已在飞书开放平台发布该应用版本，使登录权限生效。',
    ],
    idLabel: 'App ID',
    secretLabel: 'App Secret',
  },
];
