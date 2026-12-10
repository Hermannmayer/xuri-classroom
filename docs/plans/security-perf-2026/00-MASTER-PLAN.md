# 旭日云课堂 · 2026 性能与安全治理总控蓝图

## 1. 背景与目标

本规划基于对 `xuri-classroom`（Spring Boot 4.1.2 / Java 25 + React 19 / Vite 8 + MySQL 8 + Nginx）的全仓审计结果制定，旨在分阶段消除：
- **3 项 P0 高危安全漏洞**：`X-Forwarded-For` IP 伪造绕过限流与锁定、未签名答卷 Cookie 导致的 IDOR 越权读写、Inline SVG 同源渲染存储型 XSS。
- **4 项 P1 中危安全隐患**：Excel 导出公式注入、匿名未绑定附件 2 小时越权窗口、问卷密码 Cookie 无盐哈希与 `enableUpdate` 跳过限次逻辑、安全响应头与关键接口限流盲区。
- **2 项 P0 性能瓶颈**：`ReportServiceImpl` 全量加载答卷 JSON 进 JVM 堆内存、`InMemoryRateLimiter` 高基数同步全表清理锁风暴。
- **3 项 P1/P2 性能问题**：JWT 每次请求重复解析两次且重复构建 `JwtParser`、导出线程池无界队列与 `ExcelExporter` 行号/ThreadLocal 缺陷、前端大问卷瀑布流全量重渲染与首屏分包冗余。

---

## 2. 生产运行约束（必须遵守）

1. **硬件与内存红线（参照 `docs/decisions/ADR-0004-virtual-threads.md`）**：
   - 主生产节点为 **4 核 / 约 6.8GB 内存 NAS**（同机运行 MySQL 8 + Nginx + 应用容器）。
   - 严禁引入无界内存队列、全表一次性 `selectList` 大对象加载或无上限本地缓存。
2. **Java 25 虚拟线程约束**：
   - 生产默认开启虚拟线程（`SK_VIRTUAL_THREADS=true`）。
   - 禁止在 `synchronized` 同步块内执行网络 I/O、数据库查询或大规模集合遍历，避免 Pinning 平台线程。
   - 保留 `SecurityContextHolder.MODE_INHERITABLETHREADLOCAL`，任何新建异步任务必须显式传递 `userId` 与 `Locale`。
3. **向后兼容与数据库规范**：
   - 保持现有公开答题链接、已有 JWT Cookie 登录态、已有 `sk-anon` 匿名主体与历史答卷数据兼容。
   - 数据库结构变更统一使用 Flyway 增量脚本，当前最新迁移为 `V2.7.0__repo_tag_dict.sql`，本次新增迁移编号从 `V2.8.1__...` 起递增。

---

## 3. 分期实施路线与 PR 拆分

| 阶段 | 执行文档 | 核心交付内容 | 建议 PR 拆分 | 前置依赖 |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 1（P0 安全止血）** | `01-SECURITY-P0-AUTH-IP-XSS.md` | 1.1 IP 伪造封堵<br>1.2 答卷 Cookie 签名与越权隔离<br>1.3 SVG 内联 XSS 阻断与预览 CSP | 3 个独立 PR（可并行） | 无 |
| **Phase 2（后端性能 P0/P1）** | `03-PERFORMANCE-BACKEND.md` | 3.1 报表流式/投影聚合 + 短 TTL 缓存<br>3.2 Caffeine 限流桶<br>3.3 JWT 单次解析与预编译<br>3.4 导出池/管道/`ExcelExporter` 修复 | 2~3 个 PR | 无 |
| **Phase 3（P1 安全加固）** | `02-SECURITY-P1-HARDENING.md` | 2.1 Excel 公式注入转义<br>2.2 匿名未绑定附件归属绑定<br>2.3 密码 Cookie HMAC 与限次闭环<br>2.4 安全响应头与限流补盲 | 2~3 个 PR | Phase 1（复用 `IPUtils` 与 `CookieSigner`） |
| **Phase 4（前端性能 P2）** | `04-PERFORMANCE-FRONTEND.md` | 4.1 `RichTextContent` memo 缓存<br>4.2 `SchemaRenderer` 单题隔离渲染<br>4.3 Vite 分包清理与首屏瘦身 | 1~2 个 PR | 无（可与 Phase 2/3 并行） |
| **Phase 5（回归与验收）** | `05-VERIFICATION-CHECKLIST.md` | 自动化单测、渗透回归、Staging 压测与灰度发布 | 合入前逐项核验 | Phase 1~4 |

---

## 4. 文档索引

- `01-SECURITY-P0-AUTH-IP-XSS.md` — P0 高危安全漏洞详细改造规格
- `02-SECURITY-P1-HARDENING.md` — P1 纵深安全加固详细改造规格
- `03-PERFORMANCE-BACKEND.md` — 后端吞吐、内存与数据库性能优化规格
- `04-PERFORMANCE-FRONTEND.md` — 前端大问卷渲染与构建分包优化规格
- `05-VERIFICATION-CHECKLIST.md` — 单元测试清单、安全/性能回归用例与回滚预案
