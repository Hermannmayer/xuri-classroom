---
title: "检查与测试"
description: "前端类型检查、构建、关键不变量测试、后端编译与线上冒烟"
---

# 检查与测试

> 只保留权限、Schema 迁移、数据范围、审计等关键不变量测试；不要新增测试。

## 改动前

~~~bash
npm run docs:where -- "关键词"
npm run docs:impact
~~~

## 前端

~~~bash
cd client
npm run check        # 类型检查，提交前必须过
npm run build        # 生产构建
~~~

## 后端

~~~bash
cd server
./gradlew :api:compileJava
./gradlew :shared:test :rdbms:test :api:test
./gradlew :api:bootJar -x test
~~~

运行测试与构建需要 JDK 25；如果 `java` 不在 PATH，请显式设置 `JAVA_HOME` 并把 `$JAVA_HOME/bin` 加入 PATH。不要跳过编译直接发布。

## 文档

~~~bash
npm run docs:gen -- --check
npm run docs:check
npm run docs:build
~~~

## 本地/发版冒烟

~~~bash
python scripts/nas/smoke-test.py --base http://localhost:5173
python scripts/nas/smoke-test.py --base http://localhost:7007
~~~

冒烟覆盖：前端首页、静态资源、系统信息、admin 登录、试卷列表。NAS 仅运行正式发行版，日常改动不发 NAS。

## 验收顺序

1. 改动的模块页已更新（last_verified / verified_against）。
2. docs:gen -- --check、docs:check、docs:build 通过。
3. 前端 npm run check、后端编译与单测通过。
4. 本地验证/冒烟通过（NAS 仅运行正式发行版，日常改动不发 NAS）；涉及权限/数据的改动，用对应角色实际点一遍。

## 架构边界自动化检查

- **前端边界守卫**：在 `client/` 下运行 `npm run check:arch`，校验零反向依赖（`components/`/`layout/`/`features/` → `pages/`）、零跨页互引及零废弃扩展引用。
- **后端边界守卫**：`server/api/src/test/java/cn/surveyking/server/ArchitectureGuardTest.java` 随 `./gradlew test` 自动校验 Controller 禁止直连 Mapper、`rdbms/impl` 禁止 `@Lazy`、开源包禁止出现商业/演示耦合。
