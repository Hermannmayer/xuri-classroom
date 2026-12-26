---
id: module-auth
title: 登录与账号
status: current
keywords:
  - 登录
  - 注册
  - 账号
  - RSA
  - sk-token
  - 会话
source_globs:
  - client/src/pages/user/**
  - client/src/pages/account/**
  - client/src/pages/setup/**
  - client/src/api/index.ts
  - client/src/api/oauth.ts
  - server/api/src/main/java/cn/surveyking/server/api/UserApi.java
  - server/api/src/main/java/cn/surveyking/server/api/OAuthApi.java
  - server/api/src/main/java/cn/surveyking/server/api/SetupApi.java
  - server/api/src/main/java/cn/surveyking/server/api/LocalAdminResetApi.java
  - server/shared/src/main/java/cn/surveyking/server/service/SetupService.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/SetupServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/UserServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/UserAuthService.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/UserPermissionGuard.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/UserDeptMembershipService.java
  - server/api/src/main/java/cn/surveyking/server/api/CaptchaApi.java
  - server/shared/src/main/java/cn/surveyking/server/core/config/CaptchaConfig.java
  - server/shared/src/main/java/cn/surveyking/server/core/config/CaptchaProperties.java
  - client/src/components/LoginCaptcha.tsx
  - client/src/components/WechatQrModal.tsx
  - client/src/pages/system/OAuthSettingPanel.tsx
  - client/src/pages/system/oauthGuides.ts
entrypoints:
  - client/src/pages/user/Login.tsx
  - client/src/pages/user/Register.tsx
  - client/src/pages/account/Settings.tsx
  - server/api/src/main/java/cn/surveyking/server/api/UserApi.java
apis:
  - POST /api/public/login
  - POST /api/public/logout
  - POST /api/public/register
  - GET /api/public/registerOptions
  - GET /api/public/registerClasses
  - GET /api/currentUser
  - POST /api/system/user/update
  - GET /api/public/setup/status
  - POST /api/public/setup/init
  - POST /api/system/local-reset-admin
  - GET /api/oauth/bindings
  - POST /api/oauth/bind/{provider}/start
  - DELETE /api/oauth/bindings/{bindingId}
tables:
  - t_user
  - t_account
tests:
  - client:npm run check
  - scripts/dev/smoke-api.py
last_verified: 2026-12-26
verified_against: e8fdaf3e2f16dc9e179019a8063912f0316dd431
---

# 登录与账号

## 30 秒摘要

登录走 RSA + HttpOnly Cookie：前端先从 `GET /api/system` 取公钥，加密密码后 `POST /api/public/login`，后端返回 `sk-token` Cookie。之后所有请求自动带 Cookie；`GET /api/currentUser` 返回用户资料与 `authorityList`。账号设置只改本人资料/密码/界面偏好，不涉及角色管理。

学员自助注册是另一条链路：登录页先问 `GET /api/public/registerOptions`，只有「全局总闸开 + 至少一个教学班开放注册」才显示「注册」；注册时必须选一个开放注册的教学班，**手机号就是登录账号**，提交后落 `status=0` 的待审核学员，班主任/管理员审核通过才能登录。

## 什么时候看这篇

- 登录失败、Cookie 不生效、401 循环。
- 要改登录页/注册页/账号设置。
- 要加 OAuth 或第三方登录。
- 要改密码校验、账号状态、JWT 过期时间。

## 代码地图

| 层 | 入口 | 说明 |
|---|---|---|
| 登录页 | `client/src/pages/user/Login.tsx` | 用户名（或手机号）/密码，RSA 加密；「注册」链接按 `/api/public/registerOptions` 的 `enabled` 显示 |
| 注册页 | `client/src/pages/user/Register.tsx` | 选开放注册的教学班 + 手机号/姓名/密码；提交后显示待审核回执，不自动跳登录 |
| 账号设置 | `client/src/pages/account/Settings.tsx` | 资料、密码、第三方账号绑定（微信/企微/钉钉/QQ/飞书） |
| 第三方配置 | `client/src/pages/system/OAuthSettingPanel.tsx` | 管理员配置微信/企微/钉钉/QQ/飞书 OAuth 凭证与回调地址 |
| 微信扫码弹窗 | `client/src/components/WechatQrModal.tsx` | PC 端动态加载 `wxLogin.js` 渲染微信扫码登录/绑定 |
| 前端 API | `client/src/api/index.ts` | `login` / `logout` / `getCurrentUser` |
| 请求层 | `client/src/api/request.ts` | 401 统一跳登录 |
| 登录接口 | `server/api/.../UserApi.java` | `/public/login`、`/currentUser` |
| 账号服务 | `server/rdbms/.../UserAuthService.java` | `loadUserByUsername` / `buildUserInfo`（原 `loadUserById` 方法体）、账号状态、密码 |
| 数据表 | `t_user`、`t_account` | 用户资料、登录方式/密码哈希 |

## 关键流程

1. `GET /api/system` 取 `publicKey`（RSA，后端重启可能变化）。
2. 前端用 `jsencrypt` 以 PKCS#1 v1.5 加密明文密码。
3. `POST /api/public/login { username, password }`。
4. 后端校验账号状态、组有效期、密码哈希；成功写 `Set-Cookie: sk-token=...; HttpOnly; SameSite=Lax`。
5. 前端跳转 `/home`；`RequirePerm` / 页面调用 `loadAuthorities()` 取 `/api/currentUser`。
6. 退出 `POST /api/public/logout` 清 Cookie。
7. 注册（学员自助，可选）：`/user/register` 并发拉 `GET /api/system` 与 `GET /api/public/registerOptions`（返回 `globalEnabled` / `enabled` / `reason` / `classes`）；班级下拉只列 `dept_type=class`、`class_kind=teaching` 且 `allow_register=1` 的班。提交 `POST /api/public/register { deptId, username, phone, name, password }`，`username` 强制等于 11 位手机号，密码明文提交（依赖 HTTPS）。后端校验全局开关、班级是否教学班且已开放注册、手机号格式/唯一性、强密码后建 `status=0` 的学员（`userType=student`，角色取 `registerInfo.roles`，没配时兜底内置 student/xueyuan）；审核通过前登录一律失败。审核流程见[登录与会话流程](../flows/login-auth.md)第 9 步。

## 修改指南

### 改登录字段/校验

1. 前端 `Login.tsx` 与 `api/index.ts` 的 `LoginRequest`。
2. 后端 `UserApi#login`、`AuthRequest`、`UserAuthService#loadUserByUsername`。
3. 同步 `t_account` 的 `auth_account` / `auth_secret` / `auth_type`。
4. 跑登录冒烟；确认 Cookie 的 `HttpOnly`/`SameSite` 没被改掉。

### 改账号设置

1. `Settings.tsx` 表单字段。
2. `UserApi#updateUser`（`user:update`）与 `UserServiceImpl#updateUserProfile`。
3. 改密码必须校验原密码；改状态/角色不在这个入口。

### 加 OAuth

- 后端 `OAuthApi` + `OAuthServiceImpl`；前端 `pages/user` 增加回调入口。
- 不要把第三方 secret 写进文档或前端。
- 企业微信走 `auth/getuserinfo`，飞书走 `authen/v1/oidc/access_token`；企微/飞书应用 Token 按凭证哈希缓存、提前 5 分钟过期，遇到 40014/42001（企微）或 99991663/99991664（飞书）时清缓存重试一次。
- 钉钉回调同时接受 `code` 与 `authCode`；系统设置的保存前检查会对已启用的企微/飞书做真实凭证探活。
- 微信内置浏览器只显示公众号登录，其他浏览器只显示开放平台扫码登录。

## 权限与数据范围

| 动作 | 权限 | 说明 |
|---|---|---|
| 登录/登出 | 公开 | 不需要权限 |
| 读当前用户 | 登录 | `isAuthenticated()` |
| 改本人资料/密码 | `user:update` | 只能改自己 |
| 管理他人账号 | `system:user:*` | 在用户管理，不在本模块 |

## 坑与已知限制

- **验证码的 HTTP 层是本仓库自己写的**：`spring-boot-starter-captcha` 的控制器是 `javax.servlet` 写的，
  且它的 `spring.factories` 在 Spring Boot 3+ 不再被读取；迁到 Jakarta 后只保留零 servlet 依赖的
  `com.anji-plus:captcha` 核心包，由 `CaptchaApi` + `CaptchaConfig` 接管（22 个 `aj.captcha.*` 配置键
  与前端 `LoginCaptcha.tsx` 的 AES 契约逐字对齐）。改验证码时**不要**把 starter 依赖加回来。
- **验证码异常不再原样透传**：aj-captcha 返回 9999 /「服务出了点问题」（典型是运行时缺 AWT 字体）时，
  `UserAuthService#validateCaptcha` 与 `LoginCaptcha` 的 `friendlyMessage` 都统一成「验证码服务暂时不可用，请稍后重试」；
  排查看后端 `验证码校验异常` 日志与运行时镜像的字体依赖（见 flows/login-auth.md 的坑）。
- **注册不再回退组织树根**：`UserServiceImpl#register` 只认请求里的 `deptId`，且该节点必须是 `dept_type=class`、
  `class_kind=teaching`、`allow_register=1`；没选班 / 班没开放注册直接 400。`registerInfo.deptId` 已经不再参与注册，
  `registerInfo` 为空时按「全局注册开启」处理。
- **登录失败的"地址"维度依赖 `IPUtils`**：`LoginAttemptLimiter` 的 key 是 `用户名|客户端地址`，地址必须走 `IPUtils.getClientIpAddress`（XFF 最左公网地址优先）。用 `getRemoteAddr()` 会在 nginx 后面拿到 docker 网关（172.19.0.1），把「同一账号 + 同一地址」的失败计数退化成「全站按账号锁定」——任何人都能用错密码把 admin 锁 10 分钟。
- **首次部署初始化向导（`/setup`）**：`Login.tsx` 启动时探测 `GET /api/public/setup/status`，未初始化站点自动跳转 `/setup`。`SetupWizard.tsx` 使用系统 RSA 公钥加密新管理员密码，同步设置站点名称、简介、公开注册开关与滑块开关；后端 `SystemServiceImpl#mergeSysInfo` 持久化 `setupCompleted=true`，`SetupServiceImpl#init` 校验失败抛出 `ValidationException` 返回 400。
- **个人中心改密与头像**：`Settings.tsx` 与后端 `UserAdminService#STRONG_PASSWORD_PATTERN` 对齐为 8–32 位字符，保存资料后通过 `notifyAuthChanged()` 原地刷新而不整页重载，底部提供退出登录入口；新增 `POST /api/user/avatar`（`@PreAuthorize("isAuthenticated()")`）支持所有已登录师生上传头像。
- 密码必须 RSA 加密；发明文一定报账号或密码错误。
- 后端重启后 RSA 公钥可能变化，登录页要重新取 `/api/system`。
- `sk-token` 是 HttpOnly，JS 读不到；调试看 Network/Set-Cookie，不要 `document.cookie`。
- 组有效期过期会登录失败，错误信息可能被统一成账号/密码错误；排查看后端日志和组配置。
- `loadUserById` 有 `userCache`；改账号/角色后要确保缓存失效。

## 验证

~~~bash
cd client && npm run check
python scripts/dev/smoke-api.py --skip-write
~~~

手工：错误密码、正确密码、退出、刷新、过期 Cookie、禁用账号各走一遍；注册再走一遍「没有班级开放注册 → 登录页无入口」「开放一个班 → 注册成功但审核前登录失败」。

## 相关文档

- [登录与会话流程](../flows/login-auth.md)
- [权限与角色](./permissions.md)
- [本地开发环境](../start/dev-setup.md)
