# Phase 3：P1 纵深安全加固执行规格

> **前置依赖**：任务 2.3 依赖 Phase 1 任务 1.2 提供的 `CookieSigner`；任务 2.4 依赖任务 1.1 修复后的 `IPUtils`。

---

## 任务 2.1：Excel 导出公式注入（Spreadsheet / CSV Injection）防护

### 1. 现状与风险
- `ExcelExporter.createRow()`（`server/shared/.../uitls/ExcelExporter.java` L87-92）直接将答卷开放题字符串写入单元格 `sheet.value(r, c, (String) value)`，未过滤 `=`、`+`、`-`、`@`、`\t`、`\r` 前缀。
- 管理员下载答卷 Excel 并用 Excel / WPS 打开时，恶意外链公式（如 `=HYPERLINK(...)`、`=CMD|...`）可能被触发执行或窃取数据。

### 2. 改动文件清单
1. `server/shared/src/main/java/cn/surveyking/server/core/uitls/ExcelExporter.java`
2. 排查并同步其他直接生成 Excel 的类：`server/rdbms/src/main/java/cn/surveyking/server/impl/RepoQuestionExcelExporter.java`

### 3. 具体实现要求
1. 在 `ExcelExporter` 中新增静态工具方法 `public static String sanitizeFormula(String text)`：
   - 若 `text == null || text.isEmpty()`，原样返回。
   - 检查首个非空白字符（跳过空格、`\t`、`\r`、`\n`）以及原始首字符：若属于 `'='`, `'+'`, `'-'`, `'@'`, `'\t'`, `'\r'`，则**在原始字符串最前面拼接单引号 `'`（返回 `"'" + text`）**。
   - 数值类型（`value instanceof Number`）走 `sheet.value(row, col, (Number) value)` 保持原生数字格式，不受单引号影响。
2. 在 `ExcelExporter.createHeader()` 与 `createRow()` 中对所有 `String` 写入调用 `sanitizeFormula(...)`；在 `RepoQuestionExcelExporter` 的文本单元格写入处同步调用 `ExcelExporter.sanitizeFormula(...)`。

### 4. 验收标准
- 答卷文本中包含 `=1+1`、`+cmd|' /C calc'!A0`、`  =SUM(A1:A2)` 时，导出 `.xlsx` 单元格字符串以单引号 `'` 开头，打开时不作为公式求值。

---

## 任务 2.2：匿名未绑定附件归属校验（封堵 2 小时越权窗口）

### 1. 现状与风险
- `FilePermissionEvaluator.canReadAnonymously()`（`server/rdbms/.../impl/FilePermissionEvaluator.java` L77-83）在文件尚未绑定 `answerId`（即用户刚上传附件、尚未点击提交整份问卷）时，仅校验当前请求拥有任意非空 `sk-anon` 主体且上传时间在 2 小时内，未核对上传者是否就是当前 `subjectId`。
- 攻击者若枚举或获知 `attachmentId`，可在 2 小时窗口内读取他人刚上传的匿名附件。

### 2. 改动文件清单
1. 新增 Flyway 迁移：`server/rdbms/src/main/resources/db/migration/V2.8.1__file_anonymous_subject.sql`
2. 修改：`server/rdbms/src/main/java/cn/surveyking/server/domain/model/File.java`
3. 修改：`server/rdbms/src/main/java/cn/surveyking/server/impl/FileServiceImpl.java`
4. 修改：`server/rdbms/src/main/java/cn/surveyking/server/impl/FilePermissionEvaluator.java`
5. 修改：`server/rdbms/src/main/java/cn/surveyking/server/impl/AnonymousIdentityServiceImpl.java`

### 3. 具体实现要求
1. **数据库迁移（`V2.8.1__file_anonymous_subject.sql`）**：
   ```sql
   ALTER TABLE t_file
       ADD COLUMN anonymous_subject_id VARCHAR(64) NULL COMMENT '匿名上传主体ID（t_anonymous_subject.id）';

   CREATE INDEX idx_t_file_anon_subject ON t_file (anonymous_subject_id);
   ```
2. **`File.java`**：新增字段 `private String anonymousSubjectId;`。
3. **`FileServiceImpl.upload()`**：
   - 当 `Boolean.TRUE.equals(request.getPublicUpload()) && SecurityContextUtils.isAnonymous()` 时，读取 `anonymousIdentityService.currentSubjectId()` 并写入 `file.setAnonymousSubjectId(subjectId)`。
4. **`FilePermissionEvaluator.canReadAnonymously()`（L77-83）**：
   - 当 `StringUtils.isBlank(file.getAnswerId())` 时，改为严格校验：
     ```java
     return StringUtils.isNotBlank(file.getAnonymousSubjectId())
             && Objects.equals(file.getAnonymousSubjectId(), subjectId)
             && file.getCreateAt() != null
             && (System.currentTimeMillis() - file.getCreateAt().getTime()) <= UNBOUND_ANON_PREVIEW_MS;
     ```
5. **`AnonymousIdentityServiceImpl.claim()`**：
   - 用户登录后认领匿名答卷时，同步将 `t_file` 中 `anonymous_subject_id = subjectId` 且 `create_by IS NULL` 的记录更新为 `create_by = userId, anonymous_subject_id = NULL`。

### 4. 验收标准
- 浏览器 A（匿名 `sk-anon-A`）在答题页上传图片拿到 `attachmentId`，浏览器 B（匿名 `sk-anon-B`）访问 `/api/public/preview/{attachmentId}` 返回 `403`；浏览器 A 自身预览与最终提交均正常。

---

