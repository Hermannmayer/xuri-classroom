import { defineConfig, type DefaultTheme } from 'vitepress'

const base = process.env.DOCS_BASE || '/'
const repo = 'https://github.com/Hermannmayer/xuri-classroom'
const gitee = 'https://gitee.com/hermannmayer/xuri-classroom'

const enDevSidebar: DefaultTheme.SidebarItem[] = [
  {
    text: 'Getting Started',
    items: [
      { text: 'Local Dev Setup', link: '/start/dev-setup' },
      { text: 'Checks & Testing', link: '/start/testing' },
      { text: 'Docs Workflow', link: '/start/docs-workflow' },
      { text: 'Docs Health Status', link: '/status' },
    ],
  },
  {
    text: 'Architecture',
    items: [
      { text: 'Overview', link: '/architecture/overview' },
      { text: 'Frontend', link: '/architecture/frontend' },
      { text: 'Backend', link: '/architecture/backend' },
      { text: 'Frontend-Backend Boundaries', link: '/architecture/front-back-boundaries' },
      { text: 'Data Model', link: '/architecture/data-model' },
      { text: 'Open-Source Scope', link: '/architecture/scope' },
    ],
  },
  {
    text: 'Modules · Core Teaching',
    collapsed: false,
    items: [
      { text: 'Exams & Surveys', link: '/modules/project' },
      { text: 'Editor & Question Types', link: '/modules/survey' },
      { text: 'Answers, Grading & Reports', link: '/modules/answer' },
      { text: 'Question Bank', link: '/modules/repo' },
      { text: 'Practice & Wrong-Answer Book', link: '/modules/exercise' },
      { text: 'Smart Paper Composition', link: '/modules/compose' },
      { text: 'Bank & Paper Import', link: '/modules/import' },
      { text: 'Classes & Analytics', link: '/modules/teaching' },
    ],
  },
  {
    text: 'Modules · AI & System',
    collapsed: true,
    items: [
      { text: 'AI Assistant', link: '/modules/ai' },
      { text: 'MCP Server', link: '/modules/mcp' },
      { text: 'Permissions & Roles', link: '/modules/permissions' },
      { text: 'Auth & Accounts', link: '/modules/auth' },
      { text: 'Audit Logs', link: '/modules/audit' },
      { text: 'Notices', link: '/modules/notice' },
      { text: 'Files & Attachments', link: '/modules/files' },
      { text: 'Dashboard', link: '/modules/dashboard' },
    ],
  },
  {
    text: 'Key Flows',
    collapsed: true,
    items: [
      { text: 'Login & Session', link: '/flows/login-auth' },
      { text: 'Exam Publish & Grading', link: '/flows/exam-publish-answer' },
      { text: 'Compose from Bank', link: '/flows/repo-compose' },
      { text: 'Auto Paper Strategy', link: '/flows/compose-paper' },
      { text: 'Paper & Bank Import', link: '/flows/paper-import' },
      { text: 'Class & Grant Flow', link: '/flows/class-grant' },
      { text: 'Permission Changes', link: '/flows/permission-change' },
    ],
  },
  {
    text: 'Code Reference (Generated)',
    collapsed: true,
    items: [
      { text: 'Frontend Routes', link: '/reference/routes' },
      { text: 'Backend APIs', link: '/reference/api' },
      { text: 'Permissions Catalog', link: '/reference/permissions' },
      { text: 'Database Schema', link: '/reference/db-schema' },
      { text: 'Environment Variables', link: '/reference/env' },
    ],
  },
  {
    text: 'Architecture Decisions (ADR)',
    collapsed: true,
    items: [
      { text: 'ADR-0001 RBAC Model', link: '/decisions/ADR-0001-rbac' },
      { text: 'ADR-0002 Admin Catalog', link: '/decisions/ADR-0002-admin-catalog' },
      { text: 'ADR-0003 Teacher Boundaries', link: '/decisions/ADR-0003-teacher-exam-vs-repo' },
      { text: 'ADR-0004 Virtual Threads', link: '/decisions/ADR-0004-virtual-threads' },
      { text: 'ADR-0005 Extension SPI', link: '/decisions/ADR-0005-extension-spi-and-boundaries' },
    ],
  },
]

