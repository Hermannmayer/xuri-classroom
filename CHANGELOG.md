## [Unreleased] - 架构解耦与 Open-Core 单向依赖治理

### 架构与扩展点
- **移除废弃前端扩展入口**：删除 `XURI_EXT_ENTRY` / `@xuri-ext-entry`，统一收口为 `VITE_EXTENSION_PROFILE`。
- **中性扩展点升级**：后端新增 `OperationGuard`、`EntityCountProvider`、`PublicEndpointProvider` 与 `:ai` 模块 `AiInvocationInterceptor`；前端新增 `ExtensionRoot`（支持外部 `wrappers`）与中性 `ActionGuard` / `RuntimeGuardProvider`。
- **Demo 业务剥离**：演示站后端拦截器、AI Mock、快捷登录与前端 `modules/demo/*` 全部移出开源核心，开源底座保持零 Demo 业务耦合。
- **前端分层清零**：上提 `NoticeBell`、`FolderTree`、`DataTable` 与 `features/` 公共业务模块，彻底消除 2 处层级倒置与 30 处跨页互引。
- **后端循环依赖清零**：引入 `BizAssetLifecycleEvent` 与 `FileBizLifecycleListener`，解除 `DeptServiceImpl`/`ProjectServiceImpl`/`RepoServiceImpl`/`FileServiceImpl` 之间的 `@Lazy` 循环依赖，并将 `TemplateServiceImpl` 的具体 Service 注入改为直接依赖 Mapper。
- **自动化架构护栏**：新增前端 `npm run check:arch` 脚本与后端 `ArchitectureGuardTest`。

# 更新日志

