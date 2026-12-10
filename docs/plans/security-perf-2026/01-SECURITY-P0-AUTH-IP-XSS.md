# Phase 1：P0 安全止血执行规格（IP 伪造 / 答卷越权 / SVG XSS）

> **执行优先级**：最高（P0）。三项改造彼此独立，建议拆分为 3 个独立 PR 并行开发、逐一合入。

---

## 任务 1.1：封堵 `X-Forwarded-For` IP 伪造绕过限流与锁定

### 1. 现状与风险
- `deploy/nginx.conf`（L12-16）已通过 `set_real_ip_from` + `real_ip_recursive on` 将真实客户端 IP 还原到 `$remote_addr`，但后续 `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` 仍保留了客户端伪造的左侧头。
- `IPUtils.firstUsable()`（`server/shared/.../uitls/IPUtils.java` L45-64）**从左向右**遍历 `X-Forwarded-For` 并返回第一个非私网 IP，且不校验直连来源 `request.getRemoteAddr()` 是否为受信任代理。
- 攻击者只需附加 `X-Forwarded-For: <随机公网IP>` 即可绕过：登录失败锁定（`LoginAttemptLimiter`）、接口反爬限流（`RateLimitFilter`）、问卷每 IP 限次（`AnswerLimitGuard`），并污染审计日志。

### 2. 改动文件清单
1. `deploy/nginx.conf`
2. `server/shared/src/main/java/cn/surveyking/server/core/uitls/IPUtils.java`
3. `server/api/src/main/resources/application.yml`

### 3. 具体实现要求
1. **Nginx 侧（`deploy/nginx.conf`）**：
   - 在 `location /api/`、`location = /mcp`、`location /captcha/`、`location /files/` 四个反代块中，将：
     ```nginx
     proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
     ```
     统一修改为覆盖式写入可信还原后的 `$remote_addr`：
     ```nginx
     proxy_set_header X-Real-IP $remote_addr;
     proxy_set_header X-Forwarded-For $remote_addr;
     ```
2. **后端侧（`IPUtils.java` & `application.yml`）**：
   - 在 `application.yml` 新增可配置项（默认信任内网回环与 RFC1918 私网段，兼容 Docker / NAS 反向代理）：
     ```yaml
     sk:
       security:
         trusted-proxies: ${SK_TRUSTED_PROXIES:127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16}
     ```
   - 在 `IPUtils` 中增加 `isTrustedProxy(String remoteAddr)`（支持精确 IP 与 IPv4/IPv6 CIDR 匹配，并允许测试或启动期刷新配置列表）。
   - `getClientIpAddress(HttpServletRequest request)` 执行逻辑：
     - 取 `String remoteAddr = request.getRemoteAddr();`
     - 若 `!isTrustedProxy(remoteAddr)`，**直接返回 `remoteAddr`**（完全忽略请求头中的 `X-Forwarded-For` 和 `X-Real-IP`）。
     - 若 `isTrustedProxy(remoteAddr)`，对 `X-Forwarded-For` 按逗号拆分为数组后**从右向左（`i = parts.length - 1` 递减）**遍历：跳过非法字符串，跳过匹配 `isTrustedProxy(ip)` 的代理节点，返回**第一个非受信任代理的合法公网/客户端 IP**；若整条链均为可信代理且非空，则返回最左侧合法 IP；若 `X-Forwarded-For` 无可用值，再尝试 `X-Real-IP`，最后回退 `remoteAddr`。

### 4. 验收标准
- 直连后端端口并携带 `X-Forwarded-For: 8.8.8.8` 时，返回 `127.0.0.1`（真实连接地址）。
- 经过受信任代理 `172.18.0.1` 传入 `X-Forwarded-For: 8.8.8.8, 114.114.114.114` 时，返回 `114.114.114.114`（最右侧第一个非可信代理 IP）。

---

## 任务 1.2：答卷归属 Cookie 签名化与非匿名答卷强隔离

### 1. 现状与风险
- `AnswerLookup.assertAnswerOwnership()`（`server/rdbms/.../impl/AnswerLookup.java` L68-88）在当前登录 `userId` 与 `answerView.getCreateBy()` 不一致时，会继续检查 `COOKIE_RANDOM_PROJECT_PREFIX + projectId` 与 `COOKIE_RESULT_PREFIX + projectId`。
- 这两个 Cookie 当前存储的是**明文 `answerId`**，无任何防篡改签名，且未判断答卷是否为匿名答卷。
- 攻击者获知任意 `answerId` 后，伪造对应 Cookie 即可越权读取他人成绩单/答卷（`loadExamResult`），或在开启允许修改/暂存时篡改他人答卷。

### 2. 改动文件清单
1. 新增：`server/shared/src/main/java/cn/surveyking/server/core/security/CookieSigner.java`
2. 修改：`server/shared/src/main/java/cn/surveyking/server/core/security/JwtTokenUtil.java`（提供派生签名密钥方法）
3. 修改：`server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerLookup.java`
4. 修改：`server/rdbms/src/main/java/cn/surveyking/server/impl/PublicAnswerSubmitter.java`
5. 全仓检索并同步：`COOKIE_RANDOM_PROJECT_PREFIX`、`COOKIE_RESULT_PREFIX` 的全部读写处（如 `RandomSurveyProcessor.java`、`PublicQueryService.java`、`SurveyServiceImpl.java` 等）。