const zhDevSidebar: DefaultTheme.SidebarItem[] = [
  {
    text: '开发起步',
    items: [
      { text: '本地开发环境', link: '/start/dev-setup' },
      { text: '检查与测试', link: '/start/testing' },
      { text: '文档维护流程', link: '/start/docs-workflow' },
      { text: '文档健康状态', link: '/status' },
    ],
  },
  {
    text: '系统架构',
    items: [
      { text: '架构总览', link: '/architecture/overview' },
      { text: '前端结构', link: '/architecture/frontend' },
      { text: '后端结构', link: '/architecture/backend' },
      { text: '前后端边界', link: '/architecture/front-back-boundaries' },
      { text: '数据模型', link: '/architecture/data-model' },
      { text: '开源边界与功能范围', link: '/architecture/scope' },
    ],
  },
  {
    text: '源码模块 · 核心教务',
    collapsed: false,
    items: [
      { text: '考试与问卷', link: '/modules/project' },
      { text: '编辑器与题型', link: '/modules/survey' },
      { text: '答卷、评分与报表', link: '/modules/answer' },
      { text: '题库与题目', link: '/modules/repo' },
      { text: '练习与错题本', link: '/modules/exercise' },
      { text: '智能组卷', link: '/modules/compose' },
      { text: '题库与试卷导入', link: '/modules/import' },
      { text: '班级与学情', link: '/modules/teaching' },
    ],
  },
  {
    text: '源码模块 · AI 与系统',
    collapsed: true,
    items: [
      { text: 'AI 助手服务', link: '/modules/ai' },
      { text: 'MCP 协议服务端', link: '/modules/mcp' },
      { text: '权限与角色', link: '/modules/permissions' },
      { text: '登录与账号', link: '/modules/auth' },
      { text: '操作审计日志', link: '/modules/audit' },
      { text: '公告通知', link: '/modules/notice' },
      { text: '文件与附件', link: '/modules/files' },
      { text: '首页与统计看板', link: '/modules/dashboard' },
    ],
  },
  {
    text: '关键业务流',
    collapsed: true,
    items: [
      { text: '登录与会话', link: '/flows/login-auth' },
      { text: '建卷 → 发布 → 答题 → 报表', link: '/flows/exam-publish-answer' },
      { text: '从题库组卷', link: '/flows/repo-compose' },
      { text: '自动组卷策略', link: '/flows/compose-paper' },
      { text: '试卷与题库导入', link: '/flows/paper-import' },
      { text: '建班 → 加学员 → 分配老师', link: '/flows/class-grant' },
      { text: '新增/修改权限点', link: '/flows/permission-change' },
    ],
  },
  {
    text: '代码同步参考（自动生成）',
    collapsed: true,
    items: [
      { text: '前端路由表', link: '/reference/routes' },
      { text: '后端接口表', link: '/reference/api' },
      { text: '权限点目录', link: '/reference/permissions' },
      { text: '数据库表结构', link: '/reference/db-schema' },
      { text: '环境变量', link: '/reference/env' },
    ],
  },
  {
    text: '架构决策记录（ADR）',
    collapsed: true,
    items: [
      { text: 'ADR-0001 RBAC 权限模型', link: '/decisions/ADR-0001-rbac' },
      { text: 'ADR-0002 管理员权限全集', link: '/decisions/ADR-0002-admin-catalog' },
      { text: 'ADR-0003 老师考试与题库边界', link: '/decisions/ADR-0003-teacher-exam-vs-repo' },
      { text: 'ADR-0004 虚拟线程并发模型', link: '/decisions/ADR-0004-virtual-threads' },
      { text: 'ADR-0005 扩展 SPI 与开源边界', link: '/decisions/ADR-0005-extension-spi-and-boundaries' },
    ],
  },
]