本项目的版本遵循[语义化版本 2.0.0](https://semver.org/lang/zh-CN/)。`feat` 递增 MINOR，`fix` / `perf` 递增 PATCH，`BREAKING CHANGE` 递增 MAJOR；其余提交不触发发版。版本号唯一真源是仓库根目录的 `VERSION` 文件，发版时由 `scripts/release/release.py` 自动改写并插入本文件。

<!-- version list -->

## v2.12.15 (2026-12-28)

### 修复

- **editor**: 修复试卷编辑器标题输入框在中文输入法（IME）组合输入期间被防抖回写强制中断、导致拼音直接上屏或吞字的问题（`QuestionPropsPanel.tsx`）

## v2.12.14 (2026-12-28)

### 新功能

- **pdf-overlay**: 新增答卷 PDF 套打模板功能（`PdfOverlayApi`、`PdfOverlayServiceImpl`、`AnswerPdfOverlayExporter`、`PdfOverlayConfigModal`），支持在导出弹窗配置套打模板并在作答页联动支持

### 修复

- **oauth**: 加固企业微信/飞书/钉钉/QQ/微信公众号 OAuth token 交换与凭证探测逻辑，支持 app token 缓存及过期重试 (`98e5be50`)

## v2.12.13 (2026-12-26)

### 重构

- **oss-server**: 将 `FileServiceImpl`、`RepoServiceImpl`、`ClassResourceService`、`ClassServiceImpl`、`AiRepoAuditServiceImpl`、`OAuthServiceImpl`、`AnswerServiceImpl` 等核心类按薄门面拆分为独立协作者，全部非豁免类压至 `< 1000` 行 (`b9c306f3`, `d4b73780`, `d4651232`)
- **client**: 将 `Classes`、`Editor`、`PublicAnswer`、`ProjectListView`、`FileManager`、`Repo List`、`Repo Questions` 7 个高频大页面按薄门面拆分为独立视图与 Hook，全部压至 `< 1000` 行 (`f2d7ced5`, `5d53c793`)

### 性能

- **answer**: 服务端自动暂存增加 8–12s 随机抖动，考试与场次倒计时归零自动交卷增加 0–2.5s 随机退避，削平同场考试瞬时惊群尖峰 (`278ce7d2`)

### 工程与构建

- **pwa,build**: 补充 PWA manifest 并锁定 Gradle 依赖 (`3557fa63`)

## v2.12.12 (2026-12-25)

### 新功能

- **ux**: unify practice book copy, fold mobile filters, dynamic exam header, fromCourse back link and notice scroll (`7a9a8ac`)
- **mobile**: add sticky AppBar back nav, deep-link guard, font-scale zoom, overflow-safe exam options and dynamic student tab bar (`a47c267`)
- **file,ui**: add folder-level ACL, fix left rail tree blank gap, and deduplicate settings UI [skip ci] (`35ec36b`)
- **import,file**: apply v2.12.12 import/editor patch, fix DataSource builder and wire canListMountFolder [skip ci] (`8c4be36`)

### 修复

- **mobile**: add tabbar safe bottom padding, account display prefs, repo book switch and practice home grid (`bbe6643`)
- **mobile**: unify duplicate back buttons into sticky AppBar via useMobileHeaderBack (`aa415be`)
- **ui,auth**: clarify student-only and admin-only page access, dedupe brand settings tab (`6dcede0`)
- **ci,docs**: unify verification gates, fix docs:check --docs-only and cross-page boundary (`f82003e`)

### 文档

- **start**: 更新 pre-commit 版本同步说明，与 Gradle 构建保持一致 (`3e1322e`)

### 测试

- **server,client**: clean test debt and add fast unit test suite across backend and frontend (`cdfd97a`)

### 其他

- **build,release**: 清理遗留 Maven 配置并统一 Gradle 构建与部署 (`9c69972`)
## v2.12.11 (2026-12-24)

### 新功能

- **file,exam**: isolate managed folders, enforce folder RBAC, Chinese natural sort, picker context memory, project cache deep-copy and async post-submit [skip ci] (`67e3fd4`)
- **ui,ai**: add upload queue task id replace, confirm modal hygiene gate, drawer sizing and AI slot context [skip ci] (`f644003`)
- **ui,ai**: fix left-rail truncation with resizable width, add PPTX text extraction and student AI settings  [skip ci] (`c3e8f5e`)
- **file,setting**: add global upload queue, unified upload limit, 3-zone folder tree and flat searchable settings (`3830cf9`)

### 修复

- **update**: harden update download mirrors, resume, digest sha256 and backup pruning (`58795f5`)
## v2.12.10 (2026-12-23)

### 数据库与升级链路加固

- **结构版本探测与历史库升级加固**：
  - `SchemaUpgradeService` 改为正向累积结构契约探测，修复老库（无 `t_schema_version`）或中间缺表/缺列时跳过历史迁移导致启动失败的问题；新增 `t_schema_version.source` 自动扩宽至 `TEXT` 与写入失败显式报错，首次空库校验后自动落盘基线版本；
  - 新增 `V2.12.10__ensure_baseline_tables.sql` 与多项历史迁移幂等补齐（`t_class_partner`、`t_dept_role`、`t_class_resource`、`t_audit_log`、`t_user_book`、`t_user.ui_theme`、`t_dept.dept_type`、`t_answer` 匿名与班级字段、`V2.5.3` 去重逻辑、`V2.7.0` `JSON_VALID` 防护）；
  - `init-mysql.sql` 去除 `DROP TABLE IF EXISTS`，统一改为 `CREATE TABLE IF NOT EXISTS`，避免误执行清库。
- **三端升级与迁移脚本修复**：
  - `GET /api/system/version` 在迁移完成后对未登录探活返回粗粒度 `schemaStatus` 枚举（敏感明细继续仅限管理员），修复 Docker / Linux / Windows 官方升级脚本健康校验 100% 超时回滚的问题，并兼容旧版本回滚探活；
  - 修复 `docker/migrate.sh` 与 `scripts/release/linux/migrate.sh` 按字典序执行 SQL 导致 `V2.11.2` 早于 `V2.7.0` 报错的问题（改用 `sort -V`）；
  - 修复 Windows `upgrade.cmd` 回滚时未移除失败新 jar、旧 jar 版本按字符串排序的问题，以及应用内 Windows 更新器复制重试与下载记录精确匹配。
- **文件管理与扩展能力**：
  - 包含 v2.12.9 之后的文件夹上传、有界并发上传队列与重试、外部存储 SPI、文件管理器扩展槽位与 `APP_VERSION` 覆盖支持。
## v2.12.9 (2026-12-21)

### 新功能与体验

- **答题卡按题型分组（粉笔风格）**：新增 `AnswerSheetView` 与 `answerSheet` 分组工具，接入公开答题、题库练习、错题/收藏练习页面；多题型默认按题型聚合显示并保留原卷题号与跳转索引，单题型自动退化为平铺，检测到同题型不连续混排时自动展示「按题型 / 按顺序」切换（偏好持久化）。
- **跨浏览器剪贴板复制降级**：新增 `utils/clipboard.ts`，在 HTTPS/localhost 优先使用 `navigator.clipboard.writeText`，在内网 HTTP 或旧版浏览器自动降级为 `textarea + document.execCommand('copy')`，并统一替换分享弹窗、编辑器、概览、海报、AI 抽屉、未交名单、OAuth 设置与班级答卷等 9 处复制入口。
- **扩展模块自定义启动 Banner 与中性归属钩子**：允许启用扩展模块时提供自定义 `banner.txt`，补充中性归属钩子与构建期剥离支持，并合入 `v2.12.8` 前端扩展槽位补丁。

### 兼容性与稳定性

- **信创旧内核与旧版 Safari 兼容**：
  - `vite.config.ts` 显式锁定 `target` 为 `['es2020', 'chrome78', 'edge88', 'firefox78', 'safari14']`、`cssTarget` 为 `['chrome78', 'firefox78', 'safari14']`；
  - `ThemeProvider.tsx` 自动检测 `:where()` / CSS 逻辑属性支持情况，在旧内核下自动启用 `@ant-design/cssinjs` 的 `StyleProvider`（`hashPriority="high"` + `legacyLogicalPropertiesTransformer`）；
  - `index.html` 增加双核浏览器 `webkit` 渲染提示与启动失败兜底错误界面；
  - `signature.css` 与 `blueprint-motion.css` 补充 `100vh` 回退高度；
  - `markdown.ts` 将斜体正则中的后行断言 `(?<!\*)` 替换为兼容旧版 Safari 的写法。

### 反向代理与安全默认配置

- **`application-pro.yml` 增强**：启用 `server.forward-headers-strategy: framework`，并补全 Gzip 压缩 `mime-types`，外层 Nginx 仅需整站透传并放宽上传体积与超时限制。
- **`WebSecurityConfig.java` 安全响应头**：新增 `X-Content-Type-Options: nosniff` 与 `Referrer-Policy: strict-origin-when-cross-origin` 默认响应头。

### 文档

- 采用 Blueprint 主题重构 VitePress 文档站并同步 `helpContent`，修复首页截图、补充默认英文语言包与联系方式，修复 Gitee 仓库链接。

> 本版本无新增数据库结构变更，从 v2.12.8 升级无需手动迁移。
## v2.12.8 (2026-12-18)

### 新功能

- **oss**: add admin-only open-source attribution and repo links [skip ci] (`ddabb6f`)

### 修复

- **security**: apply complete v2.12.7 security, AI and stability fixes [skip ci] (`3bcf921`)
- apply v2.12.7 security and stability fixes [skip ci] (`b4052dc`)

### 文档

- **changelog**: complete Chinese release notes for v2.12.4-v2.12.7 [skip ci] (`5cf88cc`)
## v2.12.7 (2026-12-18)

### 新功能与体验
- **登录页扩展槽位与极简模式**：新增 `login.hero` 扩展槽位与极简模式支持，允许商业版/外部扩展自定义登录页主视觉区域，并优化登录动效样式。

### 修复
- **答卷数据统计与导出份数**：修复答卷数据页左上角及导出弹窗“共 X 份”受分页 `pageSize` 截断的问题，改为展示服务端真实总份数；当总份数大于当前页条数时明确区分“本页含匿名 X 份”。

## v2.12.6 (2026-12-18)

### 界面与体验
- **登录页轨道动效优化**：重构登录页布局并去重，精细化 `LoginOrbitalCanvas` 轨道画布与 Blueprint 动效表现。

## v2.12.5 (2026-12-18)

### 界面与体验
- **高对比度状态标签与轨道登录页改版**：引入高对比度状态标签样式与主题 Token，全新升级轨道视觉风格登录页。

## v2.12.4 (2026-12-18)

### 新功能与架构
- **Blueprint 动效与 5 标签统一设置**：新增启动闪屏 `BlueprintBootSplash` 与 Blueprint 动效样式；系统设置页升级为统一 5 标签布局，支持外部扩展按特性开关门控菜单与设置标签。
- **班级详情与扩展插槽**：教学班级详情页与资源面板新增中性扩展插槽与权限/设置覆盖接口，支持移动端顶栏适配。

### 修复
- **系统设置、班级资源与题库权限修复**：修复 OAuth 设置回显、班级批量更新、排课关联题库访问控制，以及 `ClassTreeSelect` 和 `AiAssistantPanel` 标题栏换行溢出问题。
## v2.12.1 (2026-12-16)

### 修复与体验

- **练习与错题本体验**：练习、错题本、收藏练习页面重构为一页一题吸底操作条，移动端可直接触达上一题 / 下一题 / 标记 / 收藏 / 提交。
- **练习模式判题**：练习模式答错后停留在当前题查看解析，不自动跳到下一题；答对或无标准答案时保持自动跳题。
- **题库目录与文件夹**：修复试卷 / 题库移动与目录计数逻辑，递归统计仅计算非文件夹项目，并保留空文件夹便于继续归类。
- **文档**：README 补充社区交流与联系方式。

> 本版本无新增数据库结构变更，从 v2.12.0 升级无需手动迁移。

## v2.12.0 (2026-12-16)

### 新功能

- **多语言底座**：新增简体中文 / English 双语切换与语言切换组件，前端词典、日期库与 Ant Design 组件语言联动，语言偏好持久化并支持外部扩展注册额外语言包。
- **账号语言偏好**：新增 `POST /api/user/ui-locale` 与用户 `ui_locale` 字段，登录后跟随账号语言偏好；服务端支持 `Accept-Language` 并补充英文消息资源。
- **移动端体验升级**：新增通用移动端卡片列表，优化首页看板、数据表格、答题页、登录页、任务中心、回收站与未交名单等页面的窄屏布局与触控体验。

### 改进与校验

- 权限目录增加多语言键名，前后端错误提示按当前语言输出。
- 新增 `npm run check:i18n` 校验中英文词典对称性，扩展入口支持语言包注册与语言切换回调。

### 数据库升级

- 本版本包含数据库增量迁移：`V2.11.4__user_ui_locale.sql` 为 `t_user` 增加 `ui_locale` 字段（可重复执行，应用启动时自动执行）。升级前请先备份数据库与附件。

## v2.11.3 (2026-12-16)

### 新功能

- **统一选择器**：新增班级树、组织树、老师与用户选择组件，班级管理、试卷/题库授权、用户与用户组、报告筛选等页面统一使用可搜索树形选择。
- **练习模式即时反馈**：公开答题与题库练习共用判题反馈组件，练习模式选完选项即显示对错与解析，并可切换为交卷后统一查看的测验模式。
- **复制试卷 / 问卷**：新增项目复制接口与复制弹窗，可复制为草稿并选择是否携带设置与协作者。

### 开源核心与扩展点

- **中性扩展接口**：新增 `PermissionExtensionProvider`、`FileAccessExtension`、`ClassRepoAccessExtension` 与 `ClassDeletedEvent`，支持扩展模块注册额外权限、扩展文件与班级题库访问控制、清理班级关联资源。
- **前端扩展路由与菜单**：扩展菜单与路由支持 `perm`、`requireTeacher`、`section` 声明，并接入布局菜单。

### 修复与体验

- **登录错误细分**：待审核账号与停用账号登录分别返回明确错误码与中文提示，并记录对应审计日志。
- **班级资源授权**：修复通过班级、上级容器班或试卷文件夹授权给学员/班级后，学生仍无法进入对应考试或题库的问题；匿名答卷抽屉展示可认领数量。
- **其他体验**：优化题库筛选、错题本练习入口、白名单选择与班级列表操作。

> 本版本无新增数据库结构变更，从 v2.11.2 升级无需手动迁移。

## v2.11.2 (2026-12-16)

### 新功能

- **题库标签分组与双层管理**：标签字典支持全局通用与题库独立两层，新增分组（`group_name`）、合并同义 / 重打 / 删除、低频标签清理与 AI 整理方案确认后落库。
- **AI 题库体检异步应用**：大批量应用体检建议改走后端异步任务并显示进度，避免同步写库超过网关超时。

### 修复与体验

- **统一错误响应**：参数校验失败、请求体格式错误、认证鉴权拒绝、上传超限、数据库冲突与并发冲突返回细分的错误码、HTTP 状态和可读中文提示，减少 500 与内部细节泄漏。
- **标签与题库细节修复**：标签重命名、移除与 AI 整理按题库作用域隔离，导出、导入、字典与题库协作服务错误处理同步加固。

### 数据库升级

- 本版本包含数据库结构变更：`V2.11.2__repo_tag_group_and_scope.sql` 为 `t_repo_tag` 新增 `group_name` 列与 `idx_repo_tag_group` 索引；迁移幂等，应用启动时自动执行。升级前请先备份数据库与附件。

## v2.11.1 (2026-12-16)

### 新功能

- **课表联动班级题库**：课次配套题库自动同步到班级资源，支持「仅上课当天开放」「上课当天及之后开放」「随已发布课表全周期开放」三种开放周期；学员端按开放状态展示入口与提示。

### 修复与体验

- **主题一致性**：新增 Ant Design App 反馈桥接，全局消息、确认框与通知统一继承当前主题 Token。
- **课表与班级布局修复**：修复课表、班级资源与班级树在窄屏下的横向溢出和操作列拥挤问题，优化资源操作与课次抽屉交互。

> 本版本无新增数据库结构变更，从 v2.11.0 升级无需手动迁移。

## v2.11.0 (2026-12-16)

### 新功能

- **编辑器显隐分级**：题目显隐支持题组层级继承与空题组自动收起，公开大纲补齐 `parentId` / `visibleRule`。
- **编辑器体验升级**：新增试卷体检、批量显隐、常用信息题型预设、选项批量粘贴与级联层级编辑。
- **答题与底栏体验**：日期时间、省市区级联、手机号/身份证号校验增强；底栏按登录、后台、答题与成绩单场景分级展示，支持展示场景、公安备案号与补充说明。

### 修复与安全

- **全量审计修复**：覆盖权限、答题校验、导出、AI、文件与统计等模块。
- **AI 批量批改**：撤销令牌与结果持久化，重启后仍可恢复撤销；补充 AI 调用拦截扩展点。
- **提交与预览安全**：提交校验阶段拦截未填写的无条件必答题；文件预览不再将 SVG 作为内联图片。
- **循环依赖修复**：延迟解析文件、统计、系统设置等模块中的循环依赖。

### 架构与文档

- **开源解耦**：剥离 Demo 业务耦合，补齐中性扩展点与 `ActionGuard` / `ExtensionRoot`，上提前端公共模块并新增前后端架构护栏。
- **文档**：修复文档生成漂移，参考文档改由 CI 现场生成。

> 本版本无新增数据库结构变更，从 v2.10.2 升级无需手动迁移。

## v2.10.2 (2026-12-14)

### 新功能

- 新增可配置底栏（页脚）：展示站点名称、Logo、版权信息、备案号、标语与最多 4 条自定义链接，支持亮色 / 暗色模式自动适配。
- 系统设置 → 基本新增「底栏（页脚）」配置：显示开关、标语与自定义链接；版权信息、备案号沿用原有基础信息字段。

### 改进

- 底栏在登录、公开答题、成绩单与登录后页面统一展示；未配置版权信息时自动显示当前年份与站点名称。

## v2.10.1 (2026-12-14)

### 新功能

- **课程表**：支持把本周课表导出为 PNG 图片；发布课表时可自动向班级学员推送公告；首页新增「本周课表」卡片，教师与学员都能直接看到本周安排。
- **错题本与收藏**：为每条错题与收藏持久化单题快照，试卷自建题或原题库内容变更后仍可继续训练并查看解析。

### 修复

- **通知中心**：通知正文按 Markdown 正确渲染，标题、列表、代码块、表格与链接样式与编辑器预览一致。
- **AI 助手与报告**：AI 会话回答、报告摘要与批改抽屉中的 Markdown 渲染修复，代码块与表格不再丢失格式。

## v2.10.0 (2026-12-13)

### 新功能与架构升级

- **主题语义化 Token 底座**：引入 `data-theme`（`blueprint` / `modern`）× `data-mode`（`light` / `dark`）二维主题架构，抽离 `tokens.css` 与 `presets.ts`，保留全部 `--bp-*` 兼容别名并清理全局 `!important` 与硬编码色值。
- **开源协议切换与驱动合规**：自 `v2.9.5` 起切换为 AGPL-3.0 协议，完整保留 `THIRD_PARTY_LICENSES.md`；数据库驱动由 MySQL Connector/J 替换为 LGPL 的 MariaDB Connector/J，并自动为 `jdbc:mysql://` 补充 `permitMysqlScheme=true` 兼容旧配置。
- **静默扩展底座与品牌署名**：后端新增 5 个核心 SPI（`SystemCapabilityProvider`、`SystemSettingGuard`、`ProjectSchemaLoader`、`ExportDecoratorSpi`、`ExportDataMasker`）及 4 个领域事件；前端新增 `client/src/extensions/` 中性扩展注册表、`@xuri-ext-entry` 别名与 4 个预埋插槽，挂载 `<BrandFooter />` 与 `/setup` 开源声明。
- **成绩单与答题明细导出重构**：新增 `ScoreWorkbookWriter`（`fastexcel` 流式多 Sheet 专业成绩册 + UTF-8 BOM CSV + 去重口径 + 公式注入转义 + 随机抽题填 `—`）；废除 `PipedOutputStream` 改为临时文件落盘校验后下载；新增 `GET /api/answer/export/pdf-job/recent` 接口、后台顶栏「最近导出任务」抽屉与 `ExportModal` 3 套一键预设（教务归档包 / 讲评分析包 / 个人发卷包）。
- **日志分级与详尽诊断包**：启用 `app` / `access`（`additivity="false"`）/ `error` 三路异步滚动日志并显式落盘 `.log`；新增 `AccessLogFilter` 并降噪 `GlobalExceptionHandler` / `JwtTokenUtil`；升级 `DiagnosticsExporter` 生成含版本、Profile、JVM 内存/线程/uptime、磁盘空间、脱敏配置摘要、近 24h ERROR Top 5/尾部与慢请求 Top 10 的详尽诊断报告；补充登录、交卷、导出单行无敏业务日志。

### 修复与安全加固

- **导出 500 NPE 与 PDF 4030 修复**：`AnswerSchemaDecorator` 增加判空与 `setUserNameOnly`，`AnswerServiceImpl` `!withAnswer` 补查匿名/轮次字段；移除 PDF 异步任务产物下载阶段二次验密，修复 `ExportModal` 误调 `/api/repo/export/token` 导致的 403 错配。
- **匿名答题防串人（V2.9.5）**：`AnswerAttemptAllocator` 支持按 `(project_id, anonymous_subject_id, answerer_name)` 隔离计数，新增幂等迁移 `V2.9.5__fix_anonymous_attempt_no.sql` 与 `POST /api/public/resetAnonymousSession`、`ExamResult`「换人答题」按钮。
- **三端安全与并发体验**：`SetupServiceImpl` 强制强密码，新增仅限本机回环的 `POST /api/system/local-reset-admin`；Docker 镜像切非 root `xuri` 并拆分 `DB_ROOT_PASSWORD`；Linux/Windows 脚本移除 `MYSQL_PWD`/`--password=` 改用临时 `--defaults-extra-file`，补齐 `--rollback` 与备份轮转；`RateLimitFilter` 按匿名 Cookie 主体限流并拆分暂存/交卷桶；`Data.tsx` 新增可排序「答题用时」列；AI 预设补齐国内主流模型默认模型名；旧版提示条重构为顶部安全区可关闭悬浮条。

## v2.9.4 (2026-12-11)

### 修复

- **web,update**: stabilize build-id check, add optional spa sync and clean .mcp-trash (`82594d4`)
## v2.9.3 (2026-12-11)

### 修复

- **docs,ci**: stabilize docs:gen ordering and sync generated reference docs (`111c315`)
- **ui,auth**: redesign permissions scroll layout and align feature/mobile guards (`74a0ea5`)
- **security,ai,file**: harden auth, async audit apply and attachment naming (`12c6f6d`)
- **security,schedule**: resolve v2.9.2 critical audit defects (`70c8373`)

### 其他

- **release**: harden proxy/concurrency and verify v2.9.3 baseline (`806ba3d`)
- **commercial**: clean private ops, legacy shells, branding and licenses (`7b862dc`)
## v2.9.2 (2026-12-11)

### 新功能与架构升级

- **AI 任务持久化与场景路由（V2.9.0）**：新增 `t_ai_job` / `t_ai_job_item` 库表与 `DbAiJobStore`，支持任务取消、失败重试、我的任务查询与服务重启自动恢复，并支持按业务场景路由模型。
- **角色分类、数据范围与权限诊断（V2.9.1）**：`t_role` 新增 `role_category` 与 `data_scope`，支持 `GET /api/system/user/{userId}/effective-permissions` 生效权限诊断与前端权限页三栏/诊断面板。
- **审计日志状态索引与性能优化（V2.9.2）**：`t_audit_log` 新增 `status` 字段与 `(status, create_at)` 复合索引，优化审计列表查询与取消请求控制。
- **商业化特性开关与白标清理**：新增 `FeatureFlagApi` 与 `@RequireFeature` 拦截器，前端接入 `FeatureFlagContext` 与统一品牌配置。
- **安全加固与移动端体验优化**：完成 Sprints 1–4 安全止血、N+1 查询优化、前后端大文件模块化拆分、直角弹窗规范、移动端隐藏侧边抽屉、答题页单行操作栏与公告 Markdown 渲染支持。

## v2.8.0 (2026-12-10)

本版**没有数据库结构变更**，升级不需要执行迁移。

### 新功能

- **多平台第三方登录全链路**：接入微信（扫码 / 公众号）、企业微信、钉钉、QQ、飞书 5 平台登录、账号绑定与补全注册，配套分平台配置引导、一键直达链接及公开问卷微信授权入口。
- **首次部署初始化向导（`/setup`）**：未初始化站点登录自动跳转向导，支持站点信息配置、管理员密码 RSA 加密修改及 `setupCompleted` 状态持久化锁定。
- **分享海报与题库批量移出**：支持生成/下载项目分享海报，题库列表支持批量移出题目。
- **手写签名与移动端体验重做**：
  - 手机端签名题支持基于 `createPortal` 与物理视口旋转的真全屏横屏签名，桌面端支持点击放大签名与预览重签。
  - 全站与答题页统一「小 / 中 / 大 / 特大」四档缩放控件，答题页与刷题页支持亮/暗模式切换与全屏答题。
  - 移动端编辑器改版为单行顶栏 +「画布 / 题型大纲 / 题目属性」三段视图；补全移动端汉堡抽屉菜单、学生端底栏、待审核学员「拒绝」操作及多处窄屏溢出修复。
- **个人头像上传与防作弊增强**：新增 `/api/user/avatar` 接口支持已登录师生更换头像；记录并展示考试切屏时间点明细；编辑器接入 `useBlocker` 站内未保存拦截与快捷键（`Ctrl+S / Z / Y`）。
- **多实例高可用接口预留**：抽象 `DistributedLock`、`LoginAttemptStore`、`SubmitIdempotencyStore` 等核心组件接口，为后续多实例部署预留扩展点。

### 优化与修复

- **答卷数据与批阅流**：答卷列表切换为服务端分页与 `tempSave` 筛选；数据表、详情与批改抽屉接入签名/附件预览并修复 `0` 分显示；批改抽屉支持「上一份 / 下一份」连续批卷。
- **文件管理安全与性能**：收紧非管理员上传与目录树可见性，补充 PDF/Office/ZIP/音视频魔数校验，支持 HTTP `Range 206` 音视频拖拽、XHR 实时上传进度、有效分享列表查看及引用查询防 N+1 批量加载。
- **作答与导航修复**：考试倒计时与最短交卷时间持久化不随刷新重置，合并单时钟源；统一登录 `?redirect=` 回跳链路；修复刷题模式填空题即时判题与报表难度阈值不一致问题。
## v2.7.1 (2026-12-08)

本版只改前端展示与导出，**没有数据库结构变更**，升级不需要执行迁移。

### 修复

- **说明 / 分割线在实际试卷里不显示**：编辑器里加的结构题（说明、分割线、题组）此前只在编辑器中可见。
  后端下发的题目清单只包含数据题与文件资料题，答题页也只认这两类，两头都漏掉了结构题。
  现在说明正文与分割线会按卷面位置如实渲染，题组保留为大题标题。
- **说明与分割线加完之后改不动、删不掉、也拖不动**：画布靠 `data-qid` 判断点中了哪一题，说明和分割线
  没有这个标记，点上去选不中，右侧属性面板自然回不去；大纲树也只收录数据题和题组，所以没有删除与上移/下移
  入口，只能靠撤销。现在两者都能正常选中、编辑内容、拖动排序与删除。
- **打印与 Word/PDF 导出丢说明和分割线**：打印页把它们当容器直接跳过；Word 与 PDF 导出读的是说明题的
  「标题」（实际为空），而说明正文存在 `content` 字段里，导出的一直是空行。现在三处都按正文输出，
  且说明与分割线不占题号。
- **答题页预览弹窗右上角「返回上一级」会叠出一层主界面**：点它会在弹窗内部回退到编辑器页面，
  看起来像弹窗里又开了一个界面。预览态不再显示返回入口，真实答题页行为不变。

### 文档

- 重新生成 api/status 参考文档，消除既有漂移 (`57beb33`)
- **survey**: 刷新模块文档的 last_verified 与 verified_against (`cdd74f6`)
- **survey**: 记录结构题补齐到答题页/打印/导出的改造要点 (`0cc670f`)
- **changelog**: 重写 v2.7.0 更新日志，补全数据库迁移说明 (`c7f245e`)
## v2.7.0 (2026-12-08)

> **升级前请备份数据库。** 本版跨越 2.4.4 → 2.7.0，包含多次表结构变更，详见文末「数据库迁移」。

### 新增

- **文件管理**：目录树、文件页、回收站（可整棵还原或彻底删除）、分享链接、批量打包下载、上传查重、
  文件在线预览（含 pptx / docx / PDF）。按业务自动归档：题库、试卷、答卷、班级、课程各有对应目录。
- **考试场次**：一场考试可设多个场次，答卷按场次归集，场次改名或删除会同步目录。
- **文件资料题**：题目可以要求上传附件，附件进成绩单与公开查询（标注不计分、不参与统计）。
- **题库标签字典**：标签从「用逗号拼起来的字符串」升级为可管理的实体，记录规范化键、使用次数与合并去向，
  升级时自动回填存量标签。AI 体检的候选词表改为「本批题目 + 全站已确认标签」，
  解决「几千道题散出几千个近似标签」。
- **标签管理**：审核 AI 新建的待确认标签、改名、合并相近标签。合并与改名按数组元素精确替换，
  不会把「保育」误伤成「保育员」。
- **AI 标签整理**：模型给出「合并同义 / 删除无信息量 / 建立层级 / 重新分配」四类建议，后台运行、
  可关面板、重开自动接回并显示进度。默认一项都不勾，逐条确认后才同步到题目；
  使用次数多的标签只允许合并，不会被删除。
- **文件选择器可挑本人文件**：老师能把自己上传的资料挂到题目或课程上。

### 修复

- **AI 体检打开面板就烧 token**：题库体检与试卷体检原来打开即调模型，现在必须点「开始体检」；改设置也不再自动重跑。
- **「全部题目」实际只跑 40 题**：选「全部」时传空值，后端当成「没传」回退默认值，
  出现「扫了 1000 题只处理 40 题」；改为 0 表示不限，并去掉写死的 40/120 上限。
- **关掉面板后任务丢失**：体检与标签整理的任务状态只存在页面内存里，关掉就找不回来；改为记住任务，重开自动接回。
- **AI 整理连点会反复重置任务**：防重复只拦住了提交瞬间；改为任务在跑时按钮禁用。
- **学员被当成老师**：角色判定用了「查看考试列表」这类学员本来就有的权限，导致学员看到老师界面；
  改为以门户权限优先。同时移除多余的「我的资料」独立页，资料回到考试与班级详情。
- **文件夹删不掉**：权限判断只认个人目录，系统与业务目录一律拒绝，且列表视图与目录树两处判定不一致；
  改为允许管理员清理「对应考试/题库已删除」的遗留目录。
- **目录树层级被压平**、**文件卡片大片空白**、**题库页缺批量操作**、**目录树多出两层空容器**等问题一并修复。
- **CI 构建卡死**：`vite.config.ts` 无条件开了 `build.watch`（本是给 NAS 常驻构建用的），
  导致 GitHub Actions 里 `npm run build` 构建完不退出。改为仅在显式传 `--watch` 时监听。

### 优化

- **AI 体检范围可配**：按题数（任意值）/ 按比例 / 全部；新增「跳过已填好」（勾补解析时跳过已有解析的题）。
- **题库体检并行跑批**（并发度 3）。注意：实测当前模型服务会把并发请求排队，**实际提速有限**。
- **文件卡片更紧凑**：操作不再藏进「…」二级菜单；网格更密、同级卡片不再被拉高留白。
- **部署脚本更可靠**：前端构建完成改用产物指纹判定；推送后校验远端 SHA，避免「push 被跳过却报成功」。

### 数据库迁移

本版从 2.4.4 升级需依次执行以下迁移，**程序启动时自动完成，不需要手动执行 SQL**：

| 迁移 | 内容 |
|---|---|
| V2.4.5 | 新建 `t_file_folder`、`t_file_acl`、`t_file_share`（文件管理） |
| V2.5.1 | 新建 `t_project_session`（考试场次） |
| V2.5.3 | `t_project_session.is_default` 改为可空，历史 0 值归一为 NULL |
| V2.6.0 | `t_file_folder` 增加 `biz_type` / `biz_id` / `archived_at` 与索引 |
| V2.6.1 | 修正存量目录归属（biz_id 有值但 owner_type 仍是 system 的改回 biz） |
| V2.6.2 | 存量文件搬迁：按短码匹配考试/题库归位，个人上传收进「我的文件」 |
| V2.7.0 | 新建 `t_repo_tag`（标签字典），并把已有标签回填进新表 |

**安全性**：以上脚本全部幂等（重复执行不重复插入、不改错数据），且**不含** `DROP TABLE` /
`DROP COLUMN` / `TRUNCATE` / `DELETE`。回滚到旧版程序时新表留在库里不影响运行。

**备份命令**：

```bash
docker compose exec -T db sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" \
  --single-transaction --default-character-set=utf8mb4 surveyking' \
  | gzip > surveyking-before-v2.7.0-$(date +%Y%m%d-%H%M%S).sql.gz
gzip -t surveyking-before-v2.7.0-*.sql.gz && echo "备份完整"
```

## v2.5.9 (2026-12-07)

### 修复

- **AI 导题分段失败不再让整单作废**：长文档切段/图片分批时，单段调用失败只跳过该段并记一条警告，
  最后汇总「N 段里有 M 段失败」；配额、额度、鉴权类错误仍然原样抛出，不会静默吞掉。全部段都失败才报错。
- **「配图：」不再凭空造题、也不再贴错题**：匹配改成三段式——题干全等/后缀命中优先；
  退化成包含匹配时要求唯一命中，命中多道则跳过；完全没命中就跳过这张图并提示，不再生成只有图片的空题。
- **题库 AI 导入查重**：落库前按题干归一（去 HTML、去空白标点、转小写）比对题库已有题目，
  重复的跳过并写日志，同一份文档导两次不再翻倍。

## v2.5.8 (2026-12-07)

### 新增

- **目录回收站**：删掉的目录进回收站，可整棵子树还原（原位置没了会自动挂回根目录），也可彻底删除（连回收站里的文件一起清）。
- **批量打包下载**：文件页选中多个文件打成一个 zip（没有读取权限的写进 skipped.txt）。
- **上传查重**：同内容的文件再次上传时复用已有记录，不重复占空间，并提示「已存在相同内容的文件，已复用」。
- **存储占用看板**：系统管理 →「存储占用」，看总量、按来源、按目录前 20 名。
- **学员端「我的资料」**：学员登录后能看到班主任分配给本班的考试、题库与资料，只有开放中的可进入。
- **题库分类拖拽**：分类树支持拖拽换层级（含环检测与同名拒绝），移动端用「移动到…」菜单。

### 修复

- **文件题作答不进成绩单**：文件资料题的上传附件、填写文本、选项现在会出现在成绩单与公开查询页，标注「不计分」，且不参与分数统计。
- **班级到期不自动停用**：新增每日检查，教学班过了有效期会自动停用，并把没有其他在册班级的学员一并停用。
- **回收站管理员看不到他人删除**：管理员视角改为全站可见。
- 文件页文件夹卡片显示目录封面（子树第一张图）；移动端恢复网格视图。

## v2.5.7 (2026-12-01)

### 新增

- **文件页缩略图**：网格视角下图片直接显示缩略图大图（走缩略图接口，缺失时自动回退原图），非图片按类型显示图标
  （PDF / Word / Excel / PPT / 压缩包 / 音频 / 视频 / 文本）；表格视图也加了小图或类型图标这一列。
- **目录可级联删除**：除系统预设分类外，自己建的目录一次就能删——子目录一起删，里面的文件进回收站（30 天内可还原），
  删除后提示实际删了几个目录、几个文件进了回收站。目录里有别人的文件时会被拒绝，需管理员处理。

## v2.5.6 (2026-12-01)

### 修复

- **考试页 / 题库页网格拖不出选框**：框选监听原先绑在网格容器上，而容器是数据返回后才挂载的，导致监听绑了个空。
  改成在 document 上监听、运行时再判定是否落在网格内，布局怎么变都不会失联。

## v2.5.5 (2026-12-01)

### 新增

- **上级目录能看到下级文件夹**：试卷、题库、文件管理三处，选中某一层后右侧会列出它的直接子文件夹（子分类），点一下就进下一层；
  文件页与题库页还加了面包屑，可逐级回跳。
- **网格视角支持拖动框选**：在网格里按住拖出一个选框就能批量选中卡片，Ctrl/Cmd/Shift 追加；
  考试页与题库页的网格模式还加了排序（名称 / 时间 / 题量 / 答卷数，升序降序），移动端同样可用。
- **文件管理的网格视角与面包屑**：文件页也能切网格，文件夹与文件都以卡片展示；回收站增加「原目录」列，并支持网格与框选。
- **题库分类可像文件夹一样管理**：分类支持新建子分类、重命名、删除（分类下还有题库时会被拒绝并提示数量），改名会级联同步子分类与题库归属。
- **班级停用开关**：班级成员页新增「停用班级 / 启用班级」。停用后，班里那些没有其他在册班级的学员账号会一并停用；
  重新启用班级时，这些账号会恢复。

### 修复

- **停用的学员混进「待审核」**：以前「待审核」和「已停用」共用同一个状态值，导致被停用的学员出现在待审核面板里。
  现在拆成三个状态（待审核 / 正常 / 已停用），待审核面板只列真正待审核的学员，列表里也能一眼看出「已停用」。
- **窄屏左栏折成四五行**：目录树名称最多两行、超出省略，树缩进从 24px 收到 14px，考试目录的短码不再单独占一行。

## v2.5.4 (2026-12-01)

### 新增

- **考试/题库网格视角**：列表页工具栏新增「列表 / 网格」切换，选择按页面记在浏览器里。
  网格卡片显示名称、标签、题量或答卷数、分类、归属与更新时间，操作项与列表行逐项一致；
  多选状态两种视图共用一份，「全选本页」只作用于当前页，切换视图不会丢已选。
- **文件页范围切换**：有 `file:manage` 的账号打开文件页默认看到「全站」，并可在「我的文件 / 全站」之间切换；
  普通老师仍是「我的文件」，行为不变。
- **匿名答卷附件对老师可见**：匿名上传的答卷附件会把归属记成这场考试的创建老师，老师在自己的文件里就能看到学员交上来的附件。

### 修复

- **左侧筛选栏太窄、撑破栏目**：考试、问卷、题库、文件四个页面的左栏统一改成自适应宽度（约 232–320px）、
  整栏统一底色、内容独立滚动；树里的长名称改为折行显示，不再被截断或把栏目撑宽。
- **目录里出现像文件名的条目**：文件页目录树只渲染目录节点；考试目录名末尾的短码降成小号灰字，
  主名显示考试名，并加上文件夹图标区分层级。
- **操作日志「对象」是一串数字**：改为显示业务名称（用户名 / 考试名）；只有 id 可查时显示 `#` 加末 6 位，
  完整 id 放进悬停提示。登录成功/失败两条记录一定能拿到登录名。

## v2.5.3 (2026-12-01)

### 新增

- **文件题支持作答**：文件题不再只能"看资料"，可选作答方式——`upload`（学员上传文件）/ `text`（文本）/ `choice`（选项 A/B/C/D，可选多选）/ `none`（只展示，默认）。
  编辑器里配置选项与限制；学员端按方式渲染作答控件，提交时 `answerMode=upload` 的文件会校验并绑定到答卷。
- **导出按场次**：Excel/CSV 与 PDF 打包都接受 `sessionId`，按场次筛完再导出就是那一场的答卷。

### 修复

- **默认场次可能重复**：`t_project_session.is_default` 改为可空（只有默认场次写 1，普通场次写 NULL），
  并加 `(project_id, is_default)` 唯一键，从数据库层面保证「一个试卷只有一个默认场次」；
  并发插入撞键时回查已存在的默认场次而不是报错。

## v2.5.2 (2026-11-30)

### 新增

- **考试场次**：`t_project_session` 正式启用。试卷详情新增「场次」面板——名称、时间窗、发给哪些班级、开放/关闭；
  每个场次一条分发链接 `/s/{projectId}?s={token}`，学员从哪条链接进来，答卷就归到哪个场次。
  - 不建场次也能用：直接发原链接时答卷自动归「默认场次」，老流程零变化。
  - 非法 token、场次已关闭、不在开放时间内都有中文提示。
  - 答卷列表可按场次筛选（`AnswerQuery.sessionId`）。
- **文件列表「答卷」列**：答卷附件现在直接显示「谁交的 + 提交时间」（匿名显示「匿名」），不用再点引用抽屉。
- **回收站按时间筛选 + 批量操作**：可按「进回收站时间」范围筛选；表格支持多选，批量还原 / 批量彻底删除（彻底删除有二次确认）。

### 修复

- **目录树里同一个班级出现两次**：`tree()` 既把班级目录当作「班级资料」的子项返回，又用一条「所有 dept 目录」的查询捞了一遍，导致同名节点重复；已删掉多余的那条，并顺带把已归档班级目录过滤掉。

### 说明

- 本版无数据库结构变更（表与列在 2.5.1 已建好），`schema.json` 登记 2.5.2 且 `requires` 为空。

## v2.5.1 (2026-11-30)

### 新增

- **从文件库挑已有文件**：新增 `GET /api/file/picker`（分页、关键词、按目录，只返回全局可读的文件），
  前端 `FilePickerModal` 通用选择器；文件资料题与富文本编辑器都加了「从文件库选择」入口，
  同一张图/同一个 PDF 不用再传一遍。
- **考试场次地基**：新建 `t_project_session`（场次名 + 分发 token + 时间窗 + 班级 + 默认场次标记），
  `t_answer` 增 `session_id` 与索引。本轮只落表结构与幂等迁移，场次业务逻辑在下一个版本接入。

### 说明

- 迁移 `V2.5.1__project_session.sql` 只做建表/加列/加索引，不删不改既有数据，回滚程序版本后旧代码照常运行；
  `init-mysql.sql` 与 `schema.json` 已同步登记。

## v2.5.0 (2026-11-30)

功能版：班级专属资料、按考试自动建目录、导出产物可存档。

### 新增

- **班级专属资料**：`t_class_resource.resource_type='file'`，老师把文件挂到某个班，**只有本班成员与班级管理员能读**。
  - 后端：`list/assign/update` 支持 file 类型（assign 幂等、delete 只毁绑定不删文件）；`FilePermissionEvaluator` 增加「班级资源文件」判定，复用 `DEPT_SCOPE_SQL` 的班级范围口径，不复制班级解析逻辑。
  - 前端：班级详情新增「资料」分段——老师可上传并发布（多选、逐个上传后一次性 assign）、可取消；学员只读，能预览/下载；403 时给温和空态而不是整页锁死。
- **按考试自动建目录**：上传时按来源自动落到 `试卷与题库/<考试名（短码）>` 或 `考试附件/<考试名（短码）>`，同名考试靠短码区分，不需要手动建目录。
- **导出产物手动存档**：`POST /api/answer/export/pdf-job/{id}/archive` 把 24 小时临时产物存成 `t_file`（`origin=export`、落到「导出产物」、`visibility=0` 私有、引用到该试卷）。默认不自动存档，避免同一份成绩单重复占盘。
- 系统分类扩到八个抽屉：新增「导出产物」「班级资料」。

### 变更

- `FileFolder` 的 `dept` 归属目录对老师可写，班级资料才能自动落位。
- 班级资料上传不再带 `publicRead`：否则文件会变成全站可读，与「只给本班」冲突。

### 修复（v2.5.0 上线后反馈）

- **资料题不再需要点「预览」**：图片、PDF、视频、音频、文本直接铺开显示，Excel/PPT 用服务端渲染 iframe，Word 用 docx-preview 就地渲染——原来全部塞进弹窗、匿名还因为 `/api/file/preview` 要登录而一律显示「无法预览」。
- **匿名也能看 Office**：新增 `GET /api/public/preview/{id}/html` 与 `/{id}/slide/{n}`，只对公开可读文件开放，学员不必登录也能查看表格/幻灯片/旧版 doc。
- **下载拿到错误内容**：下载改为 fetch + blob + 从 `Content-Disposition` 取真实文件名，失败给提示；不再出现「下载 doc 得到一个 js」。
- **内联响应缺文件名**：`Content-Disposition` 的 inline 分支补上 filename，匿名时资料名不再显示成「文件 UFp5Ierx」。
- **PDF 预览**：按 `application/pdf` 内联返回并用 iframe 直接呈现（浏览器自带阅读器）。

### 已知限制

- 匿名问卷「同一份卷多批次」目前只能靠提交时间区分，尚无批次/场次标签（下一步做「分发入口=批次」）。
- 文件列表还没有「答卷」列，要知道某份附件是谁交的需点「引用」抽屉。

## v2.4.9 (2026-11-30)

功能版：新增「文件资料题」，并把文件预览的格式覆盖面补齐。

### 新增

- **文件题（资料题）**：题型 `QuestionType.File`，不计分、不产生答案，只承载老师上传的资料。
  - 编辑器可上传多个资料（zip / pdf / docx / 图片 / 视频…），可设小标题与「自动预览 / 仅下载」。
  - 试卷与题库保存时自动把资料的 `fileIds` 绑成 `t_file_ref`（带题目 id），并置为公开可读，学员才能看到。
  - 学员端：图片/PDF/文本/音视频内联预览，office/pptx 登录态渲染，压缩包只下载；匿名学员的 office 资料降级为下载。
- **图片格式补齐**：`ico`、`svg`、`webp` 现在按图片内联预览（`ico` 用于站点图标，`svg` 响应带 `CSP sandbox`），`tif/tiff` 明确降级下载；并补了 `ico/svg/webp/tif/7z/rar/md/log` 的 MIME 映射，不再一律 `application/octet-stream`。
- **旧格式预览**：`ppt` 用 POI 的 `SlideShowFactory`（HSLF）与 `pptx` 走同一条逐页 Java2D 渲染；`doc` 用 HWPF 抽纯文本降级显示并提示「旧格式仅文本预览」。

### 变更

- 文件被引用列表里，题库引用现在能带出**题目名**（`t_template.name`），不再只显示题库名。
- 上传白名单增加 `webp/ico/svg/tif/tiff/zip/rar/7z/gz/tar`，授课资料不必再改名后缀。

### 修复（发布前验收发现）

- **建不了试卷**：`replaceOwnerRefs` / `deleteByOwner` 在空集合上调批量查询，MyBatis-Plus 生成 `id IN ( )` 语法错误，事务被标记 rollback-only，`POST /api/project/create` 直接 500。已加空集合短路。
- **公开答题页白屏**：文件题相关的几个 `useMemo` 被放在组件提前 `return` 之后，hooks 数量不一致触发 React #310。已移到提前 return 之前。
- **文件题绑定空转**：`flatSurveySchema` 只返回数据类题型，`File` 属 voidType 取不到；改为自写递归遍历。
- **公开上传被迫改名后缀**：`publicRead` 上传要求「必须是可解码图片」，导致 ico/svg/pdf/zip 这类资料传不上去；现在只校验扩展名白名单。
- **引用列表题目名为空**：取题干同样走了 `flatSurveySchema`，改为按 id 递归查找。
- **级联删除无痕迹**：文件被「引用消失」链路送进回收站时没有任何日志，已补 `info` 记录 id 与文件名；`syncOwnerRefs` 的 `catch (Exception ignored)` 改为 `log.warn` 带堆栈。

### 已知限制

- 匿名学员拿不到 office/pptx 渲染（渲染接口要求登录），只能下载；要放开需要给公开文件做签名 URL。
- `tif` 浏览器不支持内联，只能下载。
- 班级专属资料（不放进试卷、只发给某个班）仍是契约状态，UI 待排期。

## v2.4.8 (2026-11-30)

功能版：pptx 预览（不加容器）、文件自动分类归档、文件与业务的引用双向可见。

### 新增

- **pptx 在线预览**：用已有的 Apache POI + Java2D 在**进程内**把每页幻灯片渲染成 PNG（`/api/file/preview/{id}/slide/{n}`），`/html` 返回一页一个 `<img>`。零新增依赖、零新增容器、零 SSRF 面；旧版 `.ppt` 仍只能下载。
- **文件自动分类**：新增 `FileCatalogService`，按文件来源（`origin`）自动落到预设的系统目录——考试附件 / 题目图片 / 试卷与题库 / 课程资料 / 系统资源 / 导入产物 / 其它。目录**首次使用时自建**，不依赖初始化脚本；用户手动选目录时以用户选择为准。系统目录只读，但可以作为上传与移动的目标。
- **出处与引用**：文件列表新增「出处」（`origin` 中文标签）与「引用」两列；点引用数打开抽屉，显示被哪些考试/题库/答卷引用、题目名、以及**来源是否已删除**。新增 `GET /api/file/{id}/refs`（先校验文件可见性）。
- **内置中文预览字体**：启动时把仓库里的 `fonts/answer-pdf.ttf` 注册进 AWT，解决运行时镜像只有 DejaVu、幻灯片中文渲染成空白的问题；启动日志会打印 `CJK 可用=true/false`。

### 变更

- **删除联动语义（重要）**：考试/题库/答卷被删除、或编辑器里删掉某张图时，关联文件改为**进回收站**（30 天可还原），不再跟着物理删除；`origin='managed'` 的文件柜内容仍永不连带删除。这解释了「删考试不会立刻少磁盘」，但对学校场景更安全。
- 目录树接口同时返回系统分类（排在最前），前端据此把系统目录设为只读。

### 已知限制

- pptx 渲染对图表（Chart）、SmartArt、动画支持不完整，可能留白；版式保真度不如 LibreOffice。
- 题库题目的 `questionTitle` 在引用列表里暂为空（避免为它引入大查询）。
- 中文能否正确渲染取决于字体注册是否生效，启动日志里有明确标记。

## v2.4.7 (2026-11-30)

功能版：文件在线预览，以及老师批改时能看到学员的答卷附件。

### 新增

- **文件预览**：文件页点文件名即可预览，不再一律下载。
  - 图片 / PDF / 纯文本 / 音频 / 视频：浏览器原生内联（`inline`）。
  - xlsx / xls / csv：后端用 Apache POI 渲染成自包含 HTML 表格（`html`），单元格全量转义、最多 200 行 × 50 列、CSV 按 UTF-8→GB18030 回退解码。
  - docx：前端用 `docx-preview` 还原排版（`client`），保留样式、表格与图片。
  - pptx / doc 等：明确提示不支持并给下载入口。
  - 超过 `file-preview.max-file-size-mb`（默认 200）的文件，除图片外一律降级下载，避免把大文件拉进浏览器。
- **老师读学员答卷附件**：`canRead` 增加一条判定——同时具备 `answer:grade` 且 `AnswerAccessGuard#canReadProject` 判定能读该答卷所属项目/班级。学员没有 `answer:grade`，仍只能读自己的。

### 变更

- `/api/file/preview/{id}` 从「契约占位」变成真实能力，返回 `mode`（inline/html/client/download）与地址；新增 `/api/file/preview/{id}/html`，响应带 `Content-Security-Policy` 与 `X-Content-Type-Options: nosniff`。
- 新增前端依赖 `docx-preview@0.4.1`（Apache-2.0，仅依赖 jszip）；后端在 rdbms 模块补 `org.apache.poi:poi-ooxml:6.0.0`，POI 本来就在依赖图与运行时镜像里，这次只是补模块可见性。

### 已知限制

- pptx 与 Office 旧二进制格式（doc/xls 之外的 ppt）暂不支持在线预览；要支持需接 kkFileView 之类 sidecar（选型对比与接入要求见 `docs/modules/files.md`）。
- 匿名访问仍未收紧到只认分享 token：答卷里的图片 URL 在上传时就写进了 HTML，要收紧必须改成服务端渲染时重写为签名地址，属于独立设计改动。

## v2.4.6 (2026-11-30)

功能版：文件管理落地「能用的第一版」——目录树、文件页、回收站与分享的界面，加上存储抽象、存量纳管、备份加固与两个前瞻契约。

### 新增

- **文件管理页**（`/file`）：左侧目录树 + 右侧文件列表，支持上传（含进度）、新建/改名/移动/删除目录、批量删除、移动到、关键字前缀搜索、固定分页；导航加「文件」入口，需 `file:list`。
- **目录树**：`t_file_folder` 落地，`path` 存 id 链、层级上限 8；移动整棵子树用**一条** UPDATE 改 `path`/`depth`；删除前校验子树里没有子目录与文件。
- **回收站与分享界面**：抽屉式回收站（还原 / 彻底删除，带二次确认）、分享弹窗（7 天有效、复制链接、撤销即失效）。
- **存量纳管**：`POST /api/file/ingest` 按 marker 分页扫存储平台，把还没有 `t_file` 行的对象登记进来；按 `(storage_platform, file_path)` 幂等，排除 `update/`、`export/`、`logs/`、`backup/`、`temp/`，单次上限可配。
- **存储抽象**：`StorageService` 所有方法带平台维度，无平台参数的旧签名降级到默认平台（既有调用方零改动）；新增基于 x-file-storage 的 `XFileStorageAdapter`（本地/S3/OSS 一套 API），由 `file-storage.provider=local|xfile` 切换，**默认 local**，行为与之前一致。
- **预览契约**：`GET /api/file/preview/{id}` 返回 `{enabled,url}`，sidecar 未部署时回退下载；sidecar 接入只需实现 `PreviewService`。
- **课程资料契约**：`CourseFileService` 与两个 DTO，课程实体落地前只留接口，不建表、不写 `t_file_ref`。

### 变更

- **备份加固**：备份排除 `update/`、`export/`、`logs/`、`backup/`；`manifest.json` 增 `storagePlatforms`；备份与恢复共用同一个体积上限，且备份前预检体积，超限直接拒绝而不是留半个 zip；打包改为流式，不再先把全部路径 `sorted()` 堆进内存。

### 修复

- **同名目录软删两次会撞唯一键**：`uk_folder_name` 含 `is_deleted`，删除时把 name 改写成 `原名~目录id` 再软删，避免 500。
- **删目录留下孤儿文件**：子树里还有未删除文件时直接拒绝，不再把文件挂到已删目录下。
- **前端文件页的类型契约**：`FilePageParams` 改为类型别名，否则 `get()` 的 `Record<string, unknown>` 参数会报 TS2345、阻塞 `npm run build`。

### 迁移

无数据库结构变更（复用 2.4.5 的三张表）。`VERSION` 升到 2.4.6，无新增迁移脚本。

### 已知限制

- 上传进度是「文件粒度数」而不是字节级（走 fetch 拿不到流式进度）。
- 移动端没有「文件」tab（`MobileTabBar` 未改），只能用 URL 进。
- 老师按「答卷归属」看学员附件的判定仍未接入（属 P3 剩余项）。
- 匿名访问仍按 `shared=1`/`canRead` 放行，未收紧到只认分享 token。

## v2.4.5 (2026-11-30)

补丁版：文件管理的 P-1「止血与地基」。改的是文件基础设施（数据模型、可见性求值、删除语义、上传管线），不新增页面。

### 新增

- **回收站三段语义**：`POST /api/file/delete` 改为只打软删标记（`deleted_at`/`deleted_by`），新增 `/api/file/restore` 还原、`/api/file/purge` 彻底删除；超期由 `FileTrashCleanupService` 每天 04:17 物理清理（`trash-retention-days`，默认 30）。删错了可以还原，磁盘占用不再"删了不降"。
- **匿名分享链接**：新增 `t_file_share` 与 `POST /api/file/share`、`DELETE /api/file/share/{id}`、`GET /api/public/share/{token}`。token 独立于文件 id，可撤销、可限时、可限次，下载计数原子递增。
- **数据模型地基**：`t_file` 增 `storage_platform`、`mime_type`、`folder_id`、`sha256`、`visibility`、`origin`、`deleted_at`、`deleted_by` 八列与六个索引；新建 `t_file_folder`（目录树）、`t_file_acl`（访问控制）、`t_file_share`（分享链接）三张表。为后续文件管理页与 OSS 纳管铺底。
- **五个权限点**：`file:folder`、`file:share`、`file:manage`、`file:restore`、`course:resource:read`。管理员全部获得；老师获前两个加课程资料；学员获 `file:list`、`file:detail`、`course:resource:read`（范围限本人）。

### 变更

- **可见性判定收敛为一个函数**：新增 `FilePermissionEvaluator#canRead`，`GET /api/file` 与 `GET /api/public/preview` 都走它（本人 / `file:manage` / 答卷作答人 / `visibility=1` / `visibility=2` 命中 ACL）。替代原来散在 `assertReadableFile` 与 `loadPublicFile` 的两套判定。
- **上传管线收口**：所有入口共用「扩展名白名单 → 大小 → 图片重编码 → 路径段校验」一条链路；非公开上传补上此前完全缺失的扩展名校验与单文件上限（`max-file-size-mb`，默认 200）；新增全局并发闸门（`max-concurrent-uploads`，默认 8，超出 429）。
- **预览不再缓存 30 天**：`/api/public/preview` 与分享下载统一 `Cache-Control: private, no-store`。
- **删除改成批量**：引用统计从"每文件两次全表扫"改为一条 UNION 批量查询；`deleteByAnswers`、`purgeProjectFiles`、`deleteByOwner`、`replaceOwnerRefs` 全部走 `purgeBatch`。

### 修复

- **`listFiles` 的 ids 越权**：传 `ids` 时原来完全绕过归属过滤，能按 id 读到别人的文件。现在**始终叠加** `create_by=当前用户`（有 `file:manage` 才放开），`ids` 先 trim/去重，超过 200 直接拒绝，越权 id 静默丢弃。
- **答题态富文本图片 7 天后消失**：这类图存成 `storage_type=3` 且从不写 `t_file_ref`，被每日孤儿清理当"未引用题面图"删掉。现在答卷保存时会把富文本 HTML 里的图片按 `owner_type='answer'` 登记引用（`FileRefServiceImpl#bind` 的 ownerType 白名单相应放开）。
- **孤儿清理误删文件柜文件**：三个清理步骤统一排除 `origin='managed'`，第三步再排除已绑定答卷的行。文件柜文件既没有 `answer_id` 也常常没有 `t_file_ref`，旧判据会把在用文件当孤儿删掉。
- **`origin='managed'` 的文件不再被连带物理删**：`replaceOwnerRefs`、`purgeProjectFiles`、`deleteByAnswers` 对这类文件只删引用、保留物理对象。
- **`file_path` 反斜杠归一化**：存量 Windows 路径统一成 `/`，为接 OSS 做准备（迁移里用 `CHAR(92)` 规避 LIKE 转义坑）。

### 迁移

- `V2.4.5__file_management.sql`：幂等，只加列/加索引/建表/补数据；`origin` 回填严格闸在"首次加列"时执行一次，重复跑不会把新写入的 `answer` 误改成 `question`。
- 空库建库同步：`init-mysql.sql` 的 `t_file`、三张新表与 `t_role` 种子。
- `schema.json` 登记 2.4.5 契约；`VERSION` 升到 2.4.5（迁移版本不得高于程序版本，否则拒绝启动）。

### 已知限制

- 匿名访问尚未收紧到"只认分享 token"：`shared=1` 与答卷附件仍可匿名读取。原因是答题页/成绩单/批改页用 `<img>` 直接拉 `/api/public/preview`，浏览器不会给图片请求带 JWT，收紧会立刻裂图；等前端统一签名 URL 后再收。
- `visibility=2` 的 ACL 目前只匹配 `subject_type='user'`，班级与角色主体随 P3 一起接。
- 跨平台自动迁移、预览 sidecar、文件管理页本身不在本版。

## v2.4.4 (2026-11-25)

补丁版：答卷链路的一批可靠性修复（提交快照、续答、失效 answerId、随机卷交卷），加上暗色主题对比度整体收敛，以及默认安装改为 GHCR 镜像版。

### 新增

- **在线单文件部署**：新增 `docker/compose-online.yaml`，把 `init-mysql.sql` 内联进 `configs.init_sql`，可用 `curl ... | docker compose -f - up -d` 一条命令起库（Compose 本身不支持 `-f https://`）。配套生成器 `scripts/deploy/gen-compose-online.py`，改 SQL 后重跑即可（幂等）。
- **客观题人工改分**：批改范围扩到所有有分值的题（含客观题），老师可纠正机器误判；纯客观卷提交后也能直接置为已批改。
- **交卷用时**：前端交卷上报 `answerInfo.startTime`，首次交卷即可显示用时。

### 变更

- **默认安装改为镜像版**：根 `docker-compose.yml` 换成 `ghcr.io/hermannmayer/xuri-classroom` + `mysql:8.0`，`docker compose up -d` 不再触发任何编译；原编译版保留为 `docker-compose.build.yml`。
- **去掉 `SK_CRYPTO_KEY` 必填**：Java 代码里零引用，却会在 config 阶段卡住启动。
- **文档口径统一**：README / QUICKSTART / `docs/deploy/*` / `docker/README` / `scripts/deploy/README` 都改成「默认镜像、编译可选」，示例版本号不再写死 2.0.0。

### 修复

#### 答卷与交卷

- **提交快照**：考试模式首次保存时由服务端快照题目（`AnswerScoringService#stampServerSnapshot`），改卷或重新导入后，回看旧答卷不再对不上题；公开链路按同一口径剥掉正确答案。
- **交卷时间窗**：交卷补 `examSetting` 起止校验，`tempSaveAnswer` 与公开查询也走 `validateSubmittable`。
- **失效 answerId 不再报无权访问**：学员提交时若带的 answerId 已被后台删除，原先直接抛 `AccessDeniedException`，学员既交不了也看不到原因。改为先探测答卷是否存在，不存在则置空按新答卷落库；存在时仍照旧校验 `enableUpdate` / `tempSave`。
- **历史答卷查询 500**：上一版在 `@Transactional` 的 `loadProject` 里吞掉 `AnswerLookup` 的越权异常，内层事务被标记 rollback-only，已发布项目带失效 answerId 时返回 `UnexpectedRollbackException` 500。改为先用 `AnswerMapper` 做存在性探测（逻辑删除后 `selectById` 返回 null），不存在才降级；越权仍原样抛 403。
- **续答绕过回收状态**：`loadProject` 的 answerId 分支过去直接 return，既不校验「还能不能答」也不容忍失效 id，导致暂停回收后学员带旧 answerId 仍能接着答。新增 `assertResumableAnswer`（班级准入 + 可提交校验），回收暂停、班级关闭、已截止照常报 `SurveySuspend` / `ExamFinished`。
- **随机卷 Cookie 卡死交卷**：`PublicAnswerSubmitter` 的 `rd_answer_id_*` cookie 分支此前未跟着降级，答卷被删后每次交卷都 403；现在清掉该 cookie 并按新答卷落库。
- **答题页死页补出口**：「无法打开这份问卷」补「重新填写 / 去掉班级参数重试」，重试前清掉本机 `sk-answer-*` 与 `sk-draft-*`，不再刷新即复现；服务端未回 answerId 时前端也清掉 `sk-answer-*`。
- **切屏计数串号**：`ExamControlService` 切屏计数补答卷归属校验，并改为只更新 `meta_info`，避免整行回写覆盖同时刻保存的答案。
- **发布状态不同步**：`updateProject` 全量保存时同步 `t_project.status` 列，修掉编辑器「发布考试」只写 JSON 造成列表显示未发布、学员却能答。
- **数据页提示**：AI 待复核空列表补一句说明它只含已由 AI 预批改的答卷。

#### 暗色主题与对比度

- **答题选项选中态**：原先仅靠 `rgba(255,107,53,0.12)` 底色区分，与未选中底只有 1.13:1。改为多通道区分——提亮底色 + 2px 橙边 + 字重 600 + 反色字母标；实测选中底 1.76:1、橙边对底 4.06:1、白字 7.77:1。
- **hover 覆盖选中态**：`.sk-option:hover:not(:disabled)` 特异性 (0,3,0) 压过 `.sk-option.selected` (0,2,0)，鼠标停在已选项上会把选中样式覆盖掉。hover 规则加 `:not(.selected)`，并显式定义 `.selected:hover`。
- **禁用态稀释选中底**：去掉 `:disabled` 的 `opacity: 0.85`，改为只降文字色。
- **深色容器与页面同色**：`colorBgContainer` 与 body 完全同色（1.00:1），卡片和输入框在暗色下「隐形」，只能靠 1px 边框撑住。改为可辨识面板（1.19:1，白字 9.64:1）。
- **边框层级倒挂**：`--bp-line-soft` 一度比 `--bp-line` 还亮。深色 1.72:1 → 3.05:1，浅色 1.30:1 → 3.03:1；交互控件（答题卡格子、返回按钮、矩阵单元格、富文本预览框）统一走 `--bp-line`（深 3.66:1 / 浅 3.75:1），虚线分隔保留 soft。
- **强调色小字不达标**：深色 `#ff6b35` (4.06:1) → `#ff8a5c` (4.95:1)，浅色 `#e8590c` (3.29:1) → `#c2410c` (4.75:1)；选中边框、字母标、`--bp-red` 同步。
- **语义色重名**：深色 `colorWarning` 与 `colorError` 同值，语义合并；拆为 `#ffb066` / `#ff8f7a`。浅色 `colorPrimary` 3.52:1 → 5.09:1，三级/四级文本补到达标；浅色占位符 4.48:1 → 4.88:1。
- **写死亮色**：上传卡、签名板、文件预览在暗色下是死白块；新增 `--bp-paper` / `--bp-paper-ink`（不透明，避免签名导出 PNG 变透明），签名 canvas 改用 `getComputedStyle` 读主题色。
- **内联写死深蓝叠层**：`rgba(30,58,95,0.55)` 收敛为 `var(--bp-panel)`，修掉浅色下卡片被压成灰蓝底、文字掉到 2.62:1。
- **图表配色**：旧 PALETTE 9 色有 7 色不达 3:1（浅色下最低 1.40:1），新配色 9/9 在深浅两套主题均 ≥3:1。
- **缺失变量**：补齐 `--bp-red` / `--bp-bg-soft` / `--bp-hover` / `--bp-mono` 这四个被引用却从未定义的变量。
- **答题页操作按钮**：`.sk-mark` 由 11px 提到 12px，边框改用 `--bp-line`，加底色。

#### 其他

- **备份卷名**：修 `scripts/deploy/backup.sh` 的卷名 `xuri-classroom_app-files` → `xuri-classroom-app-files`。
- **文档计数**：`init-mysql.sql` 实际有 26 处 `DROP TABLE IF EXISTS`，文档与安装器提示里写的是 25/22，已统一更正。
- **测试编译**：`PublicQueryService` 增加 `AnswerValidationService` 依赖后，`PublicQueryServiceTest` 的构造调用没跟着改，导致 `:api:compileTestJava` 编译失败、部署门禁红；只补 mock 参数，不改断言与用例。

### 升级

无数据库结构变更。升级后强制刷新一次页面即可。

**注意**：默认安装方式已改为 GHCR 镜像版。如果之前用 `docker compose` 从源码编译部署，升级时请改用 `docker-compose.build.yml`，否则会拉到镜像而不是本地构建。

**已知未修**：答题页「收藏」按钮对管理员/老师可见但后端返回 403——`repo:book` 是学员专属权限（`PermissionEnum.java:68`），admin 不会自动获得；而 `PublicAnswer.tsx:778` 渲染按钮时缺少 `can()` 门控。属接线遗漏，计划下个版本修。

## v2.4.3 (2026-11-22)

补丁版：修复成绩单里富文本选项被逐字拆行导致的竖排问题。

### 修复

- **成绩单选项**：选项标签同时兼容三种来源——纯文本换行、富文本 `<br>` / `</p>` 等块级换行、Unicode 行分隔符；只有「逐字一行」时才合并，正常多行选项保持原样。
- **移动端导出**：导出范围改为打开弹窗时快照（筛选结果份数 / 勾选份数），不再被后台筛选变化改成 0；姓名搜索框与导出密码框关闭浏览器自动填充，避免把登录账号自动填进筛选条件。
- **成绩单窄屏排版**：选项行允许换行，标签列至少保留 8 个字；窄屏或放大字号时「我的选择」「✓ 正确答案」等标记换到下一行，不再把选项挤成逐字竖排。
- **手机端批量操作**：考试数据、试卷、题库、学员、题库题目统一加底部固定批量栏；支持「全选当前筛选结果」、已选计数和批量导出/删除/设置/启用停用/转移等动作，与桌面端能力一致；班级资源的手机卡片补齐数据分析、查看答卷、批改、班级链接、编辑、删除与批量设置/移除。
- **前端重载入口**：系统设置 → 更新新增「重新加载前端」「强制重载（清缓存）」，页面提示前端版本过期时可直接处理，不必再翻浏览器设置。
- **公告手机端**：详情面板不再固定 `minWidth` 和高度，窄屏打开「已归档」「草稿」不会再被撑成横向桌面布局。
- **手机端批量栏改版**：改成「全选 + 已选计数 + 关闭」一行、动作按钮一行，不再出现「取消」被挤到第二行的破版；AI 悬浮球会随批量栏自动上移，不再被遮挡。
- **班级资源动作**：手机卡片里的纯文字链接改成实体按钮，数据分析、查看答卷、班级链接、编辑、删除都更好点。
- **手机端落地页适配**：班级答卷抽屉（答卷/未交名单改卡片、抽屉近全屏）、数据分析报表（统计卡片两列、逐题/排行/题型改卡片、选项分布改列表）不再出现被裁切的宽表格。
- **导出密码**：班级答卷抽屉补上「导出密码」输入并透传 token 接口；数据页导出把密码框移到格式勾选同一屏，密码错误时自动聚焦并给出明确提示（系统设置了导出密码时必填）。

### 升级

无数据库结构变更。升级后强制刷新一次页面即可。

## v2.4.2 (2026-11-22)

补丁版：修复升级后前端包不更新导致的前后端不一致，以及数据页「答卷人」忽略已填姓名的问题。

### 修复

- **升级一致性**：`index.html` 改为 `Cache-Control: no-cache`，`/assets/*` 保持长缓存；前端构建时把 `app-version` / `app-build` 写进 `index.html`，后端 `GET /api/system/version` 返回同一个 `webBuild`。页面加载发现旧包会先自动刷新一次，仍不一致则显示明确提示，避免用户对着旧界面反复操作。
- **系统设置**：更新卡片新增「前端版本」，当前端包与后端不一致时给出提示，便于判断是部署没更新还是浏览器缓存。
- **常驻检测**：页面打开期间在切回前台、窗口获得焦点和每 5 分钟各检查一次版本，后台升级后旧页面会自动刷新，不用等用户手动操作。
- **数据页**：答卷人列优先显示 `t_answer.answerer_name`（匿名答卷填写的姓名不再被「匿名」覆盖），匿名标签作为附加标识保留。

### 升级

无数据库结构变更。

**从 2.4.1 及更早版本升级到 2.4.2 后，请强制刷新一次页面**：旧版页面还没有版本检测，旧 `index.html` 也可能仍在浏览器缓存里。从 2.4.2 起，之后的升级会自动检测并纠正；若刷新后仍提示前端版本不一致，说明部署时前端资源没有随程序一起更新。

## v2.4.1 (2026-11-22)

补丁版：修复容器重建/应用内更新后，后端因数据库账号密码环境变量缺失而无法启动的问题。

### 修复

- **部署**：NAS live/prod compose 为应用补上 `SPRING_DATASOURCE_USERNAME` / `SPRING_DATASOURCE_PASSWORD`，不再依赖容器内临时生成的 `application.properties`。
- **配置回退**：`application.yml` 支持从 `DB_USER` / `DB_PASSWORD` 回退读取数据库账号密码；即使容器重建后没有配置文件，也能启动。
- 解决登录页提示「系统信息未就绪，请刷新页面」、后端日志出现 `Access denied ... (using password: NO)` 的问题。

### 升级

无数据库结构变更。升级前建议先在「系统设置 → 备份」下载整站 ZIP。使用 NAS 的用户只需正常升级到 2.4.1；本次不会再依赖容器内旧配置文件。
## v2.4.0 (2026-11-22)

本次是功能版本，重点补齐帮助中心、整站备份/恢复、导出与答题体验。

### 新功能

- **帮助中心**：右上角问号打开居中弹窗，按管理员/老师/学员三种视角展示；支持搜索、分类、详情返回；管理员可切换三种视角检查文档。帮助内容统一从 `docs/guide/*.md` 生成，随前端打包，运行时不依赖 GitHub 或文档站。
- **整站备份与恢复**：系统设置 → 备份，可一键下载包含 `database.sql`、`files/`、`manifest.json` 的 ZIP；支持上传同一格式 ZIP 就地恢复数据库和附件，恢复前需确认并输入 `RESTORE`，完成后提示重启服务。
- **试卷/问卷导出**：项目列表和编辑器均可导出 JSON 备份或 Word；JSON 内嵌题干/选项图片，Word 内嵌图片；帮助中心、导出说明同步更新。
- **选项富文本与图片**：编辑器和题库单题编辑支持富文本/图片选项；Word、Excel、AI 导入支持选项图片；答题页、成绩单图片点击放大。
- **题库标签**：修复标签筛选，支持按 `repoId` 返回题库全部题型标签，并合并 `t_tag` 与 `t_template.tag`。
- **答题白名单**：考试/问卷概述新增系统用户/导入用户白名单管理；支持增删名单、CSV/TXT 姓名导入，切换类型不会静默删除已有名单。
- **跨设备草稿**：已登录学员换设备重新打开考试时，会恢复最近一次未提交草稿。
- **规则编辑**：跳转规则、计算规则改为属性面板内联编辑，不再弹窗；与显隐/必填规则使用同一套交互。
- **答题体验**：题面图片响应式尺寸约束与点击放大；预览模式正确透传；支持答题后自动下一题。

### 修复

- 修复成绩单“答对却显示选错”和导出 PDF 全部 `回答错误 +0` 的问题：结果页回退使用逐题得分，PDF 导出从原始答卷回填分值/逐题得分。
- 修复成绩单选项竖排、富文本选项显示字面量 HTML 的问题。
- 修复预览答题页错误提示“问卷已暂停回收”。
- 修复导入建卷设置项、选项删除无响应等问题。

### 升级

无数据库结构变更，升级前仍建议先在「系统设置 → 备份」下载整站 ZIP。恢复会覆盖当前数据库和附件，操作前请确认已有最新备份；恢复后按提示重启服务。

### 发版

版本号 2.4.0，三端安装包由 GitHub Actions 在 tag `v2.4.0` 上构建并挂到 Releases。
## v2.3.9 (2026-11-21)

补丁版：更新下载支持多镜像自动切换，改善国内网络访问 GitHub 资产不稳定的问题。

### 新功能

- **update**：默认按 `ghfast.top` → `gh-proxy.com` → `ghproxy.net` → GitHub 直连的顺序下载，任一线路连接超时、HTTP 错误、jar 大小或 sha256 不符会自动试下一个。
- **update**：新增 `UPDATE_DOWNLOAD_MIRRORS`，逗号分隔多个模板，支持 `{url}`、`{version}`、`{file}`；设置为 `none` 可强制只走直连，`UPDATE_DOWNLOAD_PROXY` 继续兼容。
- **update**：支持 GitCode 或自建发布镜像模板，例如 `https://gitcode.com/<owner>/<repo>/releases/download/v{version}/{file}`；自建 `update.json` 仍可通过 `UPDATE_MANIFEST_URL` 接入。
- **update**：下载状态显示实际线路，并区分 sha256 校验通过 / Release 未提供 sha256。

### 修复

- **update**：自定义更新清单失败时自动回退 GitHub 检查，不再因为清单单点故障直接失败。

### 升级

无数据库结构变更。公共镜像属于第三方服务，异常时会自动切换；生产环境仍建议优先配置自建 manifest 或 GitCode 镜像。

## v2.3.8 (2026-11-21)

补丁版：修复 GitHub 更新下载在资产域不可达时失败的问题。

### 修复

- **update**：GitHub Release 的 `update.json` 拉取失败或超时时，从 Release assets 直接解析 jar 与各端下载 URL，不再误报「Release 缺 update.json」。
- **update**：新增 `UPDATE_DOWNLOAD_PROXY` 配置，GitHub 资产域不可达时可指定镜像前缀；仍优先使用 `update.json` 的 sha256 校验。

### 升级

无数据库结构变更。2.3.7 可直接检查 2.3.8；如果服务器访问 GitHub `release-assets` 超时，需要配置 `UPDATE_DOWNLOAD_PROXY` 或改善服务器网络。

## v2.3.7 (2026-11-21)

本次把更新流程补成可直接使用的闭环：下载可见、可重试、可清理，并支持应用内一键安装。

### 新功能

- **update**：下载改为后台任务，显示已下载字节、总大小、百分比、速度、当前重试次数；失败自动重试 3 次。
- **update**：下载记录持久保存，可查看版本/大小/时间，支持单条删除和一键清空；下载完成后自动校验 sha256。
- **update**：主按钮改为「一键更新」：下载完成后自动安装并重启；Docker、Linux systemd 直装、Windows 便携版三端分别处理 jar 替换和重启。
- **update**：Windows 生成更新 helper，等待主进程退出后替换 jar 并执行 `start.cmd`；Linux 依赖 systemd `Restart=always`；Docker 使用可写 build 目录和容器重启策略。

### 修复

- **release**：补回 Windows 发布模板的 UTF-8 BOM，Windows 包不再因编码校验失败。
- **update**：修复更新检查状态只存内存、刷新/重启后丢失的问题。

### 升级

无数据库结构变更。2.3.7 是首个包含应用内更新器的版本：当前 2.3.5/2.3.6 需要先用发布包或现有脚本升级到 2.3.7 一次，之后才能使用三端一键更新。

## v2.3.6 (2026-11-21)

补丁版：AI 模型目录、更新检查状态与手机端体验修复。

### 新功能

- **AI**：模型目录支持供应商预设、获取模型 ID、设置显示名/上下文窗口/最大输出/输入类型（文本/图片）；已有模型和默认模型会正确回显。
- **answer**：新增「答题后自动下一题」，支持一页一题和瀑布流；练习模式、闯关模式不生效。

### 修复

- **update**：更新检查状态持久化到 `t_sys_info.setting.updateStatus`，刷新/重启后仍显示上次检查；修复 `setting` 列超长问题。
- **teaching**：手机端班级页去掉横向滚动条、压缩空白；任课老师弹窗改卡片列表。
- **system**：系统首页卡片对比度；用户组/审计/公告/权限页手机布局。
- **notice**：公告分类改两列网格，消除竖排和横向滚动。
- **deploy**：修复 web-watch 重建后发布脚本等待前端构建卡住。

### 升级

补丁版，无数据库结构变更；设置 JSON 增加 `updateStatus`，启动后首次检查自动写入。升级前备份数据库与附件。

## v2.3.5 (2026-11-19)

### 新功能

- **repo**: 题库统计页与列表入口，新增权限点 `repo:report`（学员不可见）
- **update**: 设置页可下载更新包并校验 sha256；CI 发版时产出 `update.json`
- **teaching**: 班级列表与班级试卷改卡片；新增班级详情路由 `/teaching/classes/:classId`
- **nav**: 问卷独立为一级菜单；题库中心合并为一级入口；教学拆成试卷/班级两个子项
- **answer**: 数据页新增「AI 待复核」筛选，列表标出含 AI 预批改分数的答卷

### 修复

- **answer**: 批改状态机（白名单交卷洗状态、主观题无 manual 默认、Excel 导入绕过状态机、存量回填迁移）
- **repo**: 收藏一道题库里不存在的题不再 500（事务被 getReadableTemplate 抛异常污染）
- **data**: 答卷详情抽屉关不掉（关闭时没清 URL 的 answerId）；选择题答案显示 optionId 而非选项文本
- **schema**: 版本探测优先信 t_schema_version，纯数据迁移不再被结构探测跳过
- **security**: 题库统计补 assertReadableRepo，防止越权查看未授权题库的统计

### 性能

- **project**: 待批改答卷数改为一次 group by 聚合，去掉逐项目 count 的 N+1

### 界面

- 移动端全站适配：首页概览、设置页、班级、答题页、AI 助手（改悬浮小窗）、公告中心、编辑器
- 宽屏：首页去掉 1200px 固定宽度，2K/4K 下图表卡改 3~4 列
- 默认主题由暗色改为亮色（含 V2.3.5 迁移）

### 文档

- 模块页补 2026-11-19 变更小节（repo / project / teaching / survey / permissions）


## v2.3.1 (2026-11-18)

### 新功能

- **auth**: 文件夹授权递归继承到里面所有层级的项目 (`4829fec`)

### 修复

- **auth**: 数据页/报表的 @EnableDataPerm 认班级级权限，老师不再被 403 (`8e240e6`)
- **schema**: 只改数据的版本不再掩盖结构探测，保证 V2.3.1 权限迁移会执行 (`ed95fce`)
- **auth**: 班级级老师可读本班答卷；补齐老师题库维护权限 (`039ce52`)

### 文档

- 班级级数据权限与权限迁移探测说明 (`2687994`)
- files 模块跟随答卷范围与角色种子变更重新标记 (`bb872ce`)
- dashboard 模块跟随 init-mysql 种子变更重新标记 (`6a251e7`)

### 其他

- **release**: v2.3.1 版本文件 + 文档同步（班级级答卷权限、老师题库权限、v2.3.0 发版说明归档） (`fb6206b`)
## v2.3.0 (2026-11-17)

> ⚠️ **升级提示**：本版本包含 V2.2.1 ~ V2.2.6 六个数据库迁移，且运行时升级到 Java 25 / Spring Boot 4.1。
> **升级前请备份数据库、附件目录与配置**（升级脚本会自动备份并校验，建议另存一份）。
> 简要说明见 [docs/releases/v2.3.0.md](docs/releases/v2.3.0.md)，备份/升级步骤见 [docs/deploy/upgrade.md](docs/deploy/upgrade.md)。

### 新功能

- **home/export/import**: 首页数据细化 + 图表、成绩确认单改整班名册、导入扩到全题型 (`c74f371`)
- **export**: 答卷导出扩成四种格式 + 班级答卷抽屉信息补齐 (`0c5a8ac`)
- **ai**: 设置页「从服务商获取模型列表」+ 对话提示词边界收紧 (`8a4e7ac`)
- **data**: 数据与报表六维筛选 + 勾选批量导出（Excel / PDF ZIP） (`a3fd86a`)
- **ai**: 对话即操作 + 六项 AI 能力重排，导航收敛为教学合并 / 系统管理 4 项 / 公告只读 (`0891f66`)
- **deploy**: JDK 25 缺失时给得出路——两条路径引导 + -InstallJdk 自动安装 (`2140939`)
- **前端**: /ai「AI 助手」导览页——能力清单 + 三步开通 + MCP 接入 (`4f34000`)
- **AI**: 左侧 AI 对话侧栏 + POST /api/ai/chat、GET /api/ai/status (`1ca0b86`)
- **后端**: 启用虚拟线程（spring.threads.virtual=true） (`e7b0d8d`)
- **审计**: 操作日志自动保留清理（V2.2.6） (`c3d0393`)
- **mcp**: MCP Server（手写 JSON-RPC）+ 令牌体系 + 写操作幂等（P5） (`6870f4b`)
- **mcp**: MCP/API 令牌与写操作幂等的数据层（V2.2.5） (`0f3e1d9`)
- **ai**: AI 内核 + 出卷/改题/批改建议/学情总结（P4） (`dace11a`)
- **审计**: 高危动作记录改前/改后 + 答卷批改时间线（P3） (`c87c9b1`)
- **公告**: 通知公告中心 + 顶栏未读铃铛 + 检查更新整合（P2） (`e2e803c`)
- **db**: 通知公告与审计细化的数据层（V2.2.2 / V2.2.3） (`4831660`)
- **教学**: 班级资源面板支持点试卷名打开「试卷速览」抽屉 (`e765d57`)
- 签名题/无障碍/人工批改/答卷 PDF 导出/答题人姓名 (`85b646a`)

### 修复

- **repo**: 题库导出 sheet 名固定中文，修掉英文环境判断题整类丢失 (`988d65b`)
- **export/home/import**: 补齐导出闭环与口径一致性，清掉已知识别隐患 (`a2d304a`)
- **dashboard**: 题库计数去掉不存在的软删列；平均分走势 y 轴不再出现负刻度 (`f706863`)
- **dashboard**: 已批改口径覆盖 grade_status=none（自动判分） (`d278070`)
- **dashboard**: 已批改统计兼容历史自动判分；进行中考试口径在首页写明 (`cc54a4e`)
- **teaching**: 未交名单改用 selectObjs 取单列，修掉线上 500 (`140207b`)
- **ai**: 题型配比按总和归一化（兼容百分比）+ 删掉死提示词常量 (`8c5f61c`)
- **db**: V2.2.1 不再依赖 is_anonymous 的列位置 (`6e4b346`)
- **deploy**: 修 ssh 通道挂死 + 前端产物等待的误判 (`079f521`)
- **release**: 版本三元组同步到 2.2.6 + 结构校验进 CI（原来发布包根本打不出来） (`4c266e0`)
- **deploy**: 堵掉升级路径上 5 处会让别人踩坑的哑失败 (`6126254`)
- **审计**: 清理被安全下限拒绝时返回 400 + 原因，而不是 500 (`e3a5222`)
- **前端**: 修掉两处「useForm 实例未挂载」的表单时序问题 (`f31dd51`)
- **导出**: ExcelExporter 流入口不再静默返回空字节 + PDF 字形兜底覆盖所有 showText (`3e236ae`)
- **答题**: 修复答题页 React #310 白屏（hook 写在提前返回之后） (`3b18fd7`)
- **deploy**: 4b 步改用绝对路径重启 web + 补 MCP 冒烟脚本 (`b2f6766`)
- **deploy**: nginx 显式转发 /mcp (`c6a4095`)
- **deploy**: 前端就绪判定改用 reset 前的日志基线 + 运行时镜像自动重建 (`815f841`)
- **runtime**: 本地实机启动暴露的两处致命回归 + 部署链路切到 JDK 25 (`120dbd4`)
- **preview**: 设计器预览答题页不再被发布状态卡住 (`75076e7`)
- **deploy**: Resolve-AnyPython 被嵌进了 Resolve-SmokePython 体内，移到顶层 (`8f4cff5`)
- **deploy**: 堵住「加了迁移却忘改 VERSION → 迁移被静默跳过」的坑 (`2a98d85`)
- **build**: processResources 把 VERSION 纳入输入，只改版本号时也能重新展开 @projectVersion@ (`4d9f1e4`)

### 重构

- **前端**: 清掉 antd 6 全部弃用 API（159 处）+ react-router 升 7 (`fb585ee`)

### 文档

- 题库导出 sheet 名契约 (`b711c48`)
- 同步导出闭环、老师趋势、确认单及格线与 MCP 导出范围 (`8645fb5`)
- 校准全部模块页并清理过期描述（docs:audit 通过） (`e9070b1`)
- **ai**: 补齐合并后的导航与 AI 能力说明，并把 MCP 引导挂到「系统与更新」 (`cbde3de`)
- 清理过期内部文档，README 全面改指文档站，新增 QUICKSTART (`9e0715a`)
- 升级检查清单 + README 技术栈对齐现状 (`f0818c3`)
- 删除已交付的《AI 与产品化实施计划》，能力改由模块页记录 (`3ee2e8b`)
- **答题**: 记录「hook 不能写在提前返回之后」的坑 (`0d3258e`)
- 计划文档标记 P4/P5 完成并补充已上线能力 (`eb2af85`)
- 全仓收尾 Java 25 迁移的文档与开发镜像（devbox / 计划文档） (`c7f0099`)
- AI 与产品化实施计划（P1~P5 交接文档） (`5f76ee9`)

### 构建

- **deps**: 声明 esbuild（Vite 8 起不再是传递依赖），修复 CI 前端规则测试 (`5187cdf`)
- **deps**: 前端大版本升级 React 19 / antd 6 / Vite 8 / tiptap 3 (`68832d7`)
- **deps**: fastexcel 0.12.13 / fastexcel-reader 0.12.3 -> 0.20.2 (`755e903`)
- **deps**: poi-ooxml 5.2.5 -> 6.0.0 (`3745bfb`)
- **deps**: pdfbox 2.0.30 -> 3.0.8 (`e3a655a`)
- **deps**: jjwt 0.11.2 -> 0.13.0 (`7536963`)
- **runtime**: 全量迁移到 Java 25 + Spring Boot 4.1.2（Jakarta / Jackson 3 / Security 7） (`0cca9a4`)

### 测试

- **压测**: 加生产压测脚本 scripts/dev/loadtest.mjs (`1735ce8`)
- **审计**: 补审计清理的接口级冒烟脚本 (`c64db1e`)

### 其他

- **nas**: 移除临时验收脚本 (`c2364a2`)
- **nas**: 演示数据自检脚本按 total-submitted 口径打印未交人数 (`3668e43`)
- **db**: schema.json 登记 2.3.0（无结构变化） (`aa6974c`)
- **release**: 2.3.0 (`9a47a82`)
- AGENTS.md 忽略规则覆盖任意层级（它从始至终就不入库） (`83b21f8`)
- **docker**: 根 .dockerignore 补上 .env，避免构建上下文带上真实密钥 (`73652cd`)
- 清掉误提交的 application.properties（DatabaseInitHelper 在工作目录生成的） (`0799a06`)
- **ui**: 精简设置页说明文案，去掉实现细节 (`4ed5a2c`)
## v2.2.6 (2026-11-17)

### 新功能

- **审计**: 操作日志自动保留清理（V2.2.6） (`c3d0393`)
- **mcp**: MCP Server（手写 JSON-RPC）+ 令牌体系 + 写操作幂等（P5） (`6870f4b`)
- **mcp**: MCP/API 令牌与写操作幂等的数据层（V2.2.5） (`0f3e1d9`)
- **ai**: AI 内核 + 出卷/改题/批改建议/学情总结（P4） (`dace11a`)
- **审计**: 高危动作记录改前/改后 + 答卷批改时间线（P3） (`c87c9b1`)
- **公告**: 通知公告中心 + 顶栏未读铃铛 + 检查更新整合（P2） (`e2e803c`)
- **db**: 通知公告与审计细化的数据层（V2.2.2 / V2.2.3） (`4831660`)
- **教学**: 班级资源面板支持点试卷名打开「试卷速览」抽屉 (`e765d57`)
- 签名题/无障碍/人工批改/答卷 PDF 导出/答题人姓名 (`85b646a`)

### 修复

- **审计**: 清理被安全下限拒绝时返回 400 + 原因，而不是 500 (`e3a5222`)
- **前端**: 修掉两处「useForm 实例未挂载」的表单时序问题 (`f31dd51`)
- **导出**: ExcelExporter 流入口不再静默返回空字节 + PDF 字形兜底覆盖所有 showText (`3e236ae`)
- **答题**: 修复答题页 React #310 白屏（hook 写在提前返回之后） (`3b18fd7`)
- **deploy**: 4b 步改用绝对路径重启 web + 补 MCP 冒烟脚本 (`b2f6766`)
- **deploy**: nginx 显式转发 /mcp (`c6a4095`)
- **deploy**: 前端就绪判定改用 reset 前的日志基线 + 运行时镜像自动重建 (`815f841`)
- **runtime**: 本地实机启动暴露的两处致命回归 + 部署链路切到 JDK 25 (`120dbd4`)
- **preview**: 设计器预览答题页不再被发布状态卡住 (`75076e7`)
- **deploy**: Resolve-AnyPython 被嵌进了 Resolve-SmokePython 体内，移到顶层 (`8f4cff5`)
- **deploy**: 堵住「加了迁移却忘改 VERSION → 迁移被静默跳过」的坑 (`2a98d85`)
- **build**: processResources 把 VERSION 纳入输入，只改版本号时也能重新展开 @projectVersion@ (`4d9f1e4`)

### 重构

- **前端**: 清掉 antd 6 全部弃用 API（159 处）+ react-router 升 7 (`fb585ee`)

### 文档

- 删除已交付的《AI 与产品化实施计划》，能力改由模块页记录 (`3ee2e8b`)
- **答题**: 记录「hook 不能写在提前返回之后」的坑 (`0d3258e`)
- 计划文档标记 P4/P5 完成并补充已上线能力 (`eb2af85`)
- 全仓收尾 Java 25 迁移的文档与开发镜像（devbox / 计划文档） (`c7f0099`)
- AI 与产品化实施计划（P1~P5 交接文档） (`5f76ee9`)

### 构建

- **deps**: 前端大版本升级 React 19 / antd 6 / Vite 8 / tiptap 3 (`68832d7`)
- **deps**: fastexcel 0.12.13 / fastexcel-reader 0.12.3 -> 0.20.2 (`755e903`)
- **deps**: poi-ooxml 5.2.5 -> 6.0.0 (`3745bfb`)
- **deps**: pdfbox 2.0.30 -> 3.0.8 (`e3a655a`)
- **deps**: jjwt 0.11.2 -> 0.13.0 (`7536963`)
- **runtime**: 全量迁移到 Java 25 + Spring Boot 4.1.2（Jakarta / Jackson 3 / Security 7） (`0cca9a4`)

### 测试

- **审计**: 补审计清理的接口级冒烟脚本 (`c64db1e`)

### 其他

- **ui**: 精简设置页说明文案，去掉实现细节 (`4ed5a2c`)
## v2.2.0 (2026-11-16)

### 新功能

- 学员注册完整闭环：全局注册总闸、教学班开放注册、注册时选择班级、待审核、通过/拒绝、拒绝后删除账号并释放手机号
- 班级模型完善：区分容器班/教学班，支持主班 + 最多 2 个兼报班；学员可在多个班之间归属，考试/题库按班级分配
- 班级专属考试链接：每个班级 × 考试生成独立 share_token，班级链接提交的匿名答卷自动归入本班，普通链接匿名单独计数
- 班级数据看板：按班级查看题型正确率、分值分布、答题人数、完成率、匿名数和平均填写时长；支持班级答卷抽屉、导出和数据分析入口
- 班级资源与学员批量操作：批量设置开放窗口/状态/扩展配置，批量启用/停用、批量转移班级、批量添加为兼报班、批量删除账号（二次确认）
- 问卷/考试设置分区：问卷默认不判分，隐藏分值、正确答案、成绩单、排名、考试控制；新增计分开关，问卷可手动开启计分
- 问卷数据概览：已开始/已提交/完成率/匿名数/平均填写时长；文本题答案聚合、选项占比继续保留
- 富文本能力：完整工具栏、字号/颜色/对齐/列表/链接、KaTeX 公式、图片上传、富文本题型、题目引用与描述富文本
- 题目收藏：考试和题库练习支持收藏题目；考试可按项目配置禁止收藏
- 图片安全与引用治理：图片魔数校验/重编码、CSP/nosniff、文件引用表与孤儿引用 GC，删除题目/项目时正确保留或清理引用
- 题库练习：练习记录按题库/练习类型归档，支持继续练习、错题本、重点标记和练习记录查看
- 题库授权收紧：题库只授予教师/用户组，学员一律通过班级资源访问；修复说明题内容无法编辑、矩阵题行列不能改
- 题目类型增强：矩阵题行列编辑、Remark 说明内容编辑、RichText 题型、题目描述支持图片
- 学习/考试可见性：学员考试列表拉全层级项目，文件夹里的班级考试不再漏显示；题库练习与错题按权限可见
- 匿名答卷：管理端可见并纳入统计，匿名成绩单通过独立结果凭证回看；数据页/报表/导出统一 includeAnonymous 口径
- 系统设置新增「检查更新」：可配置 GitHub 仓库、API 前缀、自建更新清单和检查间隔，支持立即检查；只在发现新版本时提示，不自动升级
- 部署能力：Docker 一行部署、三端一键升级、数据库结构自动探测/增量迁移、升级失败自动回滚；新增 Docker 一行升级脚本

### 富文本与安全

- TipTap 富文本编辑器接入图片、公式、题目引用和完整排版工具栏
- OWASP HTML Sanitizer 服务端消毒，图片地址白名单校验，防止脚本注入与伪造外链
- 图片上传按魔数识别并重新编码，预览响应加 nosniff/CSP，降低存储型 XSS 风险

### 移动端

- 全局移动端兜底：弹窗/表单/表格/分页/按钮/富文本工具栏适配窄屏
- 题目管理、班级成员、错题本等长列表改为移动端卡片布局，修复横向溢出与操作按钮换行

### 修复

- 登录验证码在无字体运行环境 500（补齐 AWT/fontconfig 运行时依赖）
- 线上发布选到旧 jar、前端新增依赖未安装导致白屏
- 学员看不到文件夹内班级考试、题库说明题无法编辑、矩阵题行列不可改
- 问卷属性面板残留考试分组、数据页得分列和分值分析入口
- 班级资源操作列换行、班级链接二维码空白
- RichText 公式/描述渲染、练习记录空答案兼容、班级匿名统计 Boolean 映射等兼容问题

## v2.1.0 (2026-11-14)

### 新功能

- 系统内版本检查与更新提示横幅（只提示，不执行升级） (`45af394`)
- 题库授权按教师/学员分开，名单支持批量取消；班级分配考试使用全量项目树 (`2a1d7f0`)
- 学员仅保留做题权限，练习改用单页上限20的专用题目接口 (`f87739e`)
- 概览统计改用全量项目树并增加统计项；学员题库练习首页 (`a2c7751`)
- 操作日志增加时间/动作/操作人/关键词/结果筛选与清理功能 (`02bdc20`)
- 预览改为弹窗内嵌真实答题页 (`8f8ef7c`)
- 题库批量标签难度分值、卷头自定义、预览打开答题页、Word平铺题号修复、打印空白修复 (`2d7b695`)
- 导航返回统一为历史回退、编辑器离开自动保存；题型分值增加总分/平均分/按比例分配；打印分页计入外边距 (`9bd08be`)
- 左栏题目/大纲/主题页签、批量必填、分享发布、打印版式选项 (`45128da`)
- 编辑器右栏快捷/题目页签、顶部设置统计入口、按题型批量分值弹窗 (`19e76f4`)
- 主题背景/页眉支持上传预览；打印页改用精确毫米尺寸修复 A3/A4 版式 (`24de8a2`)
- 编辑器点区域选中、设置页按题型赋分、抽题并入导入菜单、打印兼容无题组 (`fcea70f`)
- 卷内选题保留按规则抽题，题库没有的题型不再出现 (`b0afa2b`)
- 浏览式题库选题；A3 双 A4 拼版；文案统一 (`83f0c5c`)
- 卷内选题改为浏览题库搜索勾选；打印 A3 双 A4 拼版 (`dfa47b3`)
- 整套拆分模式、组卷抽屉化、卷内抽题按题型题数/分值 (`a07fbbd`)
- 导入向导嵌入新建弹窗；移除试卷集（直接创建 N 份试卷） (`e5e39e1`)
- 组卷页合并为单页，按题库过滤题型，总分分配与结构化预览 (`3eb6b79`)
- 试卷 Word 导出（POI，A4/答案页/答题卡） (`bc69088`)
- 试卷集入口、套数统计修复、组卷模块文档 (`ea13d41`)
- 组卷中心（整页三步/难度章节/多套去重/卷内选题/打印页） (`1d2a81c`)
- 试卷导入 P3（JSON 导入导出、Word 图片富题干、题库 Word 导入） (`9b6e282`)
- 试卷导入 P1/P2（Excel 章节分组、Word 整卷/批量、模板下载支持 docx） (`b17495b`)
- 试卷导入 P0（文本解析 + 统一预览向导 + 列表/编辑器/题库入口） (`5e7e4e0`)

### 修复

- 文件夹/项目协作者名单显示姓名而不是用户ID (`a92120e`)
- 学员做题权限可读取题库题目与错题数据，不再依赖编辑权限 (`cfa1049`)
- 题库列表桌面端开始练习进入练习首页 (`020fcaf`)
- 题库练习分页稳定排序，瀑布流滚到底继续加载 (`724136a`)
- 单题属性答案按选项回显、常用项前置；预览同步开窗 (`2a50785`)
- 题库练习/题目列表返回改为历史回退 (`fa2cc51`)
- 打印页防越界崩溃、增大页边距、答题卡与答案页紧凑化 (`f2c6dae`)
- 打印切换版式时旧页码索引越界 (`e5cf399`)
- 打印页改为 A4 分页 + A3 双页拼版，主题支持上传预览 (`78f8b54`)
- 亮色主题硬编码浅蓝文字改用主题变量；清理试卷集残留 (`472a284`)
- 亮色主题选中行用浅底深字，修复深蓝底深蓝字不可见 (`91ef17a`)
- 组卷预览分数取整；文档改为单页说明 (`0b81cd2`)
- 总分分配精确到目标分 (`1e11465`)
- 试卷 Word 导出直接写响应流，避免被统一响应包装 (`f1e91e9`)
- 导入下拉改为点击触发，避免只认 hover (`f2612aa`)
- 题库导入支持 Word（kind=word 走 Word 解析器） (`0f0fe03`)
- **nas**: live-reload 挂载仓库根目录，修复 VERSION 缺失导致编译失败 (`dc5d9b6`)

### 重构

- 卷头设置从编辑页移到打印页 (`38d507a`)

### 文档

- 清理对比、方案与计划类工作文档 (`24b77b2`)
- 题库授权对象拆分与班级考试候选说明 (`3b95130`)
- 学员做题权限与练习专用接口 (`09e03d0`)
- 练习分页稳定排序与瀑布流加载 (`142be98`)
- 统计口径与学员练习首页 (`4bcd3a0`)
- 日志筛选与清理接口 (`77ac8ca`)
- 题库批量设置、卷头、预览、Word 导出说明 (`e5b322f`)
- 返回/自动保存/题型分值/打印答题卡说明 (`195ad97`)
- 编辑器页签/批量必填/打印版式说明 (`bd4dc1d`)
- 打印分页与主题上传说明 (`c4d9f7e`)
- 卷内选题双页签说明 (`11e7b77`)
- 更新组卷验证标记 (`ebb5c5d`)
- 拆卷与抽屉化说明 (`ab97b93`)
- 组卷流程改为整页，清理 ComposeModal 引用 (`6aae513`)
- 组卷页单页改版验证标记 (`d90fb15`)
- 组卷模块验证标记与 A3 说明 (`b6b45f0`)
- 标记 import 模块已验证（P3） (`aa9a05e`)
- 试卷导入模块与流程文档（文本/Excel/Word/JSON） (`84b25c6`)
- 标记 import 模块已验证（P0） (`2d3bf2c`)

### 样式

- 练习首页去掉彩色图标；错题/收藏入口带 type 筛选 (`256a96b`)
- 打印分页补 a4-page 类名 (`d138a8b`)
- 组卷抽屉去掉重复标题 (`9acf465`)
## v2.0.0 (2026-11-10)

### 新功能

- **教学**: 教学管理与班级学情合并为 `/teaching`，一个入口看班级、考试/问卷与答卷
- **班级**: 班级支持分配老师（只读/可管理）、学员账号使用手机号、批量导入与模板下载
- **题库**: 题库分类与文件夹、批量移动、Excel 导入导出、导出密码与审计
- **考试**: 考试/问卷分类、文件夹、批量设置、三级授权（查看/编辑/授权）与子文件夹继承
- **权限**: 用户组与角色权限重构，班级/组织分型，老师只能管理自己范围内的数据
- **答卷**: 匿名答卷、保留期自动清理、按班级导出与学情统计
- **界面**: 考试/题库双栏树形分类、行内一级操作、紧凑表格与蓝图风格统一
- **部署**: 新增 Windows 便携包、Linux 一键安装包、Docker 运行时与 GitHub Release 自动发版

### 构建

- 版本号统一到根目录 `VERSION`，Gradle、Spring、前端与安装包均从它派生
- 新增单 jar 内嵌前端构建（`-PwithSpa`），Windows/Linux 直跑不再需要 nginx
