# Phase 2：后端性能与内存治理执行规格

> **目标**：针对 4 核 / 6.8GB NAS 生产环境（参见 `ADR-0004`），消除 JVM 堆内存峰值毛刺、高基数锁竞争、重复 JWT 验签与线程池无界堆积问题。

---

## 任务 3.1：`ReportServiceImpl` 去除全量内存加载与对象分配热点

### 1. 现状与瓶颈
- `ReportServiceImpl.getData()`（`server/rdbms/.../impl/ReportServiceImpl.java` L43-68）直接调用 `answerMapper.selectList(...)` 将项目下**全部答卷及完整 JSON 字段**一次性加载进堆内存，且无条数保护与缓存。
- L61-62 查询了 `projectMapper.selectById` 并执行 `SchemaHelper.flatSurveySchema(project.getSurvey())`，但返回值完全未使用（纯冗余 DB + CPU 开销）。
- L106 在每条答卷循环内部 `new SimpleDateFormat("yyyy-MM-dd")` 反复分配对象。

### 2. 改动文件清单
1. `server/rdbms/src/main/java/cn/surveyking/server/impl/ReportServiceImpl.java`
2. `server/rdbms/src/main/java/cn/surveyking/server/mapper/AnswerMapper.java` & `AnswerMapper.xml`
3. `server/shared/src/main/java/cn/surveyking/server/core/constant/CacheConsts.java`
4. `server/shared/src/main/java/cn/surveyking/server/core/config/CacheConfig.java`

### 3. 具体实现要求
1. **清理死代码与热点分配**：
   - 删除 L61-62 未使用的 `project` 查询与 `flatSurveySchema` 调用。
   - 将日期格式化提升为类级不可变常量：
     ```java
     private static final DateTimeFormatter DAY_FORMATTER = DateTimeFormatter
             .ofPattern("yyyy-MM-dd")
             .withZone(ZoneId.systemDefault());
     ```
2. **投影优先 + 分批游标聚合（替代全量 `selectList`）**：
   - 增加最大统计条数保护（与 `ProjectStatisticsService.STAT_MAX_ANSWERS = 20000` 对齐，超出抛出 `ErrorCodeException(ErrorCode.StatisticsTooLarge)`）。
   - **快速路径**：当 `classId == null && startTime == null && endTime == null` 且 `answerItemMapper.countSyncedAnswers(shortId) >= total` 时，直接复用 `answerItemMapper.statQuestions` / `statOptions` 聚合选项计数，并通过 SQL `SELECT DATE(create_at) AS day, COUNT(*) AS cnt FROM t_answer WHERE project_id = #{shortId} AND is_deleted = 0 ... GROUP BY DATE(create_at)` 聚合每日趋势，**零答卷 JSON 加载**。
   - **通用回退路径（含班级/时间筛选或投影未同步时）**：改为按主键/时间游标分批分页拉取（每批 `BATCH_SIZE = 500` 条，仅查询 `id, answer, create_at` 三列），逐批调用 `parseAnswer` 与 `computeDailyAnswer` 后立即释放批次列表引用，确保任意时刻堆内存仅驻留至多 500 条答卷。
3. **短 TTL 报表缓存**：
   - 在 `CacheConsts` 新增 `public static final String reportCacheName = "reportCache";`。
   - 在 `CacheConfig` 中为 `reportCacheName` 配置 `maximumSize = 200L`、默认 `TTL = Duration.ofSeconds(30)`。
   - 在 `ReportServiceImpl.getData(...)` 上添加 `@Cacheable(value = CacheConsts.reportCacheName, key = "#shortId + ':' + #includeAnonymous + ':' + #classId + ':' + (#startTime == null ? 0 : #startTime.time) + ':' + (#endTime == null ? 0 : #endTime.time)")`。

### 4. 验收标准
- 包含 5,000 条答卷的问卷打开报表时，单次请求堆内存增量 < 15MB；30 秒内刷新报表直接命中 Caffeine 缓存（响应时间 < 5ms）。

