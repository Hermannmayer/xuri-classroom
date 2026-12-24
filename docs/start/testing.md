---
title: "检查与测试"
description: "统一本地/CI/发版门禁、前端纯逻辑单测、后端单测与 ArchUnit、MySQL 迁移幂等校验及 API 冒烟"
---

# 检查与测试

> 聚焦权限、安全边界、核心判分/交卷不变量、Schema 迁移与架构守卫；所有默认单测必须零 Spring 上下文、零外网、秒级完成。

## 一键统一验证（推荐）

本地、CI 与 Release 使用同一套口径：

~~~powershell
pwsh scripts/verify.ps1 -Mode fast     # 快速：Schema 契约 + .ps1 BOM + 前端门禁
pwsh scripts/verify.ps1 -Mode full     # 全量：再加后端 4 模块单测（含 ArchUnit）与 docs:check
pwsh scripts/verify.ps1 -Mode release  # 发版：再加 release.py check --tag 与前端生产构建
~~~

Linux / macOS 使用 `bash scripts/verify.sh [fast|full|release]`。

## 启用持久化 Git Hooks

~~~powershell
pwsh scripts/release/install-hooks.ps1
~~~

启用后 `core.hooksPath` 指向 `.githooks/`：
- `pre-commit`：开源防泄露扫描 + Windows `.ps1` UTF-8 BOM 校验 + `VERSION` 与 `client/package.json` 同步；
- `pre-push`：按变更路径自动执行前端门禁 / Schema 契约 / 文档检查 / 发版标签校验。

## 前端

~~~bash
cd client
npm run check        # tsc --noEmit + check:arch（含静态 Modal 检查）+ check:i18n + npm test
npm test             # esbuild + node:test（Node 20+ 兼容，零额外测试依赖）
npm run build        # 生产构建
~~~

## 后端

~~~bash
cd server
./gradlew :api:compileJava
./gradlew :shared:test :rdbms:test :api:test :ai:test --no-daemon
./gradlew :api:bootJar -x test
~~~

运行测试与构建需要 JDK 25；如果 `java` 不在 PATH，请显式设置 `JAVA_HOME` 并把 `$JAVA_HOME/bin` 加入 PATH。

真实 MySQL 全量建库与迁移双遍幂等校验（默认跳过，按需或由 CI 在迁移文件变更时触发）：

~~~bash
cd server
TEST_DB_URL="jdbc:mysql://127.0.0.1:3306/xuri_test?useSSL=false&allowPublicKeyRetrieval=true" \
  TEST_DB_USER=root TEST_DB_PASSWORD=root \
  ./gradlew :rdbms:test -PwithDb --tests "cn.surveyking.server.schema.SchemaMigrationMysqlIT"
~~~

## 文档

~~~bash
npm run docs:gen -- --check
npm run docs:check
npm run docs:check -- --docs-only
npm run docs:build
~~~

## 本地/发版 API 冒烟

~~~bash
python scripts/dev/smoke-api.py --base http://127.0.0.1:7007 --skip-write
~~~

只读模式验证 `/api/system`、`/api/system/version` 与未登录访问 `/api/currentUser` 被拒绝；传入 `--username` 与 `--password` 可校验登录及核心列表接口。

## 架构边界自动化检查

- **前端边界守卫**：`client/scripts/check-boundaries.mjs`（随 `npm run check` / `npm run check:arch` 自动执行），校验零反向依赖、零跨页互引、零废弃扩展引用与零静态 `Modal.*` / `message` / `notification` 调用。
- **后端边界守卫**：
  - `server/api/src/test/java/cn/surveyking/server/api/ArchitectureTest.java`（ArchUnit 字节码级，默认随 `:api:test` 运行，校验 `api`/`mcp` 禁止依赖 `mapper`、`impl` 禁止依赖 `api`、`service` 禁止依赖 `impl`）。
  - `server/api/src/test/java/cn/surveyking/server/ArchitectureGuardTest.java`（源码级，校验 `rdbms/impl` 禁止 `@Lazy`、开源代码禁止引用私有/演示标记）。