### 3. 具体实现要求
1. **实现 `CookieSigner` 组件**：
   - 使用 `JwtTokenUtil` 初始化后的服务端密钥，通过 `HMAC-SHA256("sk-cookie-signer-v1", jwtSecretBytes)` 派生专用子密钥（与 JWT 签名做域分离）。
   - 提供两个核心方法：
     - `String sign(String purpose, String scopeId, String payload)`：计算 `mac = HmacSHA256(purpose + "|" + scopeId + "|" + payload)`，返回 `payload + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(mac)`。
     - `Optional<String> verify(String purpose, String scopeId, String signedValue)`：按最后一个 `.` 拆分 `payload` 与 `sig`，重新计算预期签名，使用 `MessageDigest.isEqual(expected, actual)` 常量时间校验，通过则返回 `Optional.of(payload)`，否则返回 `Optional.empty()`。
2. **统一 Cookie 读写（`PublicAnswerSubmitter.java` 及相关读写点）**：
   - 写入 `COOKIE_RESULT_PREFIX + projectId` 时：`cookieSigner.sign("result", projectId, answerView.getId())`。
   - 写入 `COOKIE_RANDOM_PROJECT_PREFIX + projectId` 时：`cookieSigner.sign("random", projectId, answerId)`。
   - 所有 Cookie 写入统一使用 `ResponseCookie` 并设置 `.path("/").httpOnly(true).sameSite("Lax").secure(authenticationCookieService.isSecure(request))`。
   - 读取时必须调用 `cookieSigner.verify(...)` 解出原始 `answerId`；验签失败视为不存在，并调用 `expireCookie` 清理脏 Cookie。
3. **收紧 `AnswerLookup.assertAnswerOwnership()`（L68-88）**：
   - **分支 A（实名/登录答卷：`StringUtils.isNotBlank(answerView.getCreateBy())`）**：
     - 仅当 `Objects.equals(SecurityContextUtils.getUserId(), answerView.getCreateBy())` 时放行；**严禁**进入任何 Cookie 回退分支，不匹配直接抛出 `AccessDeniedException("无权访问该答卷")`。
   - **分支 B（匿名答卷：`StringUtils.isBlank(answerView.getCreateBy())`）**：
     - 优先检查 `sk-anon`：若 `anonymousIdentityService.currentSubjectId()` 非空且 `Objects.equals(subjectId, answerView.getAnonymousSubjectId())`，放行；
     - 其次检查签名 Cookie：依次用 `cookieSigner.verify("random", projectId, ...)` 和 `cookieSigner.verify("result", projectId, ...)` 解出 `verifiedAnswerId`，仅当 `Objects.equals(verifiedAnswerId, answerView.getId())` 时放行；
     - 其余情况全部抛出 `AccessDeniedException("无权访问该答卷")`。

### 4. 验收标准
- 伪造未签名 Cookie `sk-result-{projectId}={answerId}` 或篡改签名任意 1 个字符，访问 `/api/public/loadExamResult` 均返回 `403`。
- 登录用户的 `answerId` 即使被他人拿到，匿名或另一登录用户携带任意 Cookie 均无法读取。
- 匿名用户正常提交问卷后刷新结果页、随机问卷断点续答均正常。

---

## 任务 1.3：阻断 Inline SVG 同源 XSS 并补齐预览接口 CSP 沙箱

### 1. 现状与风险
- `FileServiceImpl.SAFE_INLINE_EXTENSIONS`（L102-105）包含 `"svg"`，且 `EXTRA_MEDIA_TYPES` 映射为 `image/svg+xml`。
- `/api/public/preview/{attachmentId}`（`SurveyApi.java` L111-119）以 `inline` 方式直接在主站同源下输出 SVG，且未设置 `Content-Security-Policy` 响应头，恶意 SVG 内嵌 `<script>` / `onload` 可直接调用同源管理接口。

### 2. 改动文件清单
1. `server/rdbms/src/main/java/cn/surveyking/server/impl/FileServiceImpl.java`
2. `server/api/src/main/java/cn/surveyking/server/api/SurveyApi.java`
3. `server/api/src/main/java/cn/surveyking/server/api/FileApi.java`

### 3. 具体实现要求
1. **`FileServiceImpl.java`**：
   - 从 `SAFE_INLINE_EXTENSIONS` 中**移除 `"svg"`**（确认集合中也不含 `html`、`htm`、`xml`、`xhtml`、`swf`）。
   - 在 `loadPublicFile` / `loadFile` / `loadUserFile` 构造 `ResponseEntity` 时增加强制降级防线：
     - 若文件后缀不在 `SAFE_INLINE_EXTENSIONS` 中，无论请求参数 `dispositionType` 为何值，强制使用 `Content-Disposition: attachment`，并将 `Content-Type` 设为 `application/octet-stream`。
   - 所有文件流响应统一添加响应头：
     - `X-Content-Type-Options: nosniff`
     - 若为 `inline` 响应，附加严格沙箱头：`Content-Security-Policy: default-src 'none'; img-src 'self' data:; media-src 'self'; object-src 'self'; sandbox`（注意：PDF 在部分浏览器内联预览需要 `object-src 'self'` 且不能加 `sandbox` 阻止插件，可对 `pdf` 单独使用 `default-src 'none'; object-src 'self'; frame-ancestors 'self'`，对其余所有 `inline` 类型使用 `default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'none'; script-src 'none'; sandbox`）。
2. **`SurveyApi.java`（L111-119）与 `FileApi.java`（L44-49）**：
   - 确保响应头不被上层覆盖，`X-Content-Type-Options: nosniff` 始终存在。

### 4. 验收标准
- 上传包含 `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(document.domain)">` 的文件后访问 `/api/public/preview/{id}`：
  - HTTP 响应包含 `Content-Disposition: attachment`、`Content-Type: application/octet-stream`、`X-Content-Type-Options: nosniff`。
- 普通 `png` / `jpg` / `pdf` 题目配图与资料预览功能保持正常。