---

## 任务 3.2：`InMemoryRateLimiter` 替换为 Caffeine 限流桶

### 1. 现状与瓶颈
- `InMemoryRateLimiter`（`server/shared/.../security/InMemoryRateLimiter.java` L28-30, L45-52）在 `windows.size() > 5_000` 时，**每个到来的请求线程**都会同步遍历整个 `ConcurrentHashMap` 并逐个加 `synchronized (window)` 锁清理。
- 高基数请求（如公网扫描、分布式突发请求）下会退化为 O(N) 锁风暴，且在虚拟线程下增加锁竞争延迟。

### 2. 改动文件清单
1. `server/shared/src/main/java/cn/surveyking/server/core/security/InMemoryRateLimiter.java`

### 3. 具体实现要求
1. 移除 `ConcurrentHashMap<String, Deque<Long>>` 及 `CLEAN_THRESHOLD` 同步全表清理逻辑。
2. 改用项目已引入的 Caffeine 缓存托管限流桶：
   ```java
   private final Cache<String, Deque<Long>> windows = Caffeine.newBuilder()
           .maximumSize(50_000)
           .expireAfterAccess(Duration.ofMinutes(2))
           .build();
   ```
3. `tryAcquire(String key, int limit, long windowMillis)` 通过 `windows.get(key, k -> new ArrayDeque<>())` 获取单 key 队列，仅对该 key 自身队列做滑动窗口过期淘汰（单队列上限为 `limit`，默认 30~240，操作耗时微秒级），依赖 Caffeine 的 W-TinyLFU 自动异步淘汰冷 key。

### 4. 验收标准
- 模拟 20,000 个独立 IP 并发请求限流器，无任何全表扫描停顿，内存占用受 `maximumSize(50_000)` 严格封顶。

---

## 任务 3.3：JWT 预编译复用、单次解析与启动期密钥校验

### 1. 现状与瓶颈
- `JwtTokenFilter.doFilterInternal()`（L58 & L65）对每个登录请求先后调用 `jwtTokenUtil.validate(token)` 和 `jwtTokenUtil.getUser(token)`，导致同一 Token 被完整验签并 JSON 反序列化**两次**。
- `JwtTokenUtil` 每次调用都重新执行 `Keys.hmacShaKeyFor(jwtSecret.getBytes())` 与 `new JwtJsonCodec.Jackson3Deserializer(...)`，且未在启动阶段校验自定义密钥长度是否满足 HS256/HS512 最低安全位数。

### 2. 改动文件清单
1. `server/shared/src/main/java/cn/surveyking/server/core/security/JwtTokenUtil.java`
2. `server/shared/src/main/java/cn/surveyking/server/core/security/JwtTokenFilter.java`

### 3. 具体实现要求
1. **`JwtTokenUtil.java`**：
   - 在 `@PostConstruct initJwtSecret()` 中一次性初始化：
     - `byte[] keyBytes = jwtSecret.getBytes(StandardCharsets.UTF_8);`
     - 若 `keyBytes.length < 32`（256 bit），**立即抛出 `IllegalStateException("sk.security.jwt.secret 长度不足 32 字节（256 bit），请重新生成高强度密钥")`**，在应用启动期快速暴露配置错误。
     - 预计算 `this.signingKey = Keys.hmacShaKeyFor(keyBytes);`（同时暴露包内/公共方法 `getSigningKey()` 供 `CookieSigner` 派生子密钥）。
     - 预构建线程安全的 `JwtParser` 实例：`this.userParser`、`this.wechatParser`、`this.genericParser`（`Jwts.parser().verifyWith(signingKey)...build()` 在 JJWT 0.12+ 中为不可变线程安全对象）。
   - 新增单次解析方法：
     ```java
     public Optional<UserTokenView> parseUser(String token)
     ```
     内部直接调用 `userParser.parseSignedClaims(token).getPayload().get("user", UserTokenView.class)`，捕获 `JwtException | IllegalArgumentException` 并用 `log.debug` 记录无效 Token（避免外部恶意伪造 Token 刷爆 `ERROR` 日志），返回 `Optional.empty()`。