const enSidebar: DefaultTheme.Sidebar = {
  '/deploy/': [
    {
      text: 'Installation',
      items: [
        { text: 'Deployment Comparison', link: '/deploy/' },
        { text: '1Panel / aaPanel', link: '/deploy/panel' },
        { text: 'Docker Compose', link: '/deploy/docker' },
        { text: 'Windows Portable', link: '/deploy/windows' },
        { text: 'Linux Server', link: '/deploy/linux' },
      ],
    },
    {
      text: 'Operations & Upgrade',
      items: [
        { text: 'Upgrade & Backup', link: '/deploy/upgrade' },
        { text: 'Versioning Rules', link: '/deploy/versioning' },
        { text: 'Environment Variables', link: '/reference/env' },
        { text: 'Deployment FAQ', link: '/deploy/faq' },
      ],
    },
  ],
  '/guide/': [
    {
      text: 'Quick Start',
      items: [
        { text: 'Guide Overview', link: '/guide/' },
        { text: '10-Minute Quickstart', link: '/guide/quickstart' },
        { text: 'AI Assistant & MCP', link: '/guide/ai-and-mcp' },
      ],
    },
    {
      text: 'By Role',
      items: [
        { text: 'General Guide', link: '/guide/common' },
        { text: 'Instructor Guide', link: '/guide/teacher' },
        { text: 'Student Guide', link: '/guide/student' },
        { text: 'Admin Guide', link: '/guide/admin' },
      ],
    },
  ],
  '/start/': enDevSidebar,
  '/architecture/': enDevSidebar,
  '/modules/': enDevSidebar,
  '/flows/': enDevSidebar,
  '/reference/': enDevSidebar,
  '/decisions/': enDevSidebar,
  '/status': enDevSidebar,
}

const zhSidebar: DefaultTheme.Sidebar = {
  '/deploy/': [
    {
      text: '安装方式',
      items: [
        { text: '部署方式对比', link: '/deploy/' },
        { text: '1Panel / 宝塔面板', link: '/deploy/panel' },
        { text: 'Docker Compose', link: '/deploy/docker' },
        { text: 'Windows 便携包', link: '/deploy/windows' },
        { text: 'Linux 服务器', link: '/deploy/linux' },
      ],
    },
    {
      text: '运维与升级',
      items: [
        { text: '升级与备份', link: '/deploy/upgrade' },
        { text: '版本规则', link: '/deploy/versioning' },
        { text: '环境变量参考', link: '/reference/env' },
        { text: '部署常见问题', link: '/deploy/faq' },
      ],
    },
  ],
  '/guide/': [
    {
      text: '快速上手',
      items: [
        { text: '手册总览', link: '/guide/' },
        { text: '10 分钟跑通第一场考试', link: '/guide/quickstart' },
        { text: 'AI 助手与 MCP 接入', link: '/guide/ai-and-mcp' },
      ],
    },
    {
      text: '按角色查阅（同步系统内帮助中心）',
      items: [
        { text: '通用操作说明', link: '/guide/common' },
        { text: '老师使用手册', link: '/guide/teacher' },
        { text: '学员使用手册', link: '/guide/student' },
        { text: '管理员使用手册', link: '/guide/admin' },
      ],
    },
  ],
  '/start/': zhDevSidebar,
  '/architecture/': zhDevSidebar,
  '/modules/': zhDevSidebar,
  '/flows/': zhDevSidebar,
  '/reference/': zhDevSidebar,
  '/decisions/': zhDevSidebar,
  '/status': zhDevSidebar,
}

