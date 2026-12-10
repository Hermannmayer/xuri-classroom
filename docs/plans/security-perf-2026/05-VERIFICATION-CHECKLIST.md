# Phase 5：交付门禁、回归测试与回滚预案

每个阶段（Phase 1 ~ Phase 4）在合并至 `main` 分支前，必须逐项通过本清单对应条目的验证。

---

## 1. 自动化构建与静态检查门禁

```bash
# 1. 后端全量编译、格式化检查与单元测试
cd server && ./gradlew check

# 2. 前端 TypeScript 类型检查与生产构建
cd client && npm run check && npm run build
```

---

## 2. 必须补充的自动化单元测试

请在 `server` 对应模块（`shared/src/test` 与 `rdbms/src/test`）补齐以下测试类并纳入 `./gradlew test`：

| 测试类 | 覆盖任务 | 核心断言点 |
| :--- | :--- | :--- |
| `IPUtilsTest` | 任务 1.1 | 1. 非可信代理直连伪造 `X-Forwarded-For` 被彻底忽略；<br>2. 可信代理多跳链 `client, proxy1, proxy2` 从右向左跳过可信代理，准确返回 `client`；<br>3. 全私网内网访问时返回最左侧内网 IP。 |
| `CookieSignerTest` | 任务 1.2 | 1. 正常签发与验签还原原始 `payload`；<br>2. 篡改 `payload` 或签名任一字节返回 `Optional.empty()`；<br>3. 跨 `purpose`（如拿 `result` 签名充当 `random`）或跨 `projectId` 验签失败。 |
| `AnswerLookupSecurityTest` | 任务 1.2 | 1. 实名答卷（`createBy != null`）即使携带有效签名 Cookie，非本人访问仍抛 `AccessDeniedException`；<br>2. 匿名答卷携带伪造明文 Cookie 抛 `AccessDeniedException`，携带合法签名 Cookie 正常读取。 |
| `FilePreviewSecurityTest` | 任务 1.3 / 2.2 | 1. `.svg` 文件即使传 `inline` 仍强制返回 `attachment` 与 `application/octet-stream`；<br>2. 响应头包含 `X-Content-Type-Options: nosniff`；<br>3. 匿名主体 A 上传未绑定附件，匿名主体 B 预览返回 `403`。 |
| `ExcelExporterTest` | 任务 2.1 / 3.4 | 1. `=1+1`、`+cmd`、`-2+3`、`@SUM`、`\t=1` 被前置单引号 `'` 转义；<br>2. 数值类型 `Integer`/`Double` 保持数字格式；<br>3. 连续调用两次 `createRow` 各 5 行，输出共 10 行且不覆盖前序行。 |
| `InMemoryRateLimiterTest` | 任务 3.2 | 1. 窗口内前 N 次返回 `true`，第 N+1 次返回 `false`；<br>2. 模拟 15,000 个不同 key 高并发写入无异常且缓存大小受控。 |
| `JwtTokenUtilTest` | 任务 3.3 | 1. 密钥长度 `< 32` 字节时 `initJwtSecret()` 抛出 `IllegalStateException`；<br>2. `parseUser` 对有效 Token 返回用户，对过期/篡改 Token 返回 `Optional.empty()`。 |

---

## 3. Staging / NAS 测试环境手工回归清单

### 3.1 安全回归
- [ ] **IP 伪造与登录锁定**：使用 `curl -H "X-Forwarded-For: 8.8.8.8"` 错误登录 10 次后，更换 `X-Forwarded-For: 1.1.1.1` 发起第 11 次登录，确认仍提示账号/IP 已锁定。
- [ ] **IP 限次问卷防刷**：开启「每 IP 限填 1 次」的公开问卷，提交 1 次后修改 `X-Forwarded-For` 请求头再次提交，确认被后端拒绝。
- [ ] **SVG 存储型 XSS**：上传内含 `<script>` 的 `.svg` 文件并直接访问 `/api/public/preview/{id}`，确认浏览器触发文件下载，不在主站同源内渲染。
- [ ] **答卷 IDOR 越权**：账号 A 提交考试获得 `answerId`，无痕浏览器设置明文 Cookie `sk-result-{projectId}={answerId}` 调用 `/api/public/loadExamResult`，确认返回 `403`。
- [ ] **未绑定附件越权**：匿名窗口 A 在上传题选择文件（暂不提交问卷），匿名窗口 B 访问该文件预览 URL，确认返回 `403`。
- [ ] **问卷密码 Cookie**：验证密码后修改后台问卷访问密码，刷新原浏览器确认必须重新输入新密码。
- [ ] **响应头检查**：检查任意页面与接口响应头，确认包含 `X-Frame-Options: SAMEORIGIN`、`X-Content-Type-Options: nosniff`、`Referrer-Policy`。

### 3.2 性能回归
- [ ] **报表内存与缓存**：对包含 1,000+ 答卷的问卷打开「统计报表」，观察服务端 JVM 堆内存无明显峰值毛刺；30 秒内刷新页面接口毫秒级返回。
- [ ] **高频接口限流**：对 `/api/public/saveAnswer` 1 分钟内连续请求 35 次，确认第 31 次起返回 HTTP `429`（`{"code":4290,...}`）。
- [ ] **大问卷前端帧率**：在 80 题瀑布流问卷页面开启 React DevTools Profiler 连续输入文本，确认仅当前题目组件高亮重渲染。
- [ ] **首屏资源加载**：无痕访问 `/s/{id}`，确认 Network 面板未加载 `tiptap-vendor` 与 `docx-vendor` chunk，且首屏 JS/CSS gzip 体积明显下降。

---

## 4. 灰度发布与回滚预案

1. **发布顺序**：
   - 建议先合并 **Phase 1（P0 安全）** 并构建发布一个热修小版本（如 `v2.8.1`），验证线上登录、答题、附件预览无异常后，再依次合入 **Phase 2 / Phase 3 / Phase 4**。
2. **Nginx 配置同步**：
   - 更新应用镜像的同时，务必同步更新宿主机/容器挂载的 `deploy/nginx.conf` 并执行 `nginx -t && nginx -s reload`（否则任务 1.1 仅完成一半）。
3. **快速回滚方案**：
   - **应用层**：若新版本出现兼容性问题，直接在 Docker Compose 中将镜像 Tag 切回上一稳定版本并 `docker compose up -d`。
   - **数据库层**：`V2.8.1` 与 `V2.8.2` 迁移脚本仅包含 `ADD COLUMN ... NULL` 与 `CREATE INDEX`，完全向前兼容旧版本后端代码，**回滚镜像时严禁回退或删除数据库列/索引**。