## 任务 2.3：问卷密码 Cookie 加固与 `freshAttempt` 限次闭环

### 1. 现状与风险
- `AnswerLimitGuard.markPasswordPassed()`（L119-142）使用无盐 `SHA-256(projectId + "|" + password)` 写入 Cookie 且缺少 `Secure` / `SameSite`，弱问卷密码易被离线字典碰撞。
- `AnswerLimitGuard.validateCookieLimit()`（L65-66）存在重复调用 `response.addCookie(cookie);`。
- `AnswerLimitGuard.doValidate()`（L109-112）只要项目开启了 `enableUpdate == true` 就直接 `return` 跳过次数上限校验；当用户传 `freshAttempt=true` 创建新答卷时，也会意外绕过 `limitNum`。

### 2. 改动文件清单
1. `server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerLimitGuard.java`
2. `server/rdbms/src/main/java/cn/surveyking/server/impl/ProjectAnswerValidator.java`

### 3. 具体实现要求
1. **密码 Cookie 签名化**：
   - `markPasswordPassed(String projectId, String password)` 改为使用 `cookieSigner.sign("pwd", projectId, sha256(password))` 写入，并用 `ResponseCookie` 设置 `httpOnly(true)`、`sameSite("Lax")`、`secure(authenticationCookieService.isSecure(request))`、`maxAge(Duration.ofHours(2))`、`path("/")`。
   - `isPasswordPassed(String projectId, String password)` 使用 `cookieSigner.verify("pwd", projectId, actual)` 验证解出的哈希是否等于当前 `sha256(password)`（若问卷修改了密码，旧 Cookie 自动失效）。
2. **清理重复 Cookie 写入**：
   - 删除 `validateCookieLimit()` L66 重复的 `response.addCookie(cookie);`，改用 `ResponseCookie` 补齐 `SameSite=Lax` 与 `Secure`。
3. **修复 `enableUpdate` 豁免条件**：
   - 在 `ProjectAnswerValidator` 与 `AnswerLimitGuard` 中区分「首次/新开答卷（`isNewAttempt = true`）」与「更新已有答卷（`isNewAttempt = false`）」。
   - `doValidate(...)` 仅在 `!isNewAttempt && setting.getSubmittedSetting() != null && Boolean.TRUE.equals(setting.getSubmittedSetting().getEnableUpdate())` 时跳过 `total >= limitNum` 校验；新开答卷（含 `freshAttempt=true`）必须执行完整次数检查。

### 4. 验收标准
- 开启 `enableUpdate=true` 且 `limitNum=1` 的问卷，已提交用户修改原答卷成功，但传 `freshAttempt=true` 发起新提交时被 `ErrorCode.SurveySubmitted` 拦截。

---

## 任务 2.4：安全响应头、关键接口限流补盲与代理 HTTPS Cookie 修复

### 1. 改动文件清单
1. `server/shared/src/main/java/cn/surveyking/server/core/config/WebSecurityConfig.java`
2. `deploy/nginx.conf`
3. `server/shared/src/main/java/cn/surveyking/server/core/security/RateLimitFilter.java`
4. `server/shared/src/main/java/cn/surveyking/server/core/security/JwtTokenFilter.java`
5. `server/api/src/main/resources/application.yml`

### 2. 具体实现要求
1. **安全响应头（`WebSecurityConfig.java` L85 & `deploy/nginx.conf`）**：
   - `WebSecurityConfig.java`：将 `headers.frameOptions(HeadersConfigurer.FrameOptionsConfig::disable)` 改为 `headers.frameOptions(HeadersConfigurer.FrameOptionsConfig::sameOrigin)`（同源 iframe 预览仍可用，阻断跨站点击劫持）。
   - `deploy/nginx.conf`：在 `server` 块补充：
     ```nginx
     add_header X-Content-Type-Options "nosniff" always;
     add_header Referrer-Policy "strict-origin-when-cross-origin" always;
     add_header Permissions-Policy "geolocation=(), microphone=(), camera=()" always;
     ```
2. **分级接口限流（`RateLimitFilter.java` & `application.yml`）**：
   - 在 `RateLimitFilter` 中增加细粒度路径匹配与配置项（保留现有 `/api/repo`、`/api/template`、`/api/project`、`/api/public/question`）：
     - `/api/public/saveAnswer`、`/api/public/tempSaveAnswer`：bucket suffix `"|submit"`，默认 `30` 次/分钟（`surveyking.rate-limit.submit-max-per-minute: 30`）。
     - `/api/public/projectOutline`、`/api/public/loadProject`：bucket suffix `"|load"`，默认 `120` 次/分钟（`surveyking.rate-limit.load-max-per-minute: 120`，适配同教室出口集中开考）。
     - `/api/ai/`：bucket suffix `"|ai"`，默认 `20` 次/分钟（`surveyking.rate-limit.ai-max-per-minute: 20`）。
     - `/mcp`：bucket suffix `"|mcp"`，默认 `60` 次/分钟（`surveyking.rate-limit.mcp-max-per-minute: 60`）。
3. **修复 `JwtTokenFilter` 代理 HTTPS Cookie 属性（L78-82）**：
   - 注入 `AuthenticationCookieService`，将 `secure(request.isSecure())` 改为 `secure(authenticationCookieService.isSecure(request))`。

### 4. 验收标准
- 响应头包含 `X-Frame-Options: SAMEORIGIN`、`X-Content-Type-Options: nosniff`、`Referrer-Policy`。
- 同一 IP 1 分钟内连续提交答卷超过 30 次返回 HTTP `429`（`code=4290`）。