2. **`JwtTokenFilter.java`（L58-65）**：
   - 删除先 `validate` 再 `getUser` 的双重调用，改为：
     ```java
     UserTokenView tokenUser = jwtTokenUtil.parseUser(token).orElse(null);
     if (tokenUser == null || isBlank(tokenUser.getUserId())) {
         chain.doFilter(request, response);
         return;
     }
     UserDetails userDetails = userService.loadUserById(tokenUser.getUserId());
     ```

### 4. 验收标准
- 每个带 Cookie 的 API 请求仅执行 1 次 JWT 验签与反序列化；配置 `< 32` 字节 `SK_JWT_SECRET` 时应用启动即刻报错退出。

---

## 任务 3.4：导出线程池收敛、管道缓冲扩容、`ExcelExporter` 修复与索引优化

### 1. 改动文件清单
1. `server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerExporter.java`
2. `server/shared/src/main/java/cn/surveyking/server/core/uitls/ExcelExporter.java`
3. `server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerServiceImpl.java`
4. `server/rdbms/src/main/resources/db/migration/V2.8.1__file_anonymous_subject.sql`（或单独 `V2.8.2__answer_query_index.sql`）

### 2. 具体实现要求
1. **`AnswerExporter.java`**：
   - 将 `ZIP_EXPORT_POOL`（L156）从无界队列 `Executors.newFixedThreadPool(4)` 改为有界线程池：
     ```java
     private static final ExecutorService ZIP_EXPORT_POOL = new ThreadPoolExecutor(
             2, 2, 60L, TimeUnit.SECONDS,
             new ArrayBlockingQueue<>(4),
             r -> {
                 Thread t = new Thread(r, "answer-zip-export");
                 t.setDaemon(true);
                 return t;
             });
     ```
     在 `answerAttachToZip` 中捕获 `RejectedExecutionException`，关闭 `outputStream` 并抛出 `InternalServerError("当前附件打包任务过多，请稍后再试")`。
   - 将 `new PipedInputStream(outputStream)`（L85, L167）统一改为 `new PipedInputStream(outputStream, 65536)`（64KB 缓冲）。
   - 将所有 `e.printStackTrace()`（L95, L102, L121）替换为 `log.error(...)`。
2. **`ExcelExporter.java`**：
   - 修复 `createRow()`（L80-96）行号递增 Bug：内部循环索引改为 `for (int i = 0; i < rows.size(); i++)`，写入行坐标使用 `rowNum`（而非写死的 `r = 1..rows.size()`），防止分批调用 `createRow` 时覆盖前序数据。
   - 在 `export()` 与 `exportToStream()` 的 `finally` 中调用 `localSheet.remove()`，避免线程池线程复用导致 `Worksheet` 对象长期驻留内存。
3. **`AnswerServiceImpl.listAnswerByClass()`（L146-150）与数据库索引**：
   - 将 `create_by in (select id from t_user where name like {0})` 拆分为先用 `userMapper.selectObjs(Wrappers.<User>lambdaQuery().select(User::getId).like(User::getName, keyword.trim()).last("limit 500"))` 查询匹配用户 ID 列表，再通过 `.in(!matchedUserIds.isEmpty(), Answer::getCreateBy, matchedUserIds)` 拼接，消除关联子查询退化。
   - 新增 Flyway 迁移 `V2.8.2__answer_query_index.sql`，为班级答卷列表与报表高频过滤列补充复合索引：
     ```sql
     CREATE INDEX idx_t_answer_proj_class_time ON t_answer (project_id, class_id, create_at);
     ```

### 4. 验收标准
- `ExcelExporter` 连续调用两次 `createRow` 各 10 行，导出文件完整包含 20 行数据且无覆盖。
- 并发触发超过 6 个 ZIP 附件导出请求时快速返回友好提示，不产生内存堆积。