export default defineConfig({
  lang: 'en-US',
  title: 'Xuri Classroom',
  titleTemplate: ':title · Xuri Classroom Docs',
  description: 'Open-source self-hosted online exam, question bank & learning analytics platform',
  base,
  cleanUrls: true,
  lastUpdated: true,
  srcExclude: [
    'README.md',
    'ops/**',
    'archive/**',
    'ai/**',
    'plans/**',
    'releases/**',
    'permissions.md',
    'permissions-ia.md',
    'scope.md',
    'development.md',
    'ui-style.md',
    'architecture/refactor-catalog.md',
    'architecture/survey-plan.md',
    'architecture/unwired-inventory.md',
    'guide/file-cabinet-v3-migration.md',
  ],
  head: [
    ['link', { rel: 'icon', href: `${base}favicon.ico`, sizes: 'any' }],
    ['meta', { name: 'theme-color', content: '#1e3a5f' }],
  ],
  markdown: {
    lineNumbers: true,
  },
  locales: {
    root: {
      label: 'English',
      lang: 'en-US',
      title: 'Xuri Classroom',
      titleTemplate: ':title · Xuri Classroom Docs',
      description: 'Open-source self-hosted online exam, question bank & learning analytics platform',
      themeConfig: {
        siteTitle: 'Xuri Classroom',
        nav: [
          { text: 'Deploy', link: '/deploy/', activeMatch: '^/deploy/' },
          { text: 'User Guide', link: '/guide/', activeMatch: '^/guide/(?!ai-and-mcp)' },
          { text: 'AI & MCP', link: '/guide/ai-and-mcp', activeMatch: '^/guide/ai-and-mcp' },
          {
            text: 'Developers',
            activeMatch: '^/(start|architecture|modules|flows|reference|decisions|status)',
            items: [
              { text: 'Local Dev & Testing', link: '/start/dev-setup' },
              { text: 'System Architecture', link: '/architecture/overview' },
              { text: 'Module Index', link: '/modules/project' },
              { text: 'Code Reference', link: '/reference/permissions' },
              { text: 'Architecture Decisions (ADR)', link: '/decisions/ADR-0001-rbac' },
              { text: 'Docs Health Status', link: '/status' },
            ],
          },
          { text: 'Live Demo', link: 'https://exem.1618030.xyz' },
        ],
        sidebar: enSidebar,
        outline: { level: [2, 3], label: 'On this page' },
        docFooter: { prev: 'Previous', next: 'Next' },
        editLink: {
          pattern: repo + '/edit/main/docs/:path',
          text: 'Edit this page on GitHub',
        },
        lastUpdated: { text: 'Last updated' },
        footer: {
          message: `AGPL-3.0 License · <a href="${repo}" target="_blank" rel="noreferrer">GitHub</a> · <a href="${gitee}" target="_blank" rel="noreferrer">Gitee</a>`,
          copyright: 'Xuri Classroom',
        },
      },
    },
    zh: {
      label: '简体中文',
      lang: 'zh-CN',
      link: '/zh/',
      title: '旭日云课堂',
      titleTemplate: ':title · 旭日云课堂文档',
      description: '开源私有化在线考试、题库刷题与学情分析平台文档站',
      themeConfig: {
        siteTitle: '旭日云课堂',
        nav: [
          { text: '部署', link: '/deploy/', activeMatch: '^/deploy/' },
          { text: '使用手册', link: '/guide/', activeMatch: '^/guide/(?!ai-and-mcp)' },
          { text: 'AI 与 MCP', link: '/guide/ai-and-mcp', activeMatch: '^/guide/ai-and-mcp' },
          {
            text: '开发者',
            activeMatch: '^/(start|architecture|modules|flows|reference|decisions|status)',
            items: [
              { text: '本地开发与测试', link: '/start/dev-setup' },
              { text: '系统架构', link: '/architecture/overview' },
              { text: '源码模块索引', link: '/modules/project' },
              { text: '代码同步参考表', link: '/reference/permissions' },
              { text: '架构决策（ADR）', link: '/decisions/ADR-0001-rbac' },
              { text: '文档健康状态', link: '/status' },
            ],
          },
          { text: '在线演示', link: 'https://exem.1618030.xyz' },
        ],
        sidebar: zhSidebar,
        outline: { level: [2, 3], label: '本页目录' },
        docFooter: { prev: '上一篇', next: '下一篇' },
        editLink: {
          pattern: repo + '/edit/main/docs/:path',
          text: '在 GitHub 修订此页',
        },
        lastUpdated: { text: '更新于' },
        footer: {
          message: `AGPL-3.0 开源协议 · <a href="${repo}" target="_blank" rel="noreferrer">GitHub</a> · <a href="${gitee}" target="_blank" rel="noreferrer">Gitee</a>`,
          copyright: '旭日云课堂（Xuri Classroom）',
        },
      },
    },
  },
  themeConfig: {
    logo: '/logo.png',
    langMenuLabel: 'Language / 语言',
    socialLinks: [
      { icon: 'github', link: repo },
    ],
    search: {
      provider: 'local',
      options: {
        locales: {
          zh: {
            translations: {
              button: { buttonText: '搜索文档', buttonAriaLabel: '搜索文档' },
              modal: {
                noResultsText: '没有找到匹配内容',
                resetButtonTitle: '清空查询',
                footer: { selectText: '选择', navigateText: '切换', closeText: '关闭' },
              },
            },
          },
        },
      },
    },
  },
})
