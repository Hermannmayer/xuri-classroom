---
id: module-answer
title: 答卷、判分与报表
status: current
keywords:
  - 答卷
  - 判分
  - 成绩单
  - 报表
  - 导出
  - 回收站
  - 班级
  - 按班学情
  - 按班导出
  - classId
  - 匿名答卷
  - 班级专属链接
  - classToken
  - share_token
  - sk-anon
  - is_anonymous
  - anonymous_subject_id
  - PublicAttemptView
  - 匿名清理
  - 保留天数
  - purgeOlderThan
  - t_answer
  - t_answer.class_id
  - AnswerScoreEvaluator
  - 人工批改
  - manual
  - grade_status
  - t_answer_grade
  - answer:grade
  - 答题人姓名
  - answerer_name
  - 答卷 PDF 导出
  - answerPdf
  - 文件生命周期
source_globs:
  - client/src/pages/answer/**
  - client/src/pages/survey/Data.tsx
  - client/src/pages/survey/Report.tsx
  - client/src/pages/survey/data/**
  - client/src/pages/survey/report/**
  - server/api/src/main/java/cn/surveyking/server/api/AnswerApi.java
  - server/api/src/main/java/cn/surveyking/server/api/AnswerGradeApi.java
  - server/api/src/main/java/cn/surveyking/server/api/AnswerExportApi.java
  - server/api/src/main/java/cn/surveyking/server/api/PdfOverlayApi.java
  - server/api/src/main/java/cn/surveyking/server/api/ReportApi.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/PdfOverlayServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerGradeServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/service/AnswerGradeService.java
  - server/rdbms/src/main/java/cn/surveyking/server/domain/model/AnswerGrade.java
  - server/rdbms/src/main/java/cn/surveyking/server/mapper/AnswerGradeMapper.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerPdfJobServiceImpl.java
  - server/shared/src/main/java/cn/surveyking/server/service/AnswerPdfJobService.java
  - server/shared/src/main/java/cn/surveyking/server/core/export/AnswerPdfExporter.java
  - server/shared/src/main/java/cn/surveyking/server/core/export/AnswerPdfOverlayExporter.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/FileOrphanCleanupService.java
  - server/shared/src/main/resources/fonts/**
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerExporter.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerSubmitIdempotency.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerUploadParser.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerScoringService.java
  - server/rdbms/src/main/java/cn/surveyking/server/service/ClassResourceService.java
  - server/rdbms/src/main/resources/mapper/TeachingMapper.xml
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerSchemaDecorator.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerMetaEnricher.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/ExerciseAnswerService.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/LinkSurveyUpdater.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/ReportServiceImpl.java
  - server/shared/src/main/java/cn/surveyking/server/core/uitls/AnswerScoreEvaluator.java
  - server/shared/src/main/java/cn/surveyking/server/core/uitls/ProjectStatHelper.java
  - server/shared/src/main/java/cn/surveyking/server/domain/dto/AnswerQuery.java
  - server/shared/src/main/java/cn/surveyking/server/domain/dto/DownloadQuery.java
  - server/api/src/main/java/cn/surveyking/server/api/SurveyApi.java
  - server/rdbms/src/main/java/cn/surveyking/server/service/AnonymousIdentityService.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnonymousIdentityServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/domain/model/AnonymousSubject.java
  - server/rdbms/src/main/java/cn/surveyking/server/mapper/AnonymousSubjectMapper.java
  - server/rdbms/src/main/java/cn/surveyking/server/domain/model/Answer.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/PublicSurveyExtrasService.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnonymousCleanupService.java
  - server/api/src/main/java/cn/surveyking/server/api/SystemSettingApi.java
  - server/shared/src/main/java/cn/surveyking/server/domain/dto/SystemInfo.java
  - client/src/pages/system/Setting.tsx
entrypoints:
  - client/src/pages/answer/PublicAnswer.tsx
  - client/src/pages/answer/AnonymousAnswersDrawer.tsx
  - client/src/features/exam/ExamResult.tsx
  - client/src/pages/answer/PublicQuery.tsx
  - client/src/pages/survey/Data.tsx
  - client/src/pages/survey/Report.tsx
  - server/api/src/main/java/cn/surveyking/server/api/AnswerApi.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerServiceImpl.java
  - server/shared/src/main/java/cn/surveyking/server/core/uitls/AnswerScoreEvaluator.java
apis:
  - GET /api/answer/list
  - GET /api/answer
  - GET /api/answer/trash
  - POST /api/answer/create
  - POST /api/answer/update
  - POST /api/answer/delete
  - POST /api/answer/destroy
  - POST /api/answer/restore
  - GET /api/answer/download
  - POST /api/answer/export/token
  - GET /api/answer/grade/list
  - GET /api/answer/grade/detail
  - POST /api/answer/grade
  - POST /api/answer/grade/reset
  - POST /api/answer/export/pdf-job
  - GET /api/answer/export/pdf-job/{id}
  - GET /api/answer/export/pdf-job/{id}/file
  - DELETE /api/answer/export/pdf-job/{id}
  - POST /api/answer/upload
  - GET /api/report/{shortId}
  - POST /api/public/saveAnswer
  - GET /api/public/anonymous/answers
  - POST /api/public/anonymous/claim
  - POST /api/system/anonymous/cleanup
  - POST /api/public/loadExamResult
  - POST /api/public/attempts
  - POST /api/public/exam/switch-screen
tables:
  - t_answer
  - t_answer_grade
  - t_project
  - t_class_resource
  - t_user
  - t_anonymous_subject
  - t_sys_info
  - t_file
tests:
  - client:npm run check
  - docs:npm run docs:check
  - scripts/dev/smoke-api.py
last_verified: 2026-12-15
verified_against: 8a1ae620eec667f751b67d89f64dba1623c55908
---


# 答卷、判分与报表

## 30 秒摘要

一份答卷是一行 `t_answer`：`answer` 存最终作答、`temp_answer` 存草稿、`survey` 存随机卷快照、`exam_score` / `exam_info` 存总分与逐题得分；本轮新增 `class_id` 记录「答题时所在班级」，并加入匿名答卷主体 `t_anonymous_subject` / `sk-anon` / `is_anonymous`。这个模块覆盖"公开答题 → 交卷判分 → 成绩单 → 数据页 → 报表 → 导出/回收站"，后端入口是 `AnswerApi`、`ReportApi`，大部分规则在 `AnswerServiceImpl` 及其 impl 包下的组件与 `AnswerScoreEvaluator`。题目结构在 [survey](./survey.md)，项目生命周期在 [project](./project.md)。

## 什么时候看这篇

- 交卷报错、分数不对、某题没判分、成绩单不显示答案解析。
- 要改答卷列表的列、补录/编辑/删除/恢复数据。
- 导出 Excel 空文件、提示导出密码错误、导出 token 失效。
- 报表 500、总数比实际交卷多、逐题统计不准。
- 要确认学员能不能看到别人的答卷。
- 匿名答卷刷新/换设备后找不回、登录后认领不到，或报表里匿名数对不上。

## 代码地图

| 层 | 入口 | 说明 |
|---|---|---|
| 公开答题页 | `client/src/pages/answer/PublicAnswer.tsx` | 首屏大纲、逐题加载、本地草稿、提交、倒计时/切屏/闯关；跳转/计算规则在此求值；交卷后「我的答卷」抽屉（匿名/登录都可看） |
| 匿名答卷抽屉 | `client/src/pages/answer/AnonymousAnswersDrawer.tsx` | `GET /public/anonymous/answers` 列本设备/本人答卷；登录后 `POST /public/anonymous/claim` 认领 |
| 匿名身份 | `server/rdbms/src/main/java/cn/surveyking/server/impl/AnonymousIdentityServiceImpl.java` | `sk-anon` cookie、SHA-256 主体、ensure/current/claim/purge；匿名答卷不写 `create_by` |
| 匿名清理 | `server/rdbms/src/main/java/cn/surveyking/server/impl/AnonymousCleanupService.java` | `purgeOlderThan(days)`：只删 `is_anonymous=1` 且过期答卷（逻辑删），主体无剩余匿名答卷时物理删；每日 03:30 + 手动 `/system/anonymous/cleanup` |
| 成绩单/解析 | `client/src/features/exam/ExamResult.tsx` | `/api/public/loadExamResult`；逐题对错只是前端预览；选项标签先用 `normalizeOptionLabel` 归一化（纯文本换行 / 富文本 `<br>` 与块级标签 / U+2028）再渲染，逐字一行才会合并 |
| 公开查询 | `client/src/pages/answer/PublicQuery.tsx` | 按条件查询/修改答卷，走 `/api/public/loadQuery` / `getQueryResult` |
| 数据页 | `client/src/pages/survey/Data.tsx` | 全量答卷表格、筛选/排序、详情、补录/编辑、导入、导出、回收站入口；手机端卡片勾选后用底部批量栏（全选当前筛选结果、导出勾选、删除） |
| 答卷回收站 | `client/src/pages/survey/data/TrashDrawer.tsx` | `answer:list` + `answer:restore`/`answer:delete` |
| 报表页 | `client/src/pages/survey/Report.tsx`、`pages/survey/report/QuestionBlock.tsx` | 每日趋势、逐题选项分布、数值统计；手机端统计卡片两列、逐题/排行/题型表格改卡片列表，选项分布与图表不再被固定列宽挤压 |
| 数据格式化 | `client/src/utils/answerFormat.ts` | 答案值 → 表格单元格文本（空值统一 `—`） |
| 答卷接口 | `server/api/src/main/java/cn/surveyking/server/api/AnswerApi.java` | 管理侧 CRUD、导入导出、回收站；`/download` 带 `classId` 走按班导出；`/export/token` 换一次性 token |
| 公开匿名接口 | `server/api/src/main/java/cn/surveyking/server/api/SurveyApi.java` | `loadProject` 在未登录且不要求登录时建匿名主体；`GET /anonymous/answers`、`POST /anonymous/claim` |
| 按班报表接口 | `server/api/src/main/java/cn/surveyking/server/api/TeachingApi.java` | `GET /api/teaching/classes/answers`：班级可见即可看本班答卷（见 [teaching](./teaching.md)） |
| 报表接口 | `server/api/src/main/java/cn/surveyking/server/api/ReportApi.java` | `GET /api/report/{shortId}`，`project:report` + 数据权限 |
| 答卷实现 | `server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerServiceImpl.java` | 列表范围与回收站；匿名新建/更新保留标识；按班 `listAnswerByClass` / `downloadByClass`；提交前的判分/附件绑定在 `AnswerScoringService`、幂等在 `AnswerSubmitIdempotency`、导出在 `AnswerExporter`、导入在 `AnswerUploadParser`，其余见同目录 |
| 班级归属 | `server/rdbms/src/main/java/cn/surveyking/server/service/ClassResourceService.java` | `resolveForStudent`：按「学生班级 + 班级资源分配」算 `t_answer.class_id`，主班优先 |
| 判分器 | `server/shared/src/main/java/cn/surveyking/server/core/uitls/AnswerScoreEvaluator.java` | `onlyOne` / `selectAll` / `selectCorrect` / `select` |
| 报表实现 | `server/rdbms/src/main/java/cn/surveyking/server/impl/ReportServiceImpl.java` | 逐题选项计数、每日答卷数、数值 min/max/avg |
| 公开统计 | `server/shared/src/main/java/cn/surveyking/server/core/uitls/ProjectStatHelper.java` | 投票/配额用的轻量统计 |
| 数据表 | `t_answer`、`t_anonymous_subject`、`t_project`、`t_class_resource`、`t_file` | 答卷（含 `class_id`/匿名列）、匿名主体、项目/题目树、班级分配、附件引用 |

## 关键流程

1. **打开答题页**：`/s/:id`（可选 `/:answerId`）先 `POST /api/public/projectOutline`。后端 `SurveyServiceImpl.loadProject` 会按项目设置依次处理微信授权、题库练习、密码/登录表单、随机卷、最近一份答案；返回的 `survey` 首屏只有 shell + `outline`，不含题干和选项。前端 `applyProject` 恢复 `answerId`、答案、切屏次数，并从 `localStorage` 读未提交草稿。
2. **逐题取题**：`PublicAnswer` 对当前题调 `POST /api/public/question { id, answerId, questionId }`；后端重新走 `loadProject`，校验题目属于当前项目/快照，再按模式剥答案。练习模式保留正确答案/解析，其它模式连 `examScore` 一起剥。
3. **提交**：`doSubmit` 调 `POST /api/public/saveAnswer`，带 `projectId`、`id`、`answer`、`survey`、`freshAttempt`、`metaInfo`。后端 `SurveyServiceImpl.saveAnswer` 先做提交路径校验（`validateSubmittable`：状态/截止/回收上限；`validateAnswerGate`：密码/登录/白名单/开始时间/限次），再处理随机卷 Cookie、公开查询修改、允许修改答案、`freshAttempt` 新轮次。
4. **保存与判分**：`AnswerServiceImpl.saveAnswer` 对新答卷做 15 秒应用级幂等（key = projectId + 答题人 + 答案指纹，实现在 `AnswerSubmitIdempotency`），生成 UUID 作为 `t_answer.id`；新建答卷还会调 `ClassResourceService#resolveForStudent` 写 `t_answer.class_id`（主班优先；匿名/教职工为 NULL），更新答卷不改该字段；`AnswerScoringService#beforeSaveAnswer` 丢弃考试模式下客户端上传的 `survey`（防伪造正确答案刷分），校验最长/最短答题时间，绑定附件，调 `computeExamScore`。判分 schema 只来自服务端：库里随机卷快照优先，否则项目 `survey`。
5. **判分口径**：`AnswerScoreEvaluator` 按每题的 `attribute.examAnswerMode` 选 evaluator：`onlyOne`（唯一正确项且只选一个）、`selectAll`（全对才得分）、`selectCorrect`（选择类选错整题 0 分，填空类按正确项累加）、`select`（按选中项分值累加）。`manual` / `none` 没有 evaluator，按 0 分或人工处理；自动判分只覆盖 `examType()` 的 7 种题型。结果写 `exam_score` 与 `exam_info.questionScore`。
6. **成绩单**：`/s/:id/exam-result/:answerId` 调 `POST /api/public/loadExamResult`。只有 `submittedSetting.answerAnalysis=true` 且考试已结束（`examFinished`）才返回答案/schema/examInfo；`transcriptVisible` 控制总分，`rankVisible` 控制排名。随机卷快照若已剥掉正确答案，会回退项目 schema 渲染解析。匿名答卷没有 `create_by`，成绩单页靠提交成功后写入的 `rd_result_<projectId>` cookie 通过 `AnswerLookup` 归属校验。
7. **数据页**：`/survey/:id/data`（`answer:list`）用 `pageSize=-1` 拉全量，前端筛选/排序/分页。列由项目 schema 的 `flattenSchema(...).filter(isDataQuestion)` 生成；单元格文本由 `data/format.ts` 统一格式化。补录走 `POST /api/answer/create`，编辑走 `POST /api/answer/update`，删除走 `/delete`（进回收站）。管理端默认 `includeAnonymous=true`，页面有「含匿名/仅实名」开关；匿名行显示「匿名」标签。
8. **导出**：先 `POST /api/repo/export/token { exportPassword }`（数据页）或 `POST /api/answer/export/token`（班级答卷抽屉 / 数据页 PDF）换一次性 token（60 秒、绑定用户、用一次失效），再 `GET /api/answer/download?projectId=...&pageSize=-1&exportToken=...`（按班再加 `classId`，勾选导出加 `ids`）。
   **PDF ZIP** 走 `POST /api/answer/export/pdf-job`：`classId` 可空（空 = 整卷或按 `ids`/时间范围），不选班级时改为校验项目级权限。后端 `ExportGuardService` 校验 token/密码，导出成功后写一条 `EXPORT_ANSWER` 审计；没有配置导出密码时直接放行。`DownloadQuery.includeAnonymous` 不传时默认包含匿名（数据页按开关传），导出「提交人」列优先写 `answerer_name`、没有姓名时匿名答卷写「匿名」。数据页导出弹窗在打开时快照当前范围（筛选份数 / 勾选 ids），后台筛选变化不会把本次导出改成 0；姓名搜索框与导出密码框都关闭了浏览器自动填充。
9. **报表**：`GET /api/report/{shortId}`（`project:report` + `@EnableDataPerm`）。`ReportServiceImpl.getData` 按 `project_id` 取答卷，递归统计选项/数值，再算每日答卷数；`includeAnonymous=true` 时匿名答卷计入（管理端 UI 默认 true，API 默认 false 兼容旧调用）。前端用项目 schema 或最新答卷快照渲染每题区块。
10. **回收站**：`POST /api/answer/delete` 只把 `is_deleted` 置 1；`GET /api/answer/trash` 查已删；`/restore` 恢复（`answer:restore` 或 admin），`/destroy` 物理删除（`answer:delete`）。`listAnswer` 默认过滤逻辑删除，回收站列表用 Mapper 的 `selectLogicDeleted`。

### 跳转 / 计算规则

1. **跳转（`jumpRule`）**：`PublicAnswer` 在「下一题」、auto-next、闯关推进三处求值；目标只允许是当前题之后的题，目标被显隐规则隐藏时顺延到其后第一道可见题。
   `targetType=end` 时把 `visibleQuestions` 截断到触发题，后续题不再显示、也不参与必填校验，仍由用户手动交卷；改答案或手动翻页会清掉截断状态重新求值。
2. **计算（`calculate`）**：依赖值变化时重算，结果写回本题；`FillBlank` 写成 `{第一个空位id: "数字"}`，其他题型写字符串；来源全为空时清空目标值，不做 0 兜底。
3. **只在浏览器求值**：服务端不二次裁决；被跳过的题没有答案，判分按未作答计 0 分。改规则语义时同步改 `client/src/schema/rules/jump.ts` / `calculate.ts` 与 `PublicAnswer.tsx`。

### 按班级作答与 class_id

1. 学生能不能打开/交卷，先由 `ClassResourceService#assertStudentCanAnswer` 决定（见 [project](./project.md)）：未分配 → 404，未开始/已结束/关闭分别对应业务错误；匿名、staff、管理员不受限。
2. 新建答卷时 `AnswerServiceImpl#createAnswer` 写 `t_answer.class_id`：优先解析 `classToken`（班级专属链接，匿名也写）；没有 token 才 `resolveForStudent` 先取学生主班，主班没有有效分配时按附加组顺序取任一有效分配的班；普通链接的匿名/教职工 → NULL。
3. **更新答卷不重算 `class_id`**：换班后历史答卷仍算在原班。这是有意的语义，不要改成「每次保存都按当前班级覆盖」。
4. 班级资源面板的「本班答卷数」= `t_answer` 中 `project_id + class_id + temp_save=1` 的条数；上线前/无 `class_id` 的历史答卷不会计入。
5. 学情页（`TeachingMapper#listClasses`）按答题时班级聚合：新答卷用 `a.class_id`，老数据 `class_id` 为空时回退当前主组；`LEFT JOIN t_dept d ON d.id = COALESCE(a.class_id, u.dept_id) AND d.dept_type='class' AND d.is_deleted=0`，输出 `COALESCE(d.id,'')` / `COALESCE(d.name,'未分组')`，`GROUP BY COALESCE(a.class_id,u.dept_id), d.id, d.name`。只有真实 class 节点才算班级，org 组/已删班/找不到的归「未分组」。

### 按班查看与导出（P4）

1. 查询字段：`AnswerQuery.classId` / `DownloadQuery.classId`（`t_answer.class_id`，答题时所在班级）。普通 `GET /api/answer/list` 传 `classId` 时只在原有项目数据范围内再过滤班级；不改变 `listAnswer` 的行级范围。
   `AnswerQuery` 另支持 `createByName`（姓名模糊，命中 `answerer_name` 快照或用户表姓名）、`minScore`/`maxScore`（`exam_score` 闭区间）、`gradeStatus`、`startTime`/`endTime`——数据页的过滤条就是这套参数，`pageSize=-1` 时一次拉全量在前端翻页。
2. 按班报表：`AnswerService#listAnswerByClass` 必须同时有 `projectId + classId`；它**不套** `canManageProject`、也不加 `create_by=当前用户`，返回该班全部已提交答卷，并批量回填 `AnswerView.createByName`。可见性由调用方 `ClassService#assertVisible` 负责。
3. 接口：`GET /api/teaching/classes/answers?projectId=&deptId=&current=&pageSize=`（`project:report` 或 admin + `assertVisible`），返回 `PaginationResponse<AnswerView>`；`deptId` 是班级 id。
4. 按班导出：`AnswerService#downloadByClass` 只导出该班 `class_id` 命中的答卷，走真源 JSON（不做 `t_answer_item` 投影优化）；只支持 `type=answer`，附件按班导出会报「按班级导出暂只支持答卷」。
5. `/api/answer/download` 分流：带 `classId` → 先 `classService.assertVisible(classId)` 再 `downloadByClass`（不套项目协作者过滤，也不再使用 `@EnableDataPerm`）；不带 `classId` → 仍按 `projectPartnerService.getProjectPerms()` 校验项目数据范围（等价原注解）。两条路都要先过导出密码/一次性 token。
6. 新端点：`POST /api/answer/export/token`（`answer:export`）用导出密码换一次性 token，返回 `{exportToken, expiresIn}`；班级答卷抽屉用它。通用数据页导出仍调用旧的 `/api/repo/export/token`（两处共用 `ExportGuardService`，行为一致，但调用路径尚未统一）。
7. **历史数据**：`t_answer.class_id` 是 P1 之后才写入；`class_id` 为空的历史答卷不会出现在按班列表/导出里（学情概览可能按主组回退显示，两个口径会不一致）。

### 匿名答卷（P6）

1. 数据：`t_answer` 新增 `anonymous_subject_id`（`t_anonymous_subject.id`，登录用户为 NULL）与 `is_anonymous`（1/0，默认 0）；新表 `t_anonymous_subject` 只有 `id / token_hash / create_at / last_seen_at / expires_at`，迁移见 `scripts/nas/migrate/33-anonymous-answer.sql`。
2. 身份：`AnonymousIdentityServiceImpl` 在公开答题页未登录且项目 `answerSetting.loginRequired != true` 时写 `sk-anon` cookie（HttpOnly、SameSite=Lax、Secure=request.isSecure、path=/、90 天）；cookie 只放 32 字节随机 token，库里只存 SHA-256，过期主体靠 `purgeExpired()` 清理。
3. 提交：`SurveyApi#loadProject` 先 ensureSubject；`AnswerServiceImpl#createAnswer` 再兜底 ensure，并写 `create_by=null`、`is_anonymous=1`、`anonymous_subject_id=<subject>`；已登录、教职工、白名单伪身份保持原 `create_by` 逻辑。`updateAnswer` 不重算匿名标识（与 `class_id` 同原则），否则第二次保存会把匿名改成非匿名。
4. 找回/认领：`GET /api/public/anonymous/answers?projectId=` 未登录按 `sk-anon` 主体、登录按 `create_by` 返回 `List<PublicAttemptView>`（`answerId / examScore / createAt`），没有身份返回空。`POST /api/public/anonymous/claim` 必须登录；把当前 cookie 主体的匿名答卷改成 `create_by=userId`、`is_anonymous=0`、`anonymous_subject_id=null`，按 `ClassResourceService#resolveForStudent` 重算 `class_id`、重新分配 `attempt_no`（避免撞唯一键），返回认领条数。
5. 管理端可见性（2026-11 修复）：`listAnswer` / `downloadSurvey` / `ReportServiceImpl` 都支持 `includeAnonymous`；数据页默认「含匿名」，概览/报表/导出跟随同一口径；导出「提交人」优先写 `answerer_name`，没有姓名时匿名答卷才写「匿名」。班级链接匿名带 `class_id`，因此 `listAnswerByClass` 与班级资源统计也能看到，但只显示「匿名」标识。`listAnswer` / `ReportServiceImpl` 的 API 默认仍是 `false`（旧调用方兼容），`downloadSurvey` 不传时默认包含。`listAnswerByClass` / `downloadByClass` / `downloadAttachment` 仍不含匿名（匿名答卷 `class_id` 为 NULL，无法按班归属）。
6. 统计：`listAnswersForStat` 与 `ProjectStatisticsService` 包含匿名答卷，选项配额/投票/公开统计按实际提交计数；`ReportServiceImpl` 的 `includeAnonymous` 由管理端传 true。`ProjectServiceImpl` 的项目列表/回收站 total 也包含匿名。班级资源面板/班级学情仍不含匿名（按 `class_id` 归属）。
7. 成绩单归属：匿名答卷没有 `create_by`，`PublicAnswerSubmitter` 提交成功后写 `rd_result_<projectId>` cookie（HttpOnly、7 天），`AnswerLookup` 在 `rd_answer_id_` 之外接受它，用于成绩单/结果页/「我的答卷」回看；`rd_answer_id_` 仍只负责随机卷续答，不复用。
8. 已知限制：匿名身份只靠 cookie + 前端 localStorage，**换设备/清 cookie/历史匿名数据找不回**；`claim` 只认当前 cookie 主体，不自动合并多个匿名主体。匿名答卷在管理端可见，但详情不显示身份，导出只有「匿名」标识。
9. 保留期清理（P7）：系统设置 `SystemInfo.SystemSetting` 有 `anonymousCleanupEnabled`（默认开）、`anonymousRetentionDays`（默认 90，夹到 1~3650）与只读的 `anonymousLastCleanupAt/Count`。`AnonymousCleanupService#cleanupDaily` 每天 03:30（`@Scheduled`、`@EnableScheduling`）调用 `purgeOlderThan`；关闭时跳过。`purgeOlderThan(days)` 只删 `is_anonymous=1` 且 `create_at < cutoff` 的答卷，走 `@TableLogic` 逻辑删除；主体下没有剩余匿名答卷时物理删 `t_anonymous_subject`。管理员可在系统设置「匿名答卷」Tab 点「立即清理」，走 `POST /api/system/anonymous/cleanup`（`system:setting:update` 或 admin，返回 `{deleted:n}`）；清理后写回 last 字段并清 `commonCache`。
10. 班级链接归属（2026-11）：`ProjectQuery.classToken` / `AnswerRequest.classToken` 从公开页透传，`AnswerServiceImpl` 调 `ClassResourceService#resolveShareToken` 反查，前端不能直接传 `classId`。token 存在 `t_class_resource.share_token`，按班级 × 考试生成；匿名答卷写 `class_id` 后进本班列表/统计，普通链接匿名仍为 NULL（总面板「未归属」）。登录学员用别班 token 会被拒绝。

### 作答轮次（attempt_no）

同一项目 + 同一答题人可以有多份答卷（补考、重做），`t_answer.attempt_no` 从 0 开始编号，与
`(project_id, create_by, attempt_no)` 唯一键一起，把交卷幂等从进程内 15 秒窗口升级成**数据库裁决**。

- 写入：新建答卷时 `AnswerAttemptAllocator#next` 取「当前最大值 + 1」；算最大值时**包含已逻辑删除的答卷**——
  否则删掉再交会重新拿到一个被占用的序号、直接撞唯一键。多实例并发算出同一个序号时由唯一键裁决，
  落库失败的那条回滚后按 `(project_id, create_by, attempt_no)` 回读赢家；匿名答卷认领（claim）时也要重算轮次。
- 下发：`AnswerView.attemptNo` 随 `/api/answer/list`、`/api/teaching/classes/answers`、批改详情一起返回；
  前端显示时 **+1**（库里从 0 开始，给人看是「第 1 次」）。数据页表格目前不显示这一列，班级答卷抽屉与批改抽屉显示。
- 筛选/导出：`AnswerQuery.attemptNo` 可按轮次过滤列表；`DownloadQuery.attemptNo` 让 Excel 明细与 PDF/长图只导出指定轮次，
  `attemptNo > 0` 的单份产物文件名会追加 `_第N次`。
- 历史不改：重新提交只新开一条答卷，不回写已有答卷的 `attempt_no`。

### 人工批改（2.2.1）

主观题（`attribute.examAnswerMode = manual`）原来只有开关、没有实现：`AnswerScoreEvaluator` 没有 manual 的 evaluator，交卷恒 0 分。2.2.1 补齐了整条链路。

**数据**：`t_answer.grade_status`（`none`/`pending`/`graded`）、`graded_by`、`graded_at`；新表 `t_answer_grade`（`answer_id + question_id` 唯一，存 `score` / `comment` / `grader`）。分数本身仍汇总进 `exam_info.questionScore`，所以成绩单、报表、导出读的地方一行都不用改。

**口径（服务端强制）**：
- **只有 manual 题允许人工给分**，其它题传分直接 400 —— 客观题有确定答案，让人改只会引入错误；
- **三处必须一起写**：`t_answer.exam_score`、`exam_info.questionScore`、`t_answer_item.score`。漏掉投影那处，就会出现「成绩单 74 分、报表平均分还是 40 分」。
- 状态机：交卷时卷内有 manual 题 → `pending`；所有 manual 题都有分 → `graded`；**学生重新提交 → 回 `pending` 并清空 `t_answer_grade`**（旧批改作废）。
- 学生端：`grade_status != graded` 时 `loadExamResult` / `listPublicAttempts` 都**不下发 examScore**，避免学生把「客观题部分分」当成最终成绩。

**接口**：`GET /api/answer/grade/list`（待批改，认 `gradeStatus` 过滤）、`GET /grade/detail`（默认剥掉 `examCorrectAnswer`）、`POST /api/answer/grade`、`POST /grade/reset`

**AI 批量批改**（`POST /api/ai/grade/batch`，答卷数据页「批量 AI 批改」或对话框一句「把这个班没批的卷子批了」）：
只取 `pending` 的正式答卷、只补 `score == null` 的主观题（**已有分数绝不覆盖**），题目必须有参考答案与分值；
写入走同一个 `AnswerGradeService#submit`，审计照常记 `ANSWER_GRADE`（操作人=发起人）；
返回 24 小时有效的 `undoToken`，`POST /api/ai/grade/undo?token=` 只清这次写入的分数。详见 [ai](./ai.md)。；权限 `answer:grade or admin`。前端入口在数据页行操作「批改」（`pending` 时显示）+ 顶部「待批改」筛选。

**交卷侧钩子**在 `AnswerScoringService#beforeSaveAnswer` 末尾（`AnswerGradeService#onSubmitted`），不是 `AnswerServiceImpl` —— 那是 create/update 的唯一共同入口。

### 答卷导出（2.2.1，2026-11 扩成多格式）

班级答卷抽屉里除了 Excel 明细，还能导出四种产物（三种每人一份、成绩确认单整班一张表），整体打成一个 ZIP：

| outputs | 产物 | 用途 |
|---|---|---|
| `answerPdf` | `成绩单/<姓名>.pdf` | 现有「问卷星成绩单」版式：分数卡 + 逐题得分 + 可选解析 |
| `answerSheetPdf` | `答题卷/<姓名>.pdf` | **答题页还原**：题号/题干/选项方框（选中实心）、填空与简答原文、签名与上传图片，不标对错、不显示每题得分 |
| `answerImage` | `长图/<姓名>.png` | 上面那份答题卷的**整页纵向长图**（150 DPI，省纸、可直接发微信；页脚会关掉，免得落在图片中间） |
| `confirmSheetPdf` | `确认单/成绩确认单-<班级或项目>-<时间>.pdf` | **成绩确认单（整班一张表）**：每人一行（序号/姓名/[班级]/总分/客观/主观/是否及格），签名列留空手写；单班 A4 纵向（无班级列）、跨班自动横向，超页重复表头 |

- 一次任务可以同时要多种格式（`outputs: [...]`），只建一个任务、只轮询一份进度；ZIP 内**总是按格式分子目录**。
- **确认单是「每班一份」而不是「每人一份」**：名册在逐份渲染之外单独生成（`AnswerConfirmSheetExporter#renderRoster`），15 人一页放得下，30 人自动翻页并重复表头；`filesWritten` 只 +1，`done` 仍按答卷份数计。
- **签名题 / 上传题图片总是包含**（`includeImages` 已废弃，传什么都按 true 处理）；「附解析」仍可关，考试期间别开。
- **确认单的名册列跟着班级数走**：单班只有「序号/姓名/总分/客观/主观/是否及格/考生签名」7 列（A4 纵向），
  跨班才多出「班级」列并转横向；文件名是 `成绩确认单-<班级名或项目名>-<yyyyMMddHHmm>.pdf`。
  名册不带「第几次作答」，轮次只在单人版成绩单/答题卷的抬头里出现。
- **单份产物文件名带轮次**：`attemptNo > 0`（即第 2 次及以后）时，成绩单/答题卷/长图文件名会追加 `_第N次`，
  否则补考的多份文件在同一个 ZIP 里只能靠 `(2)`/`(3)` 后缀区分，看不出是哪一轮（`uniqueEntryName` 只防重名，不带语义）。
- 数据页（`/survey/:id/data`）同一个入口：勾选若干份就只导这几份，不勾选就按当前筛选（班级 / 时间 / 状态 / 分数段）导。

- 接口：`POST /api/answer/export/pdf-job`（body 可带 `outputs`）建任务 → `GET /{id}` 2 秒轮询进度（没有 SSE/WebSocket，只能轮询）→ `GET /{id}/file` 下载 → `DELETE /{id}` 取消；权限 `answer:export` + 一次性导出 token。
- **范围**（2026-11 起）：`classId` 可空，支持 `ids`（勾选导出）与 `startTime/endTime`（时间段）任意组合；
  `classId` 有值仍走 `classService.assertVisible`，为空改走 `AnswerAccessGuard#assertProjectAccess`（管理员 / 项目所有者 / 协作者），
  **不能**退化成「班级可见即可导整卷」——否则学员凭一次指派就能打包整场答卷。`ids` 不传 = 不限（整卷）。
- **筛选口径与页面逐条一致**（2026-11）：`gradeStatus / createByName / minScore / maxScore / includeAnonymous`
  和 `classId / ids / startTime / endTime / attemptNo` 一样固化进任务快照（`AnswerPdfJobServiceImpl#specOf`），
  取数走同一个 `baseWrapper`，条件与 `AnswerServiceImpl#listAnswer` 相同：批改状态按 `grade_status`、姓名按
  `answerer_name like` + `t_user.name` 反查（两条用括号 OR 包住）、分数段是 `exam_score` 闭区间、仅实名按
  `is_anonymous=0`；空值一律 = 不限。两个前端入口都会带上当前筛选（数据页 `ExportModal` 用 `filters`，班级抽屉用列表的
  状态 / 姓名，并把列表的时间范围预填进导出设置）。**选「仅勾选」时只按 `ids` 取，不再叠加任何筛选**。回归见
  `AnswerPdfJobFilterScopeTest`（断言生成的 SQL 片段与绑定参数）。
- 异步而不是同步：50 份 × 100 题在 4 核机器上要 25~50 秒，同步会撞反代 60 秒超时。
- **并发**跟系统设置 `answerPdfConcurrency`（1~2，默认 1，`mergeSysInfo` 里夹紧）；队列 2，满了返回中文提示。每份之间 `sleep 30ms` 主动让 CPU 给答题页。
- **考试期间暂停**：`pauseAnswerPdfDuringExam`（默认开）时检测到有活跃考试就拒绝建任务并给出明确提示；Excel 明细不受影响。
- **字体**：`classpath:/fonts/answer-pdf.ttf`（霞鹜文楷 v1.530 子集，OFL-1.1，25.9MB → 12.6MB，覆盖 U+4E00–9FFF）。启动时读成 `static byte[]` 缓存一次；每份 PDF 各自 `PDType0Font.load(..., true)` 子集嵌入（PDFBox 的字体对象不能跨文档复用）。**缺字体会抛明确中文错误**，不会静默出一个方块 PDF。
- 后端容器是 alpine，只有 `ttf-dejavu`，**没有任何中文字体** —— 所以字体必须随 jar 走。
- 结果行用文字（回答正确/部分正确/回答错误/待老师批改）而不是 ✓/✕：字体子集不含 Dingbats，缺字会让 PDFBox 抛异常。
- **答题卷的选项方框是矢量画的**：字体子集同样不含 □/■（U+25A1/U+25A0），直接 showText 会被 sanitize 换成「·」，所以选中/未选靠描边与填充区分。
- **成绩确认单的及格线默认是「卷面满分 × 60%」**（保留 1 位小数）：满分 120 → 72 分，满分 50 → 30 分；
  取不到满分（题目都没配分值）才回退绝对值 60，显式传 `passScore` 仍然优先。单张上写作「及格线 72 分（满分 120 的 60%）」，
  名册副标题同一口径。卷面满分来源：`ConfirmOptions.maxScore`，其次由 `AnswerView.examInfo` + 卷面 schema 汇总。
- 单人版确认单（`renderConfirmSheet`，一页 A4、带逐题得分与签字栏）保留为兜底 API，正常导出走不到；将来若要做「每人一页签字」，直接复用即可。
- 产物落 `{file-storage.local.root-path}/export/{jobId}.zip`，**24 小时**后由 `@Scheduled` 每小时清一次（含进程重启后 JOBS 丢失的孤儿文件）。

### 文件生命周期（2.2.1）

答卷附件（手写签名、上传题图片）和题面富文本图片是两套清理逻辑，不要混：

| 触发 | 行为 |
|---|---|
| 答卷进回收站（逻辑删） | **不动文件**——还能恢复，恢复后签名图还在 |
| 答卷**彻底删除** | `batchDestroyAnswer` → 事务提交后 `FileService#deleteByAnswers`（只删 `ANSWER_ATTACHMENT`） |
| 项目进回收站 | `deleteByOwner` 会**刻意跳过** `answer_id` 非空的答卷附件 |
| 项目**彻底删除** | `batchDestroyProject` → 事务提交后 `FileService#purgeProjectFiles`（含答卷附件） |
| 题库删除 | `deleteByOwner("repo", ...)`，走 `t_file_ref` 引用计数 |
| 匿名答卷逻辑删 | 不动文件 |
| 匿名**物理清理**（开关 `anonymousPurgeEnabled`，默认关） | 物理删答卷 + 附件，延迟 `anonymousPurgeDelayDays`（默认 7 天） |
| 孤儿兜底 | `FileOrphanCleanupService` 每天 03:47：`answer_id` 指向不存在答卷的、以及超 7 天从未绑定答卷的上传件 |
| PDF 产物 | 24h TTL |

**为什么文件删除要放到事务提交之后**：物理文件删掉是不能回滚的。先删行再删文件，删行失败时文件还在（浪费空间而已）；反过来就是「文件没了但答卷还在」，那是坏数据。

### 答题人姓名（2.2.1）

成绩单与 PDF 抬头需要显示答题人。字段是 `t_answer.answerer_name`（交卷时快照），**取值优先级**：

1. 卷内自带的姓名题（`FillBlank`/`Textarea` 且标题含「姓名」「名字」）—— 有它就用那道题的答案，答题页不再显示顶部输入框；
2. 答题页顶部的「答题人」输入框 —— **只在匿名答题且卷内没有姓名题时出现**；
3. 登录账号的 `t_user.name` —— 后端在 `resolveAnswererName` 里兜底。

`answerSetting.answererNameRequired`（默认 false）控制必填：只拦**手动交卷**，自动交卷（到点/切屏超限）必须放行，否则没填姓名会把整卷卡在本地。

数据页「答卷人」列按 `answerer_name` → 登录用户名 → `create_by` 前 8 位 → 「匿名」的顺序回退：匿名答卷只要填过姓名就显示姓名，并额外带一个「匿名」标签（2026-11 修复；此前只要 `is_anonymous=1` 就直接渲染「匿名」，把已快照的姓名丢掉了）。

## 修改指南

### 改判分规则

1. 先改 `AnswerScoreEvaluator`：新增/调整 `Evaluator`，确认 `support` 条件与 `eval` 的 0 分边界。
2. 同步 `SurveySchema.ExamScoreMode` 枚举、`client/src/schema/types.ts` 的 `ExamScoreMode`，以及编辑器属性面板的计分方式选项。
3. 判分 schema 只能来自 `trustedScoreSchema`（服务端快照/项目 schema），不要改成请求体里的 `answer.survey`，否则客户端可伪造 `examCorrectAnswer` 刷满分。
4. 用一份含单选/多选/填空的考试分别测 4 种模式，再测"未作答"必须 0 分且不进错题本。

### 新增答卷字段/接口

1. 后端：`Answer` 实体 → `AnswerRequest` / `AnswerView` / `AnswerQuery` → `AnswerViewMapper` → `AnswerServiceImpl`。
2. 数据库：改 `init-mysql.sql` 的 `t_answer`，同时在 `scripts/nas/migrate/` 加幂等迁移；有数据的库不要重跑 init。
3. 前端：`client/src/schema/project.ts` 的 `Answer` 类型、`Data.tsx` 的列/详情、`ExamResult.tsx` 的展示。
4. 如果字段参与导出，同步 `SchemaHelper.parseColumns` / `AnswerExporter#export`。

### 改导出/回收站

1. 导出权限在 `AnswerApi#download`（`answer:export`）；数据范围分流：带 `classId` 走 `classService.assertVisible` + `downloadByClass`，不带 `classId` 走 `assertProjectExportAllowed`（等价原 `@EnableDataPerm`）。密码/token 在 `ExportGuardService`，班级导出用 `POST /api/answer/export/token`。
2. 回收站恢复/彻底删除分别在 `AnswerApi#restoreAnswer` / `batchDestroyAnswer`；`batchDestroy` 是物理 DELETE，改动前确认审计与备份要求。
3. 删除/恢复整批答卷时，`assertAnswersAccess` 会按答卷所属项目逐个校验，不能只校验第一个 id。

## 权限与数据范围

| 动作 | 权限 | 数据范围 |
|---|---|---|
| 匿名提交公开问卷 | 无（`/api/public/**` permitAll） | 未登录 + 项目 `loginRequired!=true`；写 `sk-anon` 主体与 `is_anonymous=1`，不写 `create_by` |
| 匿名找回 | 无（公开） | 只按当前 `sk-anon` cookie 主体；返回 `PublicAttemptView`，不返回主体 id/token |
| 匿名 claim | 登录（无额外权限点） | 只认当前 cookie 主体；重算 `class_id`/`attempt_no`，不合并其他主体 |
| 匿名清理设置/立即清理 | `system:setting:update` 或 admin | 开关/保留天数；`POST /api/system/anonymous/cleanup` 返回删除条数；只删匿名答卷 |
| 答卷列表/回收站 | `answer:list` + `@EnableDataPerm` | 管理员/项目 OWNER/COLLABORATOR（含组授权）看全部；其他登录用户只看 `create_by=自己`；管理端 UI 默认 `includeAnonymous=true`，API 默认 `false` |
| 查看单份 | `answer:detail` | `assertAnswerAccess`：本人 / 项目管理者 / admin |
| 补录 | `answer:create` + `@EnableDataPerm` | 项目管理者 |
| 修改 | `answer:update` | 本人或项目管理者；后台编辑会强制沿用原 `projectId` |
| 删除 | `answer:delete` | 项目管理者；删除进回收站 |
| 恢复 | `answer:restore` 或 admin | 项目管理者 |
| 彻底删除 | `answer:delete` | 项目管理者；物理删除 |
| 通用导出（不带 `classId`） | `answer:export` + 导出密码/token | 项目管理者（`getProjectPerms()`，等价原 `@EnableDataPerm`） |
| 按班查看答卷 | `project:report` + `classService.assertVisible(deptId)` | 班级可见即可看本班全部，不要求项目协作者 |
| 按班导出答卷 | `answer:export` + `classService.assertVisible(deptId)` | 只导出该班 `class_id` 命中的**非匿名**答卷；只支持 `type=answer` |
| 导入数据 | `answer:upload` | 项目管理者 |
| 报表 | `project:report` + `@EnableDataPerm` | 项目管理者/admin；`includeAnonymous=true` 时计入匿名（管理端默认 true） |

### 班级级读权限（2026-11）

老师把考试分配给「自己带的班」（`t_class_resource`）之后，即使不是项目协作者，也能看这个班的答卷与未交名单。
范围只限这些班：`listAnswer` 会追加 `class_id IN (...)`，PDF/长图/确认单任务在创建时把班级范围固化进 `ExportSpec.classScope`，
批改列表同样按班级过滤，批改详情/提交/重置走逐份 `assertAnswerAccess`（不能顺着 projectId 打开别班答卷）。
管理员与项目所有者/协作者仍是项目级全量。数据页 / 报表这类带 `@EnableDataPerm` 的接口也认这条：`ProjectPartnerService#hasProjectAccess` 先看协作者缓存，再实时查班级分配，否则老师从考试列表点「数据」会 403。
## 坑与已知限制

- **题面图/富文本图必须受尺寸约束**：`QuestionImageUploader.IMG_STYLE` 给新图片统一带 `max-width:100%;height:auto;max-height:360px;object-fit:contain`；`RichTextContent` 统一加点击放大（antd Image 预览，支持缩放/旋转/移动端手势）。`.sk-question-rich img` 在 ≤767.98px 时 max-height 240px，题干行在该断点换行，让图片占满可用宽度。改渲染层时不要去掉这些类名或 lightbox。
- **预览模式要把 `preview=1` 透传到后端**：`PublicAnswer` 的 `/api/public/projectOutline` 与 `/api/public/question` 都必须带 `preview: previewMode`，否则 `PublicProjectLoader#isPreviewAllowed` 看不到 preview，草稿卷会被当成「已暂停回收」。只在前端判断 `previewMode` 不够。
- **答题页的 hook 绝对不能写在提前返回之后**（2026-11-17 线上白屏事故）：`PublicAnswer` 里有
  6 处提前返回（loading / fatal / 需要密码 / 需要登录 / 无 project / 已提交结果），首屏
  `loading=true` 会先返回；任何写在它们之后的 `useMemo/useState/...` 都会让第二次渲染多出一个
  hook，React 直接抛 #310「Rendered more hooks than during the previous render」，整页白屏。
  当前 `nameQuestion` 已改成普通 `find`——加新逻辑时请要么用普通计算，要么把 hook 提到所有
  提前返回之前。

- **统计有两条路径，且会自动切换**：`t_answer_item` 覆盖了该场全部答卷时走 SQL 聚合（`AnswerItemMapper` + `ProjectStatHelper.statFromProjection`），否则回退到内存算法。判断条件是 `COUNT(DISTINCT answer_id) >= COUNT(*)`，所以「未回填 / 回填中 / 已回填」三个阶段统计数字都不会变少。回填是 `AnswerItemBackfill`，用 `surveyking.answer-items.backfill=true` 触发一次（幂等，可重跑）。覆盖判断看 `t_answer.items_synced`（每份处理过就置 1），不要改成「投影表行数」——没有选项答案的答卷展开后是 0 行。
- **投影表是派生数据**：`t_answer.answer` 才是真源，`t_answer_item` 丢了可以随时重建。交卷与回填都走 `AnswerItemProjector.rebuild`，保证两条路径产出一致；投影写入失败只 warn，不让交卷失败。
- **统计接口的权限注解必须写在 Controller**：统计接口的 URL 前缀是 public（实际路径 `/api/report/statistics`），但统计暴露答卷分布。`@PreAuthorize` 写在 `SurveyServiceImpl` 上不生效（JDK 动态代理只看接口注解），已改到 `SurveyApi.statProject`。
- **导出并发受限、统计不读整卷快照**：导出走 `EXPORT_POOL`（2 并发 + 队列 4，队满返回中文错误而不是把 JVM 拖死）；统计走 `listAnswerForStat`，只 SELECT `answer` 等必要列，不再把每份答卷的整卷 `survey` 读进堆（该列有值时是整卷 JSON，100 题约 30~80KB；当前线上多数行是 NULL，写入路径见 `SurveyServiceImpl` 的随机卷快照）。给 `listAnswer` 加字段时注意：不要把 `survey` 加回统计路径，否则单场 500 份的统计会重新变成几百 MB 的临时对象。
- **报表可能把随机卷快照算进总数**：`ReportServiceImpl.getData` 按 `project_id` 取全部 `t_answer`，不过滤 `answer IS NULL`。`RandomSurveyProcessor` 创建随机卷快照时会先写一条没有 `answer` 的答卷（`saveAnswer` 会把 `tempSave` 默认成 1），因此报表总数和逐题统计可能包含这些空记录；`parseAnswer` 对 null `answer` 也没有防御，极端情况下会 500。项目列表的 `total` 也按 `temp_save=1` 计数，同样会把快照算进去。
- **数据页全量进内存**：`Data.tsx` 固定 `pageSize=-1`，筛选/排序/分页都在前端。答卷上万条后首屏会明显变慢，需要改成服务端分页 + 服务端排序。
- **彻底删除不清理附件**：`batchDestroyAnswer` 只执行 `DELETE FROM t_answer`，没有看到删除 `t_file` 或物理附件的代码；回收站提示"附件也会一起清掉"与当前实现不完全一致，需另行确认/补清理任务。
- **导出 token 在内存里**：`ExportGuardService` 的 token 存在 `ConcurrentHashMap`，60 秒过期、用一次即失效、绑定用户；后端重启或多实例部署会失效/互不认。不要把它当持久下载链接。
- **旧的 `exportPassword` 参数仍兼容**：`AnswerApi#download` 同时接受 `exportToken` 和 `exportPassword`，优先 token。密码出现在 URL 会进访问日志，前端应继续走"先换 token"。
- **匿名答卷默认包含（2026-11 起）**：数据页/概览/报表/通用导出默认 `includeAnonymous=true`，导出「提交人」优先写答卷人姓名、没有姓名时写「匿名」；`listAnswer` / `ReportServiceImpl` 的 API 默认 false 以兼容旧调用方。班级维度仍排除匿名（`class_id` 为 NULL），按班导出/班级资源面板/班级学情不受影响。
- **匿名身份只靠 cookie + localStorage**：`sk-anon` 只存在当前浏览器；换设备/清 cookie/隐私模式/历史匿名数据都找不回。`claim` 只处理当前 cookie 主体，不自动合并多个匿名主体；`purgeExpired()` 仍负责 cookie 主体过期清理，但未接调度；按保留天数的清理由 P7 的 `purgeOlderThan`/`AnonymousCleanupService` 负责。
- **匿名清理只做逻辑删**：`purgeOlderThan` 与 `purgeExpired` 都走 `@TableLogic`，给 `t_answer.is_deleted=1`，不物理清 `t_answer`，也不清 `t_answer_item` 投影/附件；需要释放空间要另做物理清理。
- **保留期清理的配置默认/边界**：`anonymousCleanupEnabled` 默认开启（缺省/空也视为开），`anonymousRetentionDays` 默认 90、夹到 1~3650；`anonymousLastCleanupAt/Count` 只由任务写，`mergeSysInfo` 不接收客户端值。
- **清理任务没有分批/索引保障**：`purgeOlderThan` 一次查 id/subject + 一次按 `is_anonymous/create_at` 删，量大时可能长事务/锁表；要按 id 分批或补 `(is_anonymous, create_at)` 索引。
- **定时任务是容器时区**：cron `0 30 3 * * ?` 按 JVM/容器时区，不是用户本地时区；跨时区部署要设 `TZ` 或改 cron。`runNow` 读整行再写回 last 字段，极低概率覆盖并发保存的设置。
- **`class_id` 与匿名互斥**：匿名答卷 `class_id` 为 NULL，按班报表/资源面板/班级答卷抽屉都不会包含；claim 时才按当前班级资源重算。
- **公开匿名接口没有权限注解**：`/api/public/anonymous/*` 依赖 `/api/public/**` permitAll；只校验 cookie/登录态，不要把它们当管理接口，也不要在返回体里暴露 token_hash/subject 内部字段。
- **新增 `t_answer` 统计 SQL 先想清匿名口径**：数据页/报表看 `includeAnonymous`；答题限次/幂等/配额统计不要默认排除匿名，需要「仅实名」时显式 `excludeAnonymous`；班级维度不要混入匿名。
- **按班查看/导出绕过项目协作者过滤**：`/api/teaching/classes/answers` 与 `/api/answer/download?classId=` 只要求 `project:report`/`answer:export` + 班级可见（`classService.assertVisible`），不要求项目所有者/协作者；任何能看这个班的老师都能看/导出该项目的本班答卷。
- **按班列表只认精确 `class_id`**：历史答卷 `class_id` 为空时不会出现在按班列表/导出；学情概览可能按 `COALESCE(class_id,dept_id,'')` 回退主组显示，出现「概览有数、抽屉为空」是正常现象。
- **按班导出只支持答卷**：`downloadByClass` 对 `type != answer` 报「按班级导出暂只支持答卷」；附件按班导出未实现。且它走真源 JSON，不做 `t_answer_item` 投影优化。
- **班级答卷抽屉没有导出密码输入**：`downloadClassAnswers` 调 `/api/answer/export/token` 时传空 body；系统配置导出密码后会失败，需补密码输入或改走无密码场景。
- **通用导出仍走旧 token 端点**：数据页 `Data.tsx` 仍调 `/api/repo/export/token`，班级抽屉才用新 `/api/answer/export/token`；两者共用 `ExportGuardService`，行为一致但调用路径尚未统一。
- **分页查询的时间参数必须带 `@DateTimeFormat`**：`AnswerQuery.startTime/endTime` 是 `java.util.Date`，前端传 `yyyy-MM-dd HH:mm:ss`；少了注解 Spring 会按默认格式解析失败，**整个列表接口 400**（2026-11 补过这一处，新增时间参数照抄）。
- **导出口径必须跟筛选条一致**：`DownloadQuery` 现在也有 `gradeStatus / createByName / minScore / maxScore / includeAnonymous`，`downloadSurvey` 与 `downloadByClass` 都要把它们透传进 `AnswerQuery`；漏一个就会出现「页面筛了 60 分以下、Excel 导出一整场」。PDF / 答题卷 / 长图 / 确认单走的是另一条异步链路（`AnswerPdfJobServiceImpl#baseWrapper`），必须**同样**加上这组条件——2026-11 之前它只认 `classId/ids/时间`，是「导出文件与屏幕不一致」的已知隐患，现已补齐并由 `AnswerPdfJobFilterScopeTest` 盯住。
- **`AnswerQuery.classId` ≠ 按班报表**：普通 `GET /api/answer/list?classId=` 仍在原项目数据范围内过滤；只有 `listAnswerByClass` 才按班级放开到「本班全部」。
- **`tempSave=0` 的草稿不在列表里**：`listAnswer` 有 `isNotNull(Answer::getAnswer)`，未提交/仅暂存的记录不会出现在数据页；不要用答卷列表判断"有没有人打开过"。
- **`answer:attach` 没有接到接口**：答题页附件走公开 `POST /api/public/upload`，管理侧导入走 `answer:upload`；权限目录里的 `answer:attach` 目前只是注释约定，改附件权限时要一起确认。
- **成绩单逐题对错是前端预览**：`ExamResult.tsx` 用 `utils/scoring.ts` 自行比对，最终分数以服务端 `exam_score` 为准；`manual` 模式会标"待人工评分"，不会假装判过。
- **公开查询与普通答卷共用 `t_answer`**：`PublicQuery` 的修改走 `validateAndMergeAnswer`，字段权限由 `ProjectSetting.PublicQuery.fieldPermission` 控制；改答卷结构时要同时看 `PublicQueryService#getQueryResult` / `filterAnswerByFieldPermission`。
- **导出读投影（S2-4）**：`downloadSurvey` 先判断 `t_answer_item` 是否覆盖全部答卷（按 `items_synced`），覆盖时只查瘦列并用 `AnswerItemAnswerRebuilder` 重建 `answer`，未覆盖自动回退 `t_answer.answer` JSON。新增答案字段时 `AnswerItemProjector` 要同步写 `value_json`，否则导出会缺值。
- **交卷幂等靠数据库唯一键（S1-3）**：`(project_id, create_by, attempt_no)` 唯一，`AnswerAttemptAllocator` 分配序号，`DuplicateKeyException` 时回读赢家；`create_by` 为 NULL 的纯匿名提交不受约束（仍靠设备限频）。
- **`class_id` 只在新答卷写入**：更新答卷不重算；匿名/教职工/练习伪项目为 NULL。用 `class_id` 做统计时只能覆盖新数据，历史数据要回填或明确排除。
- **学情改成 class_id 优先、老数据回退主组且只认真实班级**：`TeachingMapper#listClasses` 用 `COALESCE(a.class_id, u.dept_id)` 做 JOIN 条件，但 SELECT 只取 `COALESCE(d.id,'')`；`d.dept_type='class' AND d.is_deleted=0` 不满足时归「未分组」。新答卷换班后仍算原班，老数据算到当前主组（若主组是 org 或已删，归未分组）。
- **班级资源面板答卷数 ≠ 班级全部答卷数**：只算 `temp_save=1` 且 `class_id` 命中的新答卷；与学情页按 `class_id` 聚合的数字对新数据基本一致，但老数据回退主组、历史 `class_id` 为空时仍可能对不上。
- **公开链接上的 projectId 不可信**：`PublicQueryService#loadQuery` / `getQueryResult` 与 `PublicSurveyExtrasService#loadExamResult` 拿到不存在的项目时，2026-11-09 之前会直接解引用 `project` 抛 NPE、被全局兜底成 500；现在统一回 7000（查询链接失效）与 4004（项目不存在）。新增公开端点时第一件事也是判 `project == null`。

## 验证

```bash
cd server && ./gradlew :shared:test   # 9 个单元测试：统计两路径一致、权限目录、扁平化
cd client && npm run check
python scripts/dev/smoke-api.py --skip-write
npm run docs:check
```

手工回归：

1. 学员提交一份含单选/多选/填空的试卷，成绩单总分 = 各题得分之和；未作答题目 0 分且不出现在错题本。
2. 关闭"允许修改答案"后再提交同一份，后端返回 4020，前端提示"未开启允许修改答案"。
3. 数据页新增/编辑/删除一份答卷，回收站能恢复，彻底删除后列表与回收站都不再出现。
4. 配置导出密码：错误密码报"导出密码错误"；正确密码换 token 后能下载；同一 token 第二次应失效。
5. 报表打开不白屏，每日趋势与答卷总数对得上（若开启随机抽题，先确认快照行是否被计入）。
6. 学生 A 在班级 X 交一份新答卷后查库：`SELECT id, project_id, class_id, temp_save FROM t_answer WHERE id='<answerId>';` 的 `class_id` 应等于 X；把 A 换到班级 Y 后再更新同一份答卷，`class_id` 仍应是 X。
7. 学情接口按答题时班级分组：新答卷跟随 `class_id`，`class_id` 为空的老答卷回退答题人当前主组；只有真实 `dept_type='class'` 节点才显示为班级，org 组/已删/找不到的归「未分组」。同一场考试有老数据时，班级分布可能同时出现「原班」与「当前主班」两行。
8. 学情 Tab 的班级资源行点「查看答卷」：`GET /api/teaching/classes/answers` 返回该班 `class_id` 精确命中的答卷，学员姓名通过 `createByName` 回填；历史 `class_id` 为空的记录不出现。
9. 资源行点「导出」：无导出密码时应下载 xlsx；配置导出密码时当前抽屉会报错（没有密码输入）。只支持 `type=answer`，附件导出会提示不支持。
10. 不带 `classId` 的 `/api/answer/download` 仍按项目协作者范围校验；用非协作者账号导出应 403，带 `classId` 且班级可见的账号可以导出本班答卷。
11. 未登录打开一个 `loginRequired=false` 的问卷并交卷：响应应写 `sk-anon` cookie；刷新后 `GET /api/public/anonymous/answers?projectId=` 能看到这次答卷（`answerId/examScore/createAt`），`/api/public/attempts` 同样能看到。清 cookie 或换浏览器后列表为空。
12. 同一浏览器登录后点「绑定到我的账号」：`POST /api/public/anonymous/claim` 返回认领条数；随后 `/api/public/anonymous/answers` 按 `create_by` 返回，claim 后 `is_anonymous=0`，进入常规实名口径（数据页「仅实名」也能看到）。
13. 匿名答卷：数据页默认显示（含匿名），切「仅实名」后隐藏；导出/报表/项目 total 与数据页一致；班级报表仍不包含（`class_id` 为 NULL）。
14. 构造过期 `t_anonymous_subject` 后调用 `purgeExpired()`：主体和其匿名答卷应被清理（答卷逻辑删）；`purgeExpired` 当前没有调度，需手工触发。
15. 系统设置「匿名答卷」Tab：改开关/保留天数后保存；点「立即清理」应调用 `POST /api/system/anonymous/cleanup` 并提示删除条数；`GET /api/system` 的 `anonymousLastCleanupAt/Count` 应更新（只读字段客户端改不动）。
16. 把保留天数设为 1，构造一条 2 天前的 `is_anonymous=1` 答卷和一条登录用户答卷：手动/定时清理只删匿名那条（`is_deleted=1`），登录答卷不受影响；主体下无剩余匿名答卷时应被物理删除。
17. 匿名考试：公开链接提交后，成绩单页能打开并显示分数（`transcriptVisible=true`）；换无 cookie 浏览器打开同一 `answerId` 应 403；数据页/导出能看到该答卷且提交人为「匿名」。

## 答题自动下一题（2026-11-21）

- `answerSetting.autoNextAfterAnswer=true` 时，一页一题在单选/判断/选择题答完后自动进入下一题；瀑布流则滚动到下一题。
- 多选题在最后一次变更后 900ms 触发，填空题失焦后触发；一页一题最后一题不会自动提交，仍由用户确认。
- 练习模式（`examSetting.exerciseMode`）和闯关模式（`passMode`）强制不生效；练习模式下设置开关禁用，保存时也会清掉。
- 只改项目设置 JSON（`ProjectSetting.AnswerSetting`），无数据库迁移；逻辑在 `PublicAnswer.tsx`，入口在 `Overview.tsx` 的「答题显示」卡片。

## 2026-11-24 客观题可人工改分 / 用时上报（answer）

- **可改分范围扩到全卷**：`AnswerGradeServiceImpl#scorableQuestions` 把所有 `examScore > 0` 的题都算作可改分题，含单选/多选/判断等客观题。老师能把机器误判的分改成正确分，写入同一条 `t_answer_grade`（`source=manual`），并同步 `exam_info.question_score` 与总分。
- **纯客观卷也能提交批改**：不再要求「必须先有主观题」，`submit` 时只要题有分值即可；纯客观卷提交后 `grade_status` 置 `graded`（`评估结果 allGraded || manualQuestions.isEmpty()`）。
- **用时**：提交时前端上报 `metaInfo.answerInfo.startTime`（服务端 `AnswerTimer#clientStartedAt` 校验：不晚于当前、不早于 24 小时、不早于开考时间），首次交卷就能显示「用时」；缺失或非法才回退到服务端时间（此时 start≈end，不显示）。

## 2026-12-15 层级显隐与交卷前校验

- 公开大纲 `PublicQuestionOutline` 带 `parentId`、`visibleRule`；`PublicProjectLoader` 收集题组/说明/分割线/文件资料及其父题组 ID。逐题加载的 shell 也补回 `visibleRule`（`structureSchemaFromOutline` / `materialSchemaFromOutline`）。
- `PublicAnswer` 的 `flowNodes` 全部带 `parentId`，显隐改走 `schema/rules/visibility.ts` 的 `evaluateHierarchyVisible`：祖先题组隐藏则后代隐藏，题组下作答题全隐藏时题组标头自动隐藏；`Remark`/`SplitLine`/非作答 `File` 资料也按同一结果显示。规则仍只在浏览器求值，服务端不二次裁决。
- `doSubmit` 在弹出确认框前遍历当前可见题，调用 `validateQuestionAnswer` 校验填空题格式（手机号、身份证号、邮箱、数字）与 `textLimit` 字数上下限；失败时提示并跳到对应题。`FillBlank` 的 `date`/`dateTime`/`time` 改渲染日期/时间选择器；`Address` 改为省市区级联选择并可选详细地址（值仍为空格拼接字符串，兼容旧数据）。
- 答题页底栏移入题目内容末尾；`BrandFooter variant="answer"` 为极简单行、不含外链，避免考试中误触外链切屏（显示哪些场景由 `footerScopes` 决定，见 [permissions](./permissions.md)）。

## 相关文档

- [考试与问卷（项目）](./project.md)
- [考试编辑器与题型](./survey.md)
- [任务中心、练习与错题本](./exercise.md)
- [登录与会话](../flows/login-auth.md)
- [数据模型](../architecture/data-model.md)
