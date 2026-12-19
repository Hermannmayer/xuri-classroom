// 开源项目归属与仓库元信息收口：仅用于部署向导与管理员运维界面（受权限与非白标开关双重门禁）。

export const OSS_ATTRIBUTION_ENABLED =
  typeof __XURI_OSS_ATTRIBUTION__ === 'undefined' ? true : __XURI_OSS_ATTRIBUTION__;

/** 统一前端开源归属显示门禁：编译期开关 + 首屏 flagsLoaded + 非商业版 */
export function shouldShowOssAttribution(flagsLoaded: boolean, isPro?: boolean): boolean {
  return OSS_ATTRIBUTION_ENABLED && flagsLoaded && !isPro;
}

export const OSS_META = {
  projectName: '旭日云课堂（Xuri Classroom）',
  author: 'Hermannmayer',
  license: 'AGPL-3.0',
  githubUrl: 'https://github.com/Hermannmayer/xuri-classroom',
  giteeUrl: 'https://gitee.com/MayerHerman/xuri-classroom',
  docsUrl: 'https://hermannmayer.github.io/xuri-classroom/',
  issuesUrl: 'https://github.com/Hermannmayer/xuri-classroom/issues',
  releasesUrl: 'https://github.com/Hermannmayer/xuri-classroom/releases',
  qqGroup: '1132931823',
} as const;

export interface OssLinkItem {
  key: 'github' | 'gitee' | 'docs' | 'releases' | 'issues';
  label: string;
  url: string;
}

export function getOssLinks(): OssLinkItem[] {
  const list: OssLinkItem[] = [
    { key: 'github', label: 'GitHub 仓库', url: OSS_META.githubUrl },
  ];
  if (OSS_META.giteeUrl.trim()) {
    list.push({ key: 'gitee', label: 'Gitee 镜像', url: OSS_META.giteeUrl.trim() });
  }
  list.push(
    { key: 'docs', label: '在线文档', url: OSS_META.docsUrl },
    { key: 'releases', label: '版本发布', url: OSS_META.releasesUrl },
    { key: 'issues', label: '问题反馈', url: OSS_META.issuesUrl },
  );
  return list;
}

let consoleSignaturePrinted = false;

/** 仅在超级管理员（具备 system:setting:update 权限）登录后打印一次控制台签名，避免暴露给普通师生。 */
export function printAdminConsoleSignature(version?: string) {
  if (consoleSignaturePrinted || typeof console === 'undefined') return;
  consoleSignaturePrinted = true;
  const ver = version ? `v${version}` : '';
  const repoLines = [
    `GitHub : ${OSS_META.githubUrl}`,
    ...(OSS_META.giteeUrl.trim() ? [`Gitee  : ${OSS_META.giteeUrl.trim()}`] : []),
    `Docs   : ${OSS_META.docsUrl}`,
    `Author : ${OSS_META.author} (${OSS_META.license})`,
  ].join('\n');
  console.log(
    `%c ${OSS_META.projectName} ${ver} %c 免费开源项目 · 欢迎 Star 支持 `,
    'background:#1f2937;color:#f8fafc;padding:3px 8px;border-radius:3px 0 0 3px;font-weight:600;',
    'background:#2563eb;color:#ffffff;padding:3px 8px;border-radius:0 3px 3px 0;',
  );
  console.log(repoLines);
}
