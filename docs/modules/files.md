---
id: module-files
title: 文件、附件与导入模板
status: current
keywords:
  - 附件
  - 上传
  - 文件存储
  - 导入模板
  - 学员导入模板
  - XlsxWriter
  - sharedStrings
  - 模板白名单
  - 404
  - 缩略图
  - 配额
  - 整站备份
  - 恢复
  - 回收站
  - 分享链接
  - 文件柜
  - 文件夹树
  - 可见性求值
source_globs:
  - client/src/pages/system/Setting.tsx
  - client/src/api/request.ts
  - server/api/src/main/java/cn/surveyking/server/api/FileApi.java
  - server/api/src/main/java/cn/surveyking/server/api/SurveyApi.java
  - server/api/src/main/java/cn/surveyking/server/api/TeachingApi.java
  - server/api/src/main/resources/template/*
  - server/rdbms/src/main/java/cn/surveyking/server/impl/ClassStudentImportService.java
  - server/shared/src/main/java/cn/surveyking/server/core/uitls/ExcelImportSecurity.java
  - server/shared/src/main/java/cn/surveyking/server/storage/**
  - server/shared/src/main/java/cn/surveyking/server/domain/dto/UploadFileRequest.java
  - server/shared/src/main/java/cn/surveyking/server/domain/dto/FileQuery.java
  - server/shared/src/main/java/cn/surveyking/server/core/constant/StorageTypeEnum.java
  - server/shared/src/main/java/cn/surveyking/server/core/constant/AttachmentNameVariableEnum.java
  - server/shared/src/main/java/cn/surveyking/server/core/uitls/FileUtils.java
  - server/rdbms/src/main/java/cn/surveyking/server/domain/model/File.java
  - server/rdbms/src/main/java/cn/surveyking/server/mapper/FileMapper.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/FileServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/FileFolderServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/FileIngestServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/FilePermissionEvaluator.java
  - server/api/src/main/java/cn/surveyking/server/api/FileFolderApi.java
  - server/api/src/main/java/cn/surveyking/server/api/FileRefApi.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/FileCatalogServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/SlideHtmlRenderer.java
  - server/shared/src/main/java/cn/surveyking/server/service/FileCatalogService.java
  - server/shared/src/main/java/cn/surveyking/server/domain/dto/FileRefView.java
  - server/api/src/main/java/cn/surveyking/server/api/PreviewApi.java
  - server/shared/src/main/java/cn/surveyking/server/preview/**
  - server/shared/src/main/java/cn/surveyking/server/service/FileFolderService.java
  - server/shared/src/main/java/cn/surveyking/server/service/FileIngestService.java
  - server/shared/src/main/java/cn/surveyking/server/service/CourseFileService.java
  - client/src/api/file.ts
  - client/src/pages/file/**
  - client/src/pages/file/**
  - client/src/pages/file/StoragePolicyPanel.tsx
  - server/rdbms/src/main/java/cn/surveyking/server/impl/FilePolicyServiceImpl.java
  - server/shared/src/main/java/cn/surveyking/server/service/FilePolicyService.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/FileTrashCleanupService.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/FileRefServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/FileOrphanCleanupService.java
  - server/rdbms/src/main/java/cn/surveyking/server/domain/model/FileFolder.java
  - server/rdbms/src/main/java/cn/surveyking/server/domain/model/FileAcl.java
  - server/rdbms/src/main/java/cn/surveyking/server/domain/model/FileShare.java
  - server/rdbms/src/main/java/cn/surveyking/server/mapper/FileShareMapper.java
  - server/rdbms/src/main/resources/db/migration/V2.4.5__file_management.sql
  - server/shared/src/main/java/cn/surveyking/server/service/FileService.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/FullSiteBackupService.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerExporter.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerScoringService.java
  - server/rdbms/src/main/resources/scripts/init-mysql.sql
entrypoints:
  - client/src/pages/system/Setting.tsx
  - server/api/src/main/java/cn/surveyking/server/api/FileApi.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/FileServiceImpl.java
  - server/shared/src/main/java/cn/surveyking/server/storage/LocalStorageService.java
  - server/api/src/main/resources/template/旭日云课堂用户导入模板.xlsx
  - server/api/src/main/resources/template/学员导入模板.xlsx
apis:
  - POST /api/file/create
  - GET /api/file
  - GET /api/file/list
  - POST /api/file/delete
  - POST /api/file/restore
  - POST /api/file/purge
  - POST /api/file/share
  - DELETE /api/file/share/{id}
  - POST /api/file/manageDelete
  - GET /api/file/page
  - POST /api/file/move
  - POST /api/file/deleteBatch
  - GET /api/file/folder/tree
  - POST /api/file/folder/create
  - PUT /api/file/folder/update
  - POST /api/file/folder/move
  - POST /api/file/folder/delete
  - POST /api/file/ingest
  - GET /api/file/preview/{id}
  - GET /api/file/preview/{id}/html
  - GET /api/file/preview/{id}/slide/{index}
  - GET /api/file/{id}/refs
  - GET /api/public/share/{token}
  - GET /api/file/downloadTemplate
  - POST /api/public/upload
  - GET /api/public/preview/{attachmentId}
  - GET /api/system/backup
  - POST /api/system/backup/restore
  - GET /api/file/storage
  - GET /api/file/policy
  - POST /api/file/policy
  - POST /api/teaching/classes/member/import
  - GET /api/teaching/classes/member/template
tables:
  - t_file
  - t_file_ref
  - t_file_folder
  - t_file_acl
  - t_file_share
  - t_user
  - t_account
tests:
  - client:npm run check
  - docs:npm run docs:check
last_verified: 2026-12-10
verified_against: 4d84f4d7a2e6ad49d499c8af4560fa69b00013b3
---

# 文件、附件与导入模板

## 30 秒摘要

整站备份/恢复由 `FullSiteBackupService` 负责：管理员在「系统设置 → 备份」下载 ZIP（`database.sql` + `files/` + `manifest.json`），也可上传同格式 ZIP 覆盖恢复；数据库不需要 mysqldump，恢复后需重启服务。
文件能力只有一套实现：本地磁盘 + `t_file` 元数据表，没有对象存储分支（`StorageService` 只由 `LocalStorageService` 实现）。后台上传走 `POST /api/file/create`，要 `file:upload` 或 `file:import`；答题附件走公开的 `POST /api/public/upload`，匿名可传，但受「题目类型 + 扩展名 + 大小 + 频率 + 项目配额」五重限制。**2.4.5 起所有上传入口共用一条管线**（白名单 → 大小 → 图片重编码 → 路径段校验 → 落库 → 绑定），并加了全局并发闸门（默认 8，超出 429）。
读取统一走 `FilePermissionEvaluator#canRead`（本人 / `file:manage` / 答卷作答人 / `visibility=1` / `visibility=2` 命中 ACL），预览有 inline 白名单。**删除改成三段式**：`/api/file/delete` 只把行标成删除并记 `deleted_at`/`deleted_by`（进回收站，物理文件与引用都还在），`/api/file/restore` 还原，`/api/file/purge` 才真删；回收站超过 `trash-retention-days`（默认 30）由每日 04:17 的 `FileTrashCleanupService` 物理清理。匿名分享走 `t_file_share` 的独立 token（`/api/public/share/<token>`），与文件 id 解耦、可撤销、可限时、可限次。图片落盘前会先解码校验再重编码（超 1920 宽等比缩小、JPEG 0.85），顺带剥掉 EXIF 与尾部附加数据；题面/题库富文本里的图片用 `t_file_ref` 记引用，引用归零才删物理文件。导入模板走**白名单映射**后从 classpath 的 `template/*` 下发（xlsx / docx，按扩展名给 MIME）：未知 name / 资源缺失统一 `FileNotExists`（404），不再把请求参数拼进路径。答卷提交时 `validateAndBindAnswerFiles` 会把附件与题目/答卷绑定，绑定后不能被别的答卷复用。

## 什么时候看这篇

- 附件传不上去、返回「文件上传错误」/「文件大小超出限制」/「存储配额已满」。
- 图片预览变成下载，或匿名打开 `/api/public/preview/<id>` 报无权限。
- 要加文件类型、改配额、换存储目录或增加 OSS/S3 实现。
- 要改导入模板（用户导入、题库导入、字典导入、白名单导入）。
- 导出答卷附件时文件名不对，或要调 zip 内命名规则。

## 代码地图

| 层 | 入口 | 说明 |
|---|---|---|
| 后台接口 | `server/api/src/main/java/cn/surveyking/server/api/FileApi.java` | `/create`、`/list`、`GET /api/file`、`/delete`、`/restore`、`/purge`、`/share`、`DELETE /share/{id}`、`/manageDelete`、`/downloadTemplate`（白名单 + 404） |
| 公开接口 | `server/api/src/main/java/cn/surveyking/server/api/SurveyApi.java` | `POST /api/public/upload`（置 `publicUpload=true`）、`GET /api/public/preview/{id}`、`GET /api/public/share/{token}` |
| 业务实现 | `server/rdbms/src/main/java/cn/surveyking/server/impl/FileServiceImpl.java` | 校验、命名、路径、缩略图、图片净化、条码、配额、绑定、读取、回收站三段删除、分享 token |
| 可见性求值 | `server/rdbms/src/main/java/cn/surveyking/server/impl/FilePermissionEvaluator.java` | 唯一 `canRead` 入口：归属 → `file:manage` → 答卷作答人 → `visibility` → ACL；匿名分支保持 `shared=1` 与答卷附件可回看 |
| 回收站清理 | `server/rdbms/src/main/java/cn/surveyking/server/impl/FileTrashCleanupService.java` | 每天 04:17 物理清理超期回收站行（`purgeExpiredTrash`，每批 200、最多 50 轮） |
| 目录树 | `server/api/src/main/java/cn/surveyking/server/api/FileFolderApi.java`、`server/rdbms/src/main/java/cn/surveyking/server/impl/FileFolderServiceImpl.java` | `/api/file/folder/**`：建/改名/移动/删；`path` 存 id 链，移动子树一条 UPDATE |
| 存量纳管 | `server/rdbms/src/main/java/cn/surveyking/server/impl/FileIngestServiceImpl.java` | 按 marker 分页扫平台对象，按 `(platform, path)` 幂等登记；排除 `update/`/`export/`/`logs/`/`backup/`/`temp/` |
| 存储抽象 | `server/shared/src/main/java/cn/surveyking/server/storage/` | `StorageService` 全方法带平台维度；`file-storage.provider=local\|xfile` 选择实现，默认 local |
| 预览契约 | `server/api/src/main/java/cn/surveyking/server/api/PreviewApi.java`、`server/shared/src/main/java/cn/surveyking/server/preview/` | `GET /api/file/preview/{id}` 返回 `{enabled, url}`；sidecar 未部署时 `enabled=false`，前端回退下载 |
| 课程契约 | `server/shared/src/main/java/cn/surveyking/server/service/CourseFileService.java` | 课程资料接口与 DTO；课程实体落地前不建表、不写 `t_file_ref` |
| 存储抽象 | `server/shared/src/main/java/cn/surveyking/server/storage/` | `StorageService`、`AbstractStorageService`、`LocalStorageService`、`StorageProperties`、`StorageAutoConfiguration` |
| 请求/查询 DTO | `server/shared/src/main/java/cn/surveyking/server/domain/dto/UploadFileRequest.java`、`FileQuery.java` | `UploadFileRequest.publicUpload` 标了 `@JsonIgnore`；`ownerType`/`ownerId` 标富文本图片的归属（project/repo）；`FileQuery.id` 带 `@` 时读缩略图 |
| 常量 | `StorageTypeEnum`、`AttachmentNameVariableEnum`、`FileUtils.ALLOWED_EXTENSIONS` | 存储类型 1~5、导出命名变量、默认扩展名白名单 |
| 实体/Mapper | `server/rdbms/src/main/java/cn/surveyking/server/domain/model/File.java`、`mapper/FileMapper.java` | `t_file`；`selectTotalSizeByProjectId` / `selectTotalPublicSize` 供配额 |
| 答卷侧 | `server/rdbms/src/main/java/cn/surveyking/server/impl/AnswerExporter.java` | 导出时打 zip（整卷 Excel / 单份附件 / 批量附件）、按 `AttachmentNameVariableEnum` 命名 |
| 文件页左栏 | `client/src/pages/file/FileManager.tsx`、`client/src/components/LeftRail.tsx` | 左栏统一用共享的 `LeftRail`（宽度 `clamp(232px,18vw,320px)`、sticky、整栏底色、超出视口内部滚动）+`RailSection` 分区，不再是固定 240px 的裸容器；长名称折行不截断 |
| 文件页缩略图 | `client/src/pages/file/FileManager.tsx`、`client/src/api/file.ts` | 网格里图片走 `GET /api/file?id=<id>@&dispositionType=inline`（后端按 `id` 里的 `@` 读 `thumb_file_path`），缺失时回退原图再回退类型图标；非图片按类型显示图标；表格视图首列同样是 32×32 小图或类型图标 |
| 目录树渲染 | `client/src/components/FolderTree.tsx` | 只接受目录节点（缺 id 的一律丢弃）；考试目录名末尾的「（短码）」剥成 11px 灰色等宽小字、完整名进 Tooltip；抽屉层（`level<=2`）加粗、考试目录用次级色；图标内联在标题行内（不用 Tree 的 `showIcon`，窄栏会把标题挤到第二行） |
| 前端上传 | `client/src/pages/system/Setting.tsx` | 系统 Logo：`FormData` → `/api/file/create` → 存 `/api/public/preview/<id>` |
| 前端下载 | `client/src/api/request.ts`（`download`） | 先看 `content-type`，是 JSON 就按 `code/message` 抛中文错误，只有二进制才落盘 |
| 导入模板文件 | `server/api/src/main/resources/template/` | `旭日云课堂用户导入模板.xlsx`、`学员导入模板.xlsx`、`旭日云课堂题库导入模板.xlsx`、`字典导入模板.xlsx`、`白名单导入模板.xlsx`、`旭日云课堂试卷导入模板.docx` |
| 引用回收 | `server/rdbms/src/main/java/cn/surveyking/server/impl/FileRefServiceImpl.java`、`server/rdbms/src/main/java/cn/surveyking/server/impl/FileOrphanCleanupService.java` | `t_file_ref` 记项目/题库富文本图片的引用；每日 03:47 兜底清孤儿（无主答卷附件、7 天仍未绑定的上传件、7 天未被项目/题库引用的题面图） |
| 学员导入 | `server/api/src/main/java/cn/surveyking/server/api/TeachingApi.java`、`server/rdbms/.../impl/ClassStudentImportService.java` | `POST /api/teaching/classes/member/import`（multipart：deptId + file）；行级校验、整批事务 |
| Excel 安全限制 | `server/shared/src/main/java/cn/surveyking/server/core/uitls/ExcelImportSecurity.java` | 文件 ≤20MB、解压 ≤100MB、行数 ≤20000、列数 ≤500 等 |
| 数据表 | `t_file`、`t_file_ref`、`t_file_folder`、`t_file_acl`、`t_file_share` | `t_file`：`original_name`、`file_path`、`thumb_file_path`、`storage_type`、`shared`、`project_id`、`question_id`、`answer_id`、`file_size`，2.4.5 增 `storage_platform`、`mime_type`、`folder_id`、`sha256`、`visibility`（0 私有/1 全站/2 范围）、`origin`、`deleted_at`、`deleted_by`；`t_file_ref`：`file_id` + `owner_type`（project/repo/answer）+ `owner_id` + `question_id`；`t_file_folder`：`parent_id` + `path`（id 链）+ `depth` + `owner_type/owner_id`；`t_file_acl`：`file_id`/`folder_id` 二选一 + `subject_type/subject_id` + `permission`；`t_file_share`：`token`（唯一）+ `expire_at` + `max_downloads`/`download_count` + `revoked` |

## 关键流程

### 1. 后台上传（Logo / 通用附件）

1. `FileApi#upload` 先过 `@PreAuthorize("hasAnyAuthority('file:upload','file:import') or hasRole('admin')")`。
2. `FileServiceImpl#upload` 校验原始文件名（长度、`.`/`..`、斜杠、控制字符），取扩展名。
3. 非公开上传时，只有 `publicRead=true` 才要求是图片（`isSupportImage`）。
4. 图片先按 `ImageReader` 校验：扩展名必须是 jpeg/png/gif/bmp/wbmp 之一，且真实格式要与扩展名一致、像素数 ≤ `max-image-pixels`（默认 1600 万），否则直接 `FileUploadError`。通过后走 `sanitizeImage`：GIF 原样保留（可能带动画），其余解码后重编码——宽 > `max-image-width`（默认 1920）等比缩小，png 仍存 png，bmp/wbmp 转 png，jpeg 按 `image-quality`（默认 0.85）重编码；EXIF 与尾部附加数据在这一步被丢掉。条码题再调 `BarcodeReader` 读内容。
5. 生成文件名（默认 `seqAndOriginalName`：时间戳自增序号 + `_` + 原名）与路径（默认 `byId`：`<fileId>/<fileName>`，可用 `basePath` 再套一层）。
6. 图片额外生成 `_640x480` 缩略图（`AbstractStorageService#generateThumbImage`），与原图一起写盘。
7. 落 `t_file`；请求带 `ownerType`/`ownerId` 时再写一条 `t_file_ref`（富文本图片归属 project/repo）。任一步抛异常都会把已写入的物理文件删掉再抛出。

### 2. 公开答题上传

1. `SurveyApi#upload` 强制 `request.setPublicUpload(true)`，请求体里传不了这个字段（`@JsonIgnore`）。
2. 必须带 `projectId` + `questionId`；`SurveyService#validateProject` 先校验项目状态（截止、密码、白名单等）。
3. 题目必须在项目 schema 里，且题型属于 `Upload` / `Signature` / `RichText` / `Barcode`。
4. 扩展名：题目配置了 `fileAccept` 就只认它，否则回落到 `FileUtils.ALLOWED_EXTENSIONS`；签名/富文本/条码必须是图片。
5. 大小：`min(题目 maxFileSize, max-public-file-size-mb=10)`，同时受 `spring.servlet.multipart.max-file-size: 20MB` 兜底（图片重编码后通常只有几百 KB，10MB 留给 PDF/Office/压缩包）。
6. 频率：单客户端 10 次/分、单项目 60 次/分（`assertPublicUploadRate`，内存窗口，进程重启清零）。
7. 配额：单项目 1024MB、所有公开附件合计 5120MB（`assertProjectStorageQuota`）。
8. 落盘路径固定为 `public/<projectId>/<questionId>/<fileId>/<fileName>`，每个路径段只允许 `[a-zA-Z0-9_-]`；`RichText` 图片置 `shared=1`，其余是私有附件。

### 3. 读取与预览

1. `GET /api/file` 与 `GET /api/public/preview/{id}` 都走 `FilePermissionEvaluator#canRead`，判定顺序：本人上传 → 有 `file:manage` → 是该答卷的作答人 → **有 `answer:grade` 且 `AnswerAccessGuard#canReadProject` 判定能读该答卷所属项目/班级（老师批改口径）** → `visibility=1` → `visibility=2` 且 `t_file_acl` 命中（`subject_type=user`，未过期）。任一命中即可读，否则 403。学员没有 `answer:grade`，所以只能读自己的附件。
2. 匿名分支（`canReadAnonymously`）保持改造前语义：`shared=1` 的公开资源可读，答卷附件（`storage_type=4` 且有 `project_id`）可回看。登录页 Logo、题目图片、答题页刚上传的预览都依赖它。把这支收紧到「必须带分享 token」会打断答题页与成绩单的 `<img>`（浏览器不会给图片请求带 JWT），所以留到前端统一签名 URL 之后再做。
3. 分享下载走 `/api/public/share/{token}`：`t_file_share` 里 token 未撤销、未过期、未超次数才放行，下载计数用条件更新原子递增，响应带 `Cache-Control: private, no-store`。`GET /api/file/share/list` 供 `ShareModal.tsx` 列出当前未撤销且未过期的分享链接，避免重复创建。
4. `buildFileResponse`：只有 `SAFE_INLINE_EXTENSIONS`（图片、pdf、txt、音视频等）且请求 `dispositionType=inline` 才按原 MIME 内联，其余一律 `application/octet-stream` + `attachment`；统一加 `X-Content-Type-Options: nosniff`，非 PDF 内联加 `Content-Security-Policy: default-src 'none'; sandbox; frame-ancestors 'self'`；非缩略图下载支持单段 HTTP `Range`（`206 Partial Content` / `416` / `Accept-Ranges: bytes`），`FileApi#getFile` 入口清空客户端传入的 `query.headers`。`FileRefServiceImpl#listRefs` 使用 `selectBatchIds` 批量加载引用目标（`Project`/`Repo`/`Template`/`Answer`），消除 N+1 查询；`FileFolderServiceImpl#tree` 对非 `file:manage` 用户按班级/项目/题库可见范围过滤 `dept`/`biz` 目录；`FileServiceImpl#doUpload` 增加 PDF/Office/ZIP/MP4/MP3 文件头魔数校验。`FileManager.tsx` 支持 XHR 实时上传进度，单文件下载统一走 `downloadFileByUrl` 错误提示。
5. `FileQuery.id` 带 `@` 后缀时取 `thumb_file_path`（前端用缩略图 id 约定），找不到路径按「文件不存在」处理。

### 3.1 预览（2026-11 选型）

需求：学员/老师点文件名就能看，不下载；优先覆盖 pdf、图片、docx、xlsx、csv，其次是 pptx。

| 方案 | 覆盖 | 代价 | 结论 |
|---|---|---|---|
| 浏览器原生（图片/pdf/文本/音视频） | 图片、pdf、txt、csv、mp3、mp4 | 0 | **采用** |
| 前端渲染 docx（`docx-preview` 0.4.1，Apache-2.0） | docx 排版保真（样式/表格/图片） | 一个新前端依赖（+jszip） | **采用** |
| 服务端 POI 渲染 xlsx/xls/csv → HTML | 表格类 | 0（POI 已是后端依赖） | **采用** |
| kkFileView sidecar | pptx、doc、xls、压缩包等全格式 | 多一个容器 + LibreOffice；`onlinePreview?url=` 是 SSRF 面，必须网络隔离 | 未接入，留作升级路径 |
| OnlyOffice / Collabora | 全格式 + 在线编辑 | 容器大（≥2GB）、要 HTTPS/WOPI、授权复杂 | 不采用 |
| 服务端 LibreOffice 转 PDF | 全格式 | 应用镜像 +400MB，或再加容器；首次转换 1–3 秒 | 备选 |

**落地分档**（`GET /api/file/preview/{id}` 返回的 `mode`）：

| mode | 触发 | 前端怎么渲染 |
|---|---|---|
| `inline` | 图片 / pdf / 文本 / 音视频 | `<img>` / `<video>` / `<iframe>`，地址是 `/api/file?id=..&dispositionType=inline` |
| `html` | xlsx / xls / csv | `<iframe sandbox src="/api/file/preview/{id}/html">`，表格由后端 POI 渲染并转义 |
| `client` | docx | 前端 `fetch` 取 arrayBuffer → `docx-preview.renderAsync` |
| `download` | odt / ods / tif / 压缩包 等 | 明确提示「该格式暂不支持在线预览」+ 下载按钮 |

> `pptx` 与旧版 `ppt` 都走 `html`（POI 的 `SlideShowFactory` 两种格式通吃，逐页 Java2D 出图）；旧版 `doc` 也走 `html`，但只是用 HWPF 抽纯文本降级显示，排版会丢；`ico`/`svg`/`webp` 按图片内联，`tif` 浏览器不认只能下载。

**pptx 不需要容器**：用已有的 POI（`XMLSlideShow` + `slide.draw(Graphics2D)`）在进程内把每页渲染成 PNG，`/api/file/preview/{id}/html` 返回一页带若干 `<img src=".../slide/{n}">` 的 HTML，`/api/file/preview/{id}/slide/{n}` 出图。零新增依赖、零新增服务、零 SSRF 面。代价是版式保真度不如 LibreOffice（字体与复杂图表可能有差异），但对课件够用。
只有当将来要支持 **旧版 .doc/.ppt 或需要编辑** 时，才考虑 kkFileView/OnlyOffice；接的时候必须做：只允许访问白名单内网地址、`url` 参数不允许外指、单独 ingress 且不暴露公网。

### 3.2 分类、出处与引用（文件与业务的双向绑定）

**自动分类**：每个文件上传后由 `FileCatalogService` 按 `origin` 落到预设的系统目录（`owner_type='system'`、`owner_id='catalog'`，用户只读）：

| 系统目录 | origin |
|---|---|
| 考试附件 | answer |
| 题目图片 | question |
| 试卷与题库 | project |
| 课程资料 | course（预留） |
| 系统资源 | logo / theme |
| 导入产物 | imported |
| 其它 | 空或未识别 |

目录**首次使用时自动创建**，不依赖任何初始化脚本；用户手动选目录时以用户选择为准，没选才落默认分类。系统目录不能改名/移动/删除。

**出处**：文件行上的 `origin`（来源类型）+ `create_by`（谁传的）+ `create_at`，页面「出处」列直接展示，解决「这个文件哪来的」。

**引用**：`t_file_ref` 是唯一的引用事实来源（`owner_type` = project / repo / answer，未来加 course）。`GET /api/file/{id}/refs` 返回被哪些考试/题库/答卷引用、被引用的题目、以及主体是否已被删除（`exists=false`）；列表里的「引用」列显示引用数，0 显示「无引用」。

**删除联动**（重要，改过一次）：考试/题库/答卷被删除时，**文件一律进回收站，不物理删除**：

| 触发 | 行为 |
|---|---|
| 逻辑删除考试/题库 | 只删 `t_file_ref`，文件保留、引用数归零 |
| 彻底删除考试、物理删答卷 | 关联文件进回收站（`deleted_by` 记录操作人），30 天内可还原 |
| 编辑器里删掉某张图 | 该图进回收站，不再物理删 |
| `origin='managed'`（文件柜） | 以上路径一律跳过，只删引用，物理对象永不连带删除 |

回收站到期由 04:17 的任务物理清理。这条语义意味着「删考试不会立刻少磁盘」，但对学校场景更安全——误删可还原。

### 3.2.1 文件页的导航与视图

- **上级能看到下级**：列表在文件行之前插入当前目录的**直接子文件夹行**（文件夹图标 + 「文件夹」标签 + 打开/重命名/删除），
  数据只用已拉到的目录树（`GET /api/file/folder/tree`），不额外请求；子文件夹行不参与文件多选，分页只算文件。
- **面包屑**：从当前 `folderId` 沿 `parentId` 回溯成 `根目录 / 系统分类 / 考试附件 / …`，每级可点回跳并同步目录树选中；
  超过四层时中间省略、保留首尾，名称为空显示「(未命名目录)」。
- **网格视角**：工具栏「列表 / 网格」用 `useViewMode('file-list')` 记忆；文件卡片显示名称、类型与出处标签、大小、答卷、引用、创建时间，
  文件夹卡片显示图标、层级/子目录数与打开/重命名/删除。文件夹卡片不进多选，也不参与框选。
- **拖动框选**：桌面网格里可按住拖出选框批量选中（`useMarqueeSelection`），命中带 `data-marquee-id` 的卡片，
  Ctrl/Cmd/Shift 追加，拖动结束会抑制那次点击（不会误开文件）；与「全选本页」共用同一份 `selectedIds`。
- **回收站**：新增「原目录」列（`folderId` 换成目录名），并支持网格视角与框选，批量还原/彻底删除沿用原按钮。
  抽屉分「文件 / 目录」两页：目录页列名称、原位置、删除时间与子树内仍在回收站的文件数，可整棵子树还原或彻底删除；
  有 `file:manage` 时管理员看全站，普通老师只看自己删的。
- **文件夹封面**：目录树节点带 `coverFileId`（子树第一张图片，逐层向上冒泡），网格里文件夹卡片用它当封面，没有图时退回文件夹图标。
- **筛选与打包下载**：工具栏「筛选」支持类型 / 大小 / 时间三组条件（当前只筛当前页，Popover 内已注明）；
  选中文件后出现「打包下载」，走 `POST /api/file/download/zip`，没有读取权限的文件写进 `skipped.txt`。
- **上传查重**：净化后的字节算 sha256 落库，命中「同内容 + 本人或全站可读」时复用已有文件、只补一条归属引用，
  响应带 `duplicate=true`，前端提示「已存在相同内容的文件，已复用」；公开（匿名）上传不参与查重，避免带出他人归属。
- **来源标签**：`origin` 真实取值是 `answer / question / project / logo / imported / managed / export / legacy / system`，
  看板里的中文名按这张表映射，不再是「其他」。

### 3.2.2 文件页的列表范围（我的 / 全站）

文件列表的 `GET /api/file` 支持 `scope=mine|admin`（默认 `mine`）。`admin` 需要 `file:manage`，
后端在 `FileServiceImpl#listPage` 里先校验权限再放开 `pageWrapper` 的归属条件，回收站分支同样按
`adminScope` 决定是否只看 `create_by` 本人。

前端 `FileManager` 的口径：
- 有 `file:manage` 的账号（管理员/教务）**首屏默认 `admin`（全站）**，工具栏出现「我的文件 / 全站」切换；
- 普通老师默认 `mine`，看不到切换控件，行为与改造前完全一致；
- 首屏请求等 `loadAuthorities` 拿到权限后再发（`authReady`），避免管理员先闪一下「我的」再跳「全站」；
- 删目录前的「目录里还有文件」预检带同一个 `scope`，和右侧列表看到的内容一致。

**匿名答卷附件的归属**：公开答题上传（`/api/public/upload`）时若当前是匿名用户，`FileServiceImpl`
的 `applyAnonymousUploadOwner` 会把该文件的 `create_by` 记成**这场考试的创建老师**（查 `t_project.create_by`），
这样老师在自己的「我的文件」里就能看到学员交上来的附件。取不到项目或项目没有创建人时保持匿名，
不影响上传；已登录用户上传的行为完全不变。响应给匿名客户端的 `FileView.createBy` 会被复位成匿名用户 id，
不把老师 id 泄露给前端。

### 3.3 文件题（资料题）

题型 `QuestionType.File`，属于 `voidType()`——**不计分、不产生答案**，只承载老师上传的资料。

- 题目属性：`fileIds`（资料 id 列表，按顺序展示）、`fileDisplay`（`auto` 能预览就预览 / `download` 只给下载）、`fileTitle`（小标题）。
- 上传：编辑器里走 `POST /api/file/create`，带 `publicRead=true`、`ownerType=project|repo`、`ownerId`、`questionId`。
- 保存：`ProjectServiceImpl#syncOwnerRefs` 与 `TemplateServiceImpl` 会调 `FileService#syncFileQuestionRefs`，把 `fileIds` 逐条绑成 `t_file_ref`（带 questionId），并把这些文件置为 `shared=1 / visibility=1`——资料必须对学员可读。
- 学员端：资料随试卷按班级分配生效，不需要额外授权；图片/pdf/文本/音视频匿名可内联，office/pptx 需要登录态渲染（匿名降级为下载），压缩包只下载。
- 删除：老师移除某个资料 → 引用归零 → 进回收站；试卷删除 → 材料进回收站，题库原件若仍被题库引用则保留。

四层生命周期（题库 → 试卷 → 班级 → 学员）的完整设计见 `docs/work/file-lifecycle-plan.md`。

### 3.3.1 文件题的作答方式

文件题默认只展示资料（`answerMode` 为空或 `none`）。需要学员作答时，在编辑器里选一种：

| answerMode | 学员端 | 答案结构 |
|---|---|---|
| `upload` | 复用上传题的作答主体（`UploadAnswer`），受 `maxFileCount` / `maxFileSize` 限制 | `{ 题目id: [fileId, ...] }` |
| `text` | 多行文本，行数取 `rows` | `{ 题目id: '文本' }` |
| `choice` | 按 `dataSource` 渲染选项，`multiple` 决定单选/多选 | `{ 题目id: { 选项id: true } }` |
| `none` | 只有资料，不产生答案 | — |

要点：

- `upload` 的上传走 `POST /api/public/upload`，后端在 `PUBLIC_UPLOAD_TYPES` 里放行了 `File`，提交时由 `FileServiceImpl#validateAndBindAnswerFiles` 校验并绑定 `answer_id`（不绑定会被孤儿清理当垃圾）。
- 匿名作答页通过 `PublicQuestionOutline` 拿到 `answerMode/multiple/dataSource/maxFileCount/maxFileSize/rows`，不需要额外请求。
- 题号只为「数据题」递增，文件题不占号，答题卡里显示「资料作答」。

### 3.4 系统分类的八张抽屉

`系统分类` 下固定八个目录，全部自动创建、用户只读但可作为上传/移动目标：

考试附件 / 题目图片 / 试卷与题库 / 课程资料 / 系统资源 / 导入产物 / **导出产物** / **班级资料**

- `班级资料` 下面按班自动建档：某班第一次用到时创建 `t_file_folder(owner_type='dept', owner_id=<班级id>)`，班级改名跟着改名，不靠手动建。
- **写入权限（v2.5.9 收紧）**：`isWritableFolder` 现在按目录类型分别判定——
  `system` 只认 `file:manage`（此前对所有人放开，等于任何人都能往系统抽屉里塞文件）；
  `dept` 要求是本班管理者（委托 `ClassService#assertManage`）或有 `file:manage`；
  `user` 仍只认本人。业务归档目录（`biz`）不允许手动上传，只能由业务链路写入。

### 3.5 导出产物：默认临时，手动存档

成绩单、答卷 PDF 打包这类产物原先只是作业目录里的临时件（`ARTIFACT_TTL_MILLIS = 24h`，到点清理），**不进文件管理**。

现在提供 `POST /api/answer/export/pdf-job/{id}/archive`：把临时产物存成 `t_file`——
`origin='export'`、`folder_id=导出产物`、`visibility=0`（私有）、引用到该试卷。
不自动存档：同一份成绩单反复导出不会重复占盘；要留档就点一次存档。

### 3.6 删班级时的文件处置

默认**只解绑**：班级资源行删除、班级目录改名「XX（已删除）」，文件本体与引用都不动。
需要清理时给 `deleteFiles=true`，文件进回收站（30 天可还原）。任何情况下都不物理删除。


### 3.7 回收站自动清理（30 天）

文件与目录都走同一套保留期 `file-storage.trash-retention-days`（默认 30），由每日 **04:17** 的
`FileTrashCleanupService#purgeTrashDaily` 物理清理：

| 对象 | 方法 | 行为 |
|---|---|---|
| 文件 | `FileService#purgeExpiredTrash` | 取 `deleted_at < cutoff` 的回收站行，逐条删 blob / 引用 / 分享 / 行 |
| 目录 | `FileFolderService#purgeExpiredTrash` | 取同样到期的目录行，**子树里还有未清理的回收站文件时先跳过**，等文件先到期，避免文件指向已删目录 |

> 目录回收站是 v2.5.8 新增的能力，此前**没有任何清理任务**，删掉的目录会永久留在
> `t_file_folder` 里；现在与文件同期到期。

### 3.8 上传限制与配额（个人 / 老师 / 课程）

策略存在 `t_sys_info.setting.filePolicy`（JSON），**不新建表**。三档规则各含：

| 字段 | 说明 |
|---|---|
| `maxFileSizeMb` | 单文件上限；留空沿用全局 `max-file-size-mb` / `max-public-file-size-mb` |
| `quotaMb` | 该档总配额；留空表示不限制 |
| `allowedTypes` | 允许的扩展名；留空沿用 `FileUtils.ALLOWED_EXTENSIONS` |

**判定口径**（`FilePolicyServiceImpl`）：

- 匿名答题与学员 → `personal`；
- 老师 → `teacher`；**管理员不受任何档位限制**（避免把自己锁在外面）；
- `ownerType=course` 的上传 → `course`（课程实体落地后启用，配额按 `origin='course'` 汇总）。

**生效点**（`FileServiceImpl` 上传管线）：`assertPolicyAccepts`（类型）、`assertUploadSize`（大小，与题目上限取更小值）、
`assertPolicyQuota`（配额：个人/老师按 `create_by` 累计，课程按 `origin` 累计；匿名上传没有稳定身份，交给项目配额兜底）。

接口：`GET /api/file/policy`、`POST /api/file/policy`（均需 `file:manage`）。

### 3.9 存储占用并入文件页

原先独立的「系统管理 → 存储占用」页签已移除（`/system/storage` 路由与菜单项一起删掉），
改为文件页工具栏的「存储与限制」抽屉（`client/src/pages/file/StoragePolicyPanel.tsx`），两个页签：

- **空间占用**：总量、文件数、回收站占用与保留天数、三档配额进度、按来源、按目录前 20；
- **上传限制**：三档规则的编辑表单（单文件上限 / 总配额 / 允许扩展名）。

见 `GET /api/file/storage`：响应在原有字段上新增 `trashBytes`、`trashCount`、`trashRetentionDays`、`byScene`。


### 3.10 文件柜 v3：目录归属模型（2.6.0）

`t_file_folder.owner_type` 现在有四种取值，各自的写入与生命周期完全不同：

| owner_type | 含义 | 谁能写 | 谁负责删除 |
|---|---|---|---|
| `user` | 个人空间（`我的文件` + 自建子目录） | 仅本人 | 本人；`我的文件` 根目录**禁止删除** |
| `dept` | 班级目录 | 本班管理者或 `file:manage` | 跟随班级 |
| `biz` | 业务归档（`biz_type` + `biz_id` 定位） | **不允许手动写**，只能由业务链路落位 | 跟随业务对象 |
| `system` | 系统抽屉 | 仅 `file:manage` | 不删（删了 `catalog()` 会重建） |

**落位规则**（`FileServiceImpl#resolveFolderId`）：显式 `folderId` 优先 → 有业务归属的进
`bizFolderId(bizType, bizId, 抽屉, 名字)` → 个人上传进 `我的文件` → 其余进系统抽屉。
`bizFolderId` 按 `(biz_type, biz_id)` 唯一复用，**同一业务对象永远只有一个目录**。

| 上传场景 | biz_type | 目录 |
|---|---|---|
| 题库题图/资料 | `repo` | 试卷与题库/题库名（短码） |
| 试卷题图/资料 | `project` | 试卷与题库/试卷名（短码） |
| 学员答卷附件 | `answer` | 考试附件/试卷名（短码） |
| 课程资料/课件/视频 | `course` | 课程资料/课程名（短码） |
| 个人随手传 | — | 我的文件/<当前用户> |

**目录跟随业务对象**（`FileCatalogService`）：

- 考试/题库**改名** → `renameBizFolder` 同步改名；
- **彻底删除**考试/题库 → `trashBizFolder` 把目录连同子树软删进目录回收站，30 天内可还原；
- **归档** → `archiveBizFolder` 置 `archived_at`，树里整行降灰只读；
- 兜底：每日 03:47 的孤儿清理新增对 `biz` 目录的判定，业务对象已不存在且子树无文件的目录会被软删。

前端：`FolderTree` 对 `owner_type=biz` 的节点不挂右键菜单（不能手动建/改名/删），
`archivedAt` 非空的节点降灰；`FileManager#canManageFolder` 同时排除 `system` 与 `biz`。

**存量搬迁**：`scripts/nas/migrate/` 下三件套——`02_p4_preview.sql`（只读预览）、
`03_p4_apply.sql`（修改，含 `_p4_backup` 回滚表）、`99_p4_rollback.sql`（还原）。

> 2026-12 实测：线上存量只有 1 个文件且已在新结构里，**搬迁脚本无需执行**；脚本保留给将来数据量变大时用。

### 3.11 答卷附件按场次归位（2.6.2）

上传发生在答题过程中，前端只带 `projectId`/`questionId`，**还不知道场次**；场次在交卷时才确定。
所以走两步：

1. 上传时落到 `考试附件/<试卷名（短码）>`（`biz_type=answer`）；
2. **交卷后** `AnswerScoringService#beforeSaveAnswer` 调 `FileService#fileAnswerAttachmentsToSession`，
   把该答卷的附件 `folder_id` 改到 `考试附件/<试卷>/<场次名（短码）>`（`biz_type=session`）。

场次为空（未启用多场次）时保持在第 1 步的目录，不会建空层级。
目录树为此增加第三层展开：抽屉 → 业务目录 → 场次目录。

> 注意：`biz_type=session` 是内部类型，清理任务对认不出的 biz_type 一律保留，不会误删在用目录。

**实测（2026-12，真实链路）**：建临时考试（Upload 题）→ 匿名 `POST /api/public/upload` 上传图片 →
`POST /api/public/saveAnswer` 带场次 token 交卷，结果：

- 附件 `answer_id` 正确绑定到该答卷；
- `folder_id` 指向 `E2E场次A（545730）`，`owner_type=biz`、`biz_type=session`、`depth=4`
  （系统分类 → 考试附件 → 试卷 → 场次）；
- 测试数据已全部清理，试卷总数回到 90。

> **答案结构要求**：上传题的答案必须是 Map —— `{题目id: {空位id: [fileId]}}`。
> 直接写 `{题目id: [fileId]}` 时 `extractFileIds` 取不到值（它只遍历 Map 的 values），
> 文件不会被绑定、也就不会归位到场次目录。这是排查时踩过的坑。



### 3.12 目录树与「我的文件」定位（2.6.3）

**树更短**：`GET /api/file/folder/tree` 不再返回「根目录」「系统分类」这两层纯容器，
前端按 `ownerType` 分成两组并列显示：

```
我的文件          ← 仅老师/管理员有，独立的个人空间
  └ 自建子目录…
系统分类          ← 八个固定抽屉，只读
  ├ 考试附件 / 出卷与题库 / 题目图片 …
```

**「我的文件」只对老师开放**：学员没有个人空间——他们上传的东西都属于答卷，
落在 `考试附件/<试卷>/<场次>`；学员要回看时走「我的资料 → 我上传过的文件」。
判定在 `FileServiceImpl#canHavePersonalSpace`。

**学员回看历史提交**：新增 `GET /api/file/mine`（`file:list`），只查 `create_by=本人`，
「我的资料」页据此展示「我上传过的文件」，含答卷附件。

**老师从自己的空间选文件**：`/api/file/picker` 原来只回 `visibility=1` 的公开文件，
现在改成「全站公开 **或** 我上传的」，并在指定 `folderId` 时按目录取，
所以老师能把自己传的私有资料挂到题目/课程上。

### 4. 删除

删除是三段式，**`/delete` 不再物理删**：

| 动作 | 端点 | 权限 | 行为 |
|---|---|---|---|
| 进回收站 | `POST /api/file/delete` | `file:delete` + 本人上传 | `is_deleted=1` + `deleted_at`/`deleted_by`，blob 与 `t_file_ref` 都保留，`fileCache` 全清 |
| 跨用户删除 | `POST /api/file/manageDelete` | `file:manage` | 同上，但跳过归属校验；旧 `/delete` **不加** `or hasRole('admin')` |
| 还原 | `POST /api/file/restore` | `file:restore` +（本人或 `file:manage`） | 原生 SQL 绕过 `@TableLogic` 把 `is_deleted` 置 0、清 `deleted_*` |
| 彻底删除 | `POST /api/file/purge` | `file:restore` +（本人或 `file:manage`） | 删 blob（按路径引用计数）→ 删 `t_file_ref` → 删 `t_file_share` → 物理删行 |
| 删目录（级联） | `POST /api/file/folder/delete` | `file:folder` + 自己的目录（系统预设分类不可删） | 子目录一起软删；子树里的文件按「本人或 `file:manage`」进回收站，遇到别人的文件整批回滚并提示；返回 `{files, folders}` 用于提示 |

目录删除**不再要求目录为空**：早期实现会拦下「还有子目录 / 还有文件」，现在一次处理完并给数量提示；
系统分类（`owner_type=system`，即 `系统分类 / 考试附件 / 题目图片 / …` 九个抽屉）仍然删不掉，这就是「除系统默认位置外都能删」的边界。

> **自动建的考试目录为什么删不掉**（v2.5.9 起的已知边界）：`FileFolderServiceImpl#requireOwn` 只认
> `owner_type=user` 且 `owner_id=当前用户`，而 `考试附件/<考试名（短码）>` 这类自动目录是 `owner_type=system`，
> 因此**必然被拒**，前端 `canManageFolder` 也早就把入口隐藏了（`ownerType !== 'system'`）。
> 这类目录的生命周期改为**跟随业务对象**：删考试只解引用、不动目录；每日 03:47 的清理任务新增第四步
> `purgeEmptyExamFolders`，把「用户名末尾短码对应的考试已不存在、且子树无文件」的空目录软删。
> 目录结构一变（建/改名/移动/删/还原）都会清 `PROJECT_FOLDERS` 缓存，避免把 `folder_id` 写进已不存在的目录。

引用统计改成**一次批量查询**：`FileMapper#selectReferencedPaths` 用一条 UNION 把同一批 id 的 `file_path`/`thumb_file_path` 里仍被其它行占用的路径取回来，再决定哪些 blob 可删；`deleteByAnswers`、`purgeProjectFiles`、`deleteByOwner`、`replaceOwnerRefs` 全部走 `purgeBatch`，不再 per-file 全表扫。**`origin='managed'` 的文件在这些路径里只删引用、不删物理对象**（文件柜里的文件由用户自己管理）。

### 5. 绑定到答卷

提交答卷时 `AnswerScoringService#beforeSaveAnswer` 调 `FileService#validateAndBindAnswerFiles`：对 `Upload` / `Signature` 题，收集答案里的文件 id，默认上限 20 个（`maxFileCount` 可覆盖），要求全部存在、`storage_type=ANSWER_ATTACHMENT`、属于本项目本题（或历史未绑定但在上一版答案里出现过），且答案为本答卷或尚未绑定；随后写 `answer_id`。绑定后该文件不能被别的答卷复用。

### 6. 导入模板（白名单）

1. `GET /api/file/downloadTemplate?name=…` 要 `file:import` 或 `template:import`（或 admin）。
2. `FileServiceImpl` 只接受 6 个固定 name，映射到真实文件：

   | 请求 name | classpath 文件 |
   |---|---|
   | `用户导入模板` | `旭日云课堂用户导入模板.xlsx` |
   | `学员导入模板` | `学员导入模板.xlsx` |
   | `题库导入模板` | `旭日云课堂题库导入模板.xlsx` |
   | `字典导入模板` | `字典导入模板.xlsx` |
   | `白名单导入模板` | `白名单导入模板.xlsx` |
   | `试卷导入模板` | `旭日云课堂试卷导入模板.docx` |

3. 其它 name、空 name、资源不存在都抛 `ErrorCodeException(ErrorCode.FileNotExists)` → HTTP 404（不会 200 返回空 Resource，也不会 500）。`name` 只用于查表，**绝不拼进 classpath 路径**。
4. 当前前端调用：用户导入 `client/src/pages/system/User.tsx`（`name=用户导入模板`）；题库导入 `client/src/pages/repo/Questions.tsx`（`name=题库导入模板`）；试卷导入 `client/src/features/import/ImportWizard.tsx`（word 分支传 `name=试卷导入模板`，保存名 `试卷导入模板.docx`）；学员导入走 `GET /api/teaching/classes/member/template`（`ImportMembersModal.tsx`），不经过 `/api/file/downloadTemplate`。

### 7. 学员导入模板与批量导入

1. 模板文件：`server/api/src/main/resources/template/学员导入模板.xlsx`；下载接口 `GET /api/teaching/classes/member/template`（`class:member:create` 或 admin）。
2. 格式：只有一张表，第一行表头；数据列依次为 **姓名（必填）、手机号（必填，同时是登录账号）、初始密码（可空，默认 `12345678`）、邮箱（可空）**。密码 8~32 位；手机号匹配 `^1[3-9]\d{9}$`，文件内/库里都不能重复。
3. 模板必须带 `xl/sharedStrings.xml`：当前用 XlsxWriter 生成，因为后端 fastexcel reader 读不到 sharedStrings 会解析失败。不要用会省略 sharedStrings 的库重新生成。
4. 导入接口：`POST /api/teaching/classes/member/import`（multipart：`deptId` + `file`；权限 `class:member:create` 或 admin，服务层再 `assertClassManage`）。任一行失败整批回滚，异常统一「第 N 行：原因」。
5. 导入前先过 `ExcelImportSecurity`：文件 ≤20MB、解压后 ≤100MB、ZIP 条目 ≤1000、行数 ≤20000、列数 ≤500、单元格 ≤32767 字符；损坏/非 xlsx 提示「Excel 文件解析失败，请确认使用模板且文件未损坏」。

### 8. 富文本图片引用与回收

1. 上传时可带 `ownerType`（`project`/`repo`）与 `ownerId`：`FileServiceImpl#upload` 落库后再写一条 `t_file_ref`，把这张图挂到项目或题库上。
2. 保存题面/题库题目时，`ProjectServiceImpl#syncOwnerRefs` 与 `TemplateServiceImpl` 会把 HTML 里的 `/api/public/preview/<fileId>` 扫出来，用 `replaceOwnerRefs` 重建引用：`FileRefServiceImpl#replaceHtml` 先删掉这次消失的引用，再对每个被摘掉的文件判一次「还有没有别的 owner」，没有才物理删。
3. 逻辑删项目只删引用（`deleteByOwner`）；彻底删项目走 `purgeProjectFiles`，连 `answer_id` 非空的答卷附件一起清，避免留下永远没人认领的孤儿。
4. 兜底：`FileOrphanCleanupService` 每天 03:47 跑一次、每批 200 条，分三步——清「`answer_id` 指向已不存在的答卷」的行；清 `ANSWER_ATTACHMENT` 里超过 7 天仍未绑定答卷的上传件；清 `QUESTION_IMAGE` 里超过 7 天、且在 `t_file_ref` 里没有任何项目/题库引用的题面图（导入预览后取消、只预览未保存的残留）。
   **2.4.5 起三步都排除 `origin='managed'`**（文件柜文件既没有 `answer_id` 也常常没有 `t_file_ref`，旧判据会把在用文件当孤儿删掉）；第三步再排除 `answer_id` 非空的行。
5. **答题态富文本图片**（`/api/public/upload` + `RichText` 题）存成 `storage_type=3`，从来没人给它写 `t_file_ref`，于是 7 天后被第三步当孤儿删掉——这就是「答题里插的图过几天不见了」。现在 `validateAndBindAnswerFiles` 会把 `RichText` 答案 HTML 里的 `/api/public/preview/<id>` 扫出来，校验是本题的 `QUESTION_IMAGE` 后按 `owner_type='answer'` 登记引用；`FileRefServiceImpl#bind` 的 ownerType 白名单相应放开到 project/repo/answer。
5. 导入源文档不落盘：`/api/import/parse` 与 `/api/import/ai/parse` 只读请求里的 `MultipartFile`，解析完即丢弃，不写 `t_file`、不写业务目录；超过 `file-size-threshold`（2MB）的临时文件由容器在请求结束时删除。

## 修改指南

### 加文件类型

改 `FileUtils.ALLOWED_EXTENSIONS`（公开答题的兜底白名单）与 `FileServiceImpl.SAFE_INLINE_EXTENSIONS`（能否内联预览，两者不是一回事）。若只是某个题目要放开，配题目的 `fileAccept`，不要动全局白名单。

### 改配额 / 频率

改 `application.yml` 的 `file-storage.*`（`max-public-file-size-mb`、`max-public-uploads-per-minute`、`max-project-storage-mb`、`max-total-public-storage-mb`、`max-image-pixels`、`max-image-width`、`image-quality`）。改大单文件上限时同步改 `spring.servlet.multipart.max-file-size` 与 `max-request-size`，否则会在进 Controller 之前就被容器拒掉。

### 换存储后端

实现 `StorageService`（参考 `LocalStorageService` 的 `resolvePath` 越界校验），在 `StorageAutoConfiguration` 里加一个 `@ConditionalOnProperty` 分支并让 `@ConditionalOnMissingBean` 生效。注意 `t_file.file_path` 存的是相对路径，换后端要做数据迁移，旧行不会自动搬家。

### 换命名/路径策略

改 `file-storage.local.nameStrategy` 与 `pathStrategy`（`LocalStorageNameStrategyEnum` / `LocalStoragePathStrategyEnum`）。只影响新文件；老文件仍按库里的 `file_path` 读，不要批量重写路径。

### 换导出附件命名

命名完全由后端决定，前端不参与：实现在 `AnswerExporter#parseAttachmentNameByExp`，变量来自 `AttachmentNameVariableEnum`（`projectId`、`serialNum`、`serialNumInAnswer`、`uploadDate`、`uploadDateTime`、`sourceName`、`questionTitle`）。新增变量时同步前端导出设置里的提示。

### 加导入模板

1. 把 `xxx导入模板.xlsx`（或 `.docx`）放进 `server/api/src/main/resources/template/`（不要重命名/删除已有模板）。
2. 在 `FileServiceImpl.TEMPLATE_WHITELIST` 加「请求 name → 真实文件名」映射；前端用 `download('/api/file/downloadTemplate', { name: 'xxx导入模板' }, 'xxx导入模板.xlsx')`。docx 走同一张白名单，`downloadTemplate` 会按 `.docx` 给 `application/vnd.openxmlformats-officedocument.wordprocessingml.document`，不用另开接口。
3. 不要给 `name` 传用户可控的任意串；白名单外的 name 一律 404。
4. 需要被 fastexcel 读取的模板要带 `xl/sharedStrings.xml`（可用 XlsxWriter 生成）。

## 权限与数据范围

| 接口 | 权限 | 数据范围 / 约束 |
|---|---|---|
| `POST /api/file/create` | `file:upload` 或 `file:import`（或 admin） | 白名单按入口分档：`publicRead=true` 只收图片，其余按 `FileUtils.ALLOWED_EXTENSIONS`；单文件上限 `max-file-size-mb`（默认 200） |
| `GET /api/file/list` | `file:list` | **始终叠加 `create_by=当前用户`**（有 `file:manage` 才放开）；`ids` 先 trim/去重/丢空，超过 `max-list-ids`（默认 200）直接 400；越权 id 静默丢弃 |
| `GET /api/file` | `file:detail` | 走 `canRead`（本人 / `file:manage` / 答卷作答人 / 有 `answer:grade` 且能读该项目 / `visibility=1` / ACL） |
| `GET /api/file/preview/{id}` | `file:detail` | 同上，返回 `mode`；文件超过 `max-file-size-mb` 时除图片外一律降级 `download` |
| `GET /api/file/preview/{id}/html` | `file:detail` | xlsx/xls/csv 的服务端渲染；响应带 CSP 与 nosniff |
| `POST /api/file/delete` | `file:delete` | 仅本人上传的文件，**只进回收站**；老师可删自己传的，删不了别人的 |
| `POST /api/file/manageDelete` | `file:manage` | 跨用户删除，进回收站；只给管理员 |
| `POST /api/file/restore` | `file:restore` | 从回收站还原，需本人或 `file:manage` |
| `POST /api/file/purge` | `file:restore` | 彻底删除（blob + 引用 + 分享 + 行），需本人或 `file:manage` |
| `POST /api/file/share` | `file:share` | 生成匿名分享 token，需本人或 `file:manage` |
| `DELETE /api/file/share/{id}` | `file:share` | 撤销分享，需本人或 `file:manage` |
| `GET /api/file/downloadTemplate` | `file:import` 或 `template:import`（或 admin） | 白名单 6 个固定 name（5 个 xlsx + 1 个 docx）；未知/缺失 404 |
| `POST /api/teaching/classes/member/import` | `class:member:create` + `assertClassManage` | 目标班可管理；整批事务，逐行校验 |
| `GET /api/teaching/classes/member/template` | `class:member:create` 或 admin | 固定 classpath 学员模板 |
| `POST /api/public/upload` | 无（匿名） | 题型白名单 + 项目状态 + 扩展名 + 大小 + 频率 + 配额 |
| `GET /api/public/preview/{id}` | 无（匿名） | `shared=1` 或答卷附件；Response `Cache-Control: private, no-store`（不再缓存 30 天） |
| `GET /api/public/share/{token}` | 无（匿名） | token 未撤销/未过期/未超次数；计数原子递增 |

角色口径（2.4.5 起）：管理员有全部 `file:*` 加 `course:resource:read`；老师有 `file:list`/`detail`/`import`/`delete`/`upload` 加 `file:folder`/`file:share`/`course:resource:read`；学员新增 `file:list`/`file:detail`/`course:resource:read`（范围=本人）。**`file:manage` 与 `file:restore` 只给管理员**，且不加 `hasRole('admin')` 旁路，否则权限页收不回。学员这 3 个点**不进** `STUDENT_ONLY_PERMISSIONS`（老师也要用，进了会把老师挡掉）。自定义角色不会自动扩权，需在权限页手动勾选。

## 坑与已知限制

- `file:upload` 与 `file:import` 是**兼容性双入口**：`/create` 认两个，`/downloadTemplate` 认 `file:import`/`template:import`。只给 `file:upload` 的角色能传 Logo，但拿不到导入模板。
- `publicUpload` 字段是 `@JsonIgnore`，只能由 `SurveyApi` 在服务端置 true；直接调 `/api/file/create` 走的是「后台上传」分支，不会做项目状态与配额校验。
- 匿名能读的文件必须是 `shared=1`。后台传完 Logo 忘了传 `publicRead=true`，登录页就会裂图，而且没有任何报错。
- 删除权限是「`file:delete` + 本人上传」的合取，不是单纯的权限点；给老师 `file:delete` 不等于能删别人的附件。
- `FileServiceImpl#loadFile` 不做属主校验（导出 zip 内部用），不要把它包装成新接口，否则等于绕开 `loadUserFile`。
- `listFiles` 的 `projectId` / `questionId` 是取回后再 `removeIf`，不是 SQL 条件；数据量大时仍会把该用户全部文件查出来。
- 物理文件按「路径引用计数」删除，所以两个 `t_file` 行指向同一路径时删一行不会掉文件；反过来，手工改过 `file_path` 的历史数据会留下孤儿文件。
- `fileCache` TTL 1 小时（`custom-cache.entries.fileCache`），`FileMapper` 的 `@Cacheable` 只在按 id 取文件时命中；删除会 `allEntries` 清空。
- 改 `file-storage.local.root-path` 不会迁移旧文件；开发环境是相对路径 `./files`，取决于进程工作目录（仓库里那份 `server/files/` 就是它）。
- 上传错误文案统一是 `ErrorCode.FileUploadError`，前端 `humanizeApiError` 会把非中文/内部异常兜底成「服务器内部错误」，排查要看后端日志里的具体分支。
- `downloadTemplate` 只认白名单里的 6 个 name；旧别名/拼写不一致（例如 `题库导入模板`）会 404，不要在前端临时改 name。传 `试卷导入模板` 时下发的是 docx，MIME 由扩展名决定，不要按「模板都是 xlsx」写死前端处理。
- **图片会被重编码，不是原样存**：`sanitizeImage` 只认 jpeg/png/gif/bmp/wbmp，GIF 不动，其余解码后按 1920 宽 / JPEG 0.85 重编码——这些格式的 EXIF（拍摄方向、GPS、时间）会丢，靠原图字节做校验/去重的逻辑也别指望它。扩展名与真实格式不一致会直接拒绝（不再「改个后缀就能传」）。
- **`t_file_ref` 只解决「图还被谁引用」，不负责可见性**：能不能看图仍由 `loadUserFile`（本人或 `shared=1`）与 `loadPublicFile`（只认 `shared=1`）决定；清引用时按 owner 维度删，不按用户维度。
- 学员导入模板必须带 `xl/sharedStrings.xml`：fastexcel reader 依赖 sharedStrings，用会省略它的库重生成会导致「Excel 文件解析失败」。
- 学员导入是整批事务：任一行失败全部回滚，不会出现「导入一半」；第 N 行提示里的序号是 Excel 行号（表头是第 1 行）。
- 当前 React 端没有「附件列表」页面，也没有 `Upload` / `Signature` / `Barcode` 题的作答组件（`client/src/renderer/questions/` 里没有对应文件）；答题附件上传仍由公开接口与旧版页面承担，新页面要接就得补渲染组件。
- 导出附件 zip 的条目名会做 `sanitizeZipEntryName`（去 `..`、去控制字符、截断 200 字符），改命名逻辑时别把这一步去掉。
- **导入的源文档不要落库**：`/api/import/parse`、`/api/import/ai/parse` 都是「读 MultipartFile → 解析 → 丢弃」，不要把源文件存进 `t_file` 或业务目录；否则每导入一次就多一份永久占用。预览阶段抽出的题面图会先上传（预览要显示），但只有进入题干、保存后被 `t_file_ref` 引用才长期保留，未引用的 7 天后由每日清理回收。
- **`/api/file/delete` 不再物理删**：只打软删标记，磁盘占用不会立刻下降，要等 `file:restore` 权限的人 purge 或 `trash-retention-days`（默认 30 天）到期。看到「删了但磁盘没少」先想这条，别去查存储层。
- **`visibility=2` 的 ACL 目前只匹配 `subject_type='user'`**：班级（dept）与角色主体要等 P3 的「老师文件柜/学员视图」一起接，现在写这两种主体不会生效。
- **匿名访问还没收紧到分享 token**：`shared=1` 与答卷附件仍然匿名可读。原因是答题页、成绩单、批改页都用 `<img src="/api/public/preview/...">` 直接拉图，浏览器不会给图片请求带 JWT，收紧会直接裂图；等前端统一签名 URL（P3）再收。答题附件因此仍可能被「拿到链接的人」长期读到，审计上按已知限制处理。
- **`listFiles` 的 `ids` 现在有上限**：默认 200（`file-storage.max-list-ids`），超了返回 400 `FileReferenceInvalid`，不会再整表捞出。任何按 id 批量取文件的调用方都要分批。
- **上传并发闸门默认 8**（`file-storage.max-concurrent-uploads`）：超过直接抛 `FileUploadRateExceeded`（429）。压测或批量导入时调大，别只看 CPU。
- **`origin` 回填只在首次加列时执行一次**：`V2.4.5` 用 `information_schema` 判断列是否已存在，重复跑不会把新写入的 `answer` 误改成 `question`。手工把 `origin` 改坏后，重跑迁移不会自愈，需要自己修数据。
- **目录名重复的唯一键有坑**：`uk_folder_name` 含 `is_deleted`，同名目录软删两次会撞唯一键；所以删除目录时会把 name 改写成 `原名~目录id`（截断到 64 字符内）再软删，名字在删除后没有展示面，不要指望从库里还原原始目录名。
- **删除目录前必须清空**：子树里还有未删除文件时后端直接拒绝（「目录下还有 N 个文件」），不会把文件留在已删目录下变孤儿；调 `countFilesInSubtree` 判断。
- **`file-storage.provider` 默认 local**：只有显式改成 `xfile` 才启用 x-file-storage 适配器；切过去之前必须确认 `dromara.x-file-storage.default-platform` 与 `file-storage.default-platform` 同名，否则运行时报「没有找到对应的存储平台」。`enable-access` 必须保持 `false`，Boot 4 下为 `true` 会因 path pattern 缺失直接启动失败。
- **存量纳管是同步且有上限的**：`POST /api/file/ingest` 单次最多扫 `max-ingest-objects`（默认 5000）个对象，超了返回 `truncated=true`；对象多于上限要分批（用 `prefix` 收窄）。幂等判据是 `(storage_platform, file_path)`，同时把 `thumb_file_path` 算作已存在的对象（否则 `_640x480` 缩略图会被登记成独立文件），并且包含已进回收站的行，所以不会把用户删掉的文件又「恢复」出来。
- **两个平台的列举语义不一致**：当地实现是「整棵树按 key 排序后 marker 翻页」，能扫全量；x-file-storage 适配器的 `listFiles` 对 local-plus 是目录单层、对 S3 是 `delimiter("/")` 单层，而且 marker 的语义也不同（local-plus 是文件名、S3 是 continuation token）。所以 `provider=xfile` 时纳管目前只能扫到给定 prefix 的下一层，接真实 OSS 前必须改造成「分目录递归 + 平台原生 nextMarker」，否则会误判为「扫完了」。
- **预览是可选组件**：`file-preview.enabled` 默认 false，`GET /api/file/preview/{id}` 返回 `{enabled:false}`，前端必须回退到 `fileUrl(id)` 下载。`NoopPreviewService` 是普通 `@Service` 兜底，将来加真实实现时要先把它改成 `@Bean @ConditionalOnMissingBean`，否则会出现两个 `PreviewService` bean 启动失败。
- **课程资料只有契约**：`CourseFileService` 没有实现类，课程实体落地前不要注入它；`t_file_ref` 里不允许出现 `owner_type='course'`。
- **加表/加列必须三处同源**：`init-mysql.sql`（空库建库）+ `db/migration/V<版本>__*.sql`（幂等增量）+ `db/schema.json`（探针契约），并且 `VERSION` 不能低于迁移脚本版本——否则 `SchemaUpgradeService` 会以「发现版本高于当前程序的迁移脚本」拒绝启动。

## 验证

```bash
# 前端类型检查（Setting/User 页的 FormData 与 download 调用）
cd client && npm run check

# 文档与生成物
npm run docs:gen -- --check
npm run docs:check
```

手工探针（登录后带 Cookie）：

```bash
# 1) 后台上传：应返回 t_file 的 id 与 originalName
curl -s -b cookie.txt -F "file=@logo.png" -F "publicRead=true" \
  https://<host>/api/file/create

# 2) 公开预览：shared=1 才是 200，否则 403
curl -s -o /dev/null -w '%{http_code}\n' https://<host>/api/public/preview/<fileId>

# 3) 下载导入模板：应得到 xlsx，不是 JSON
curl -s -b cookie.txt -o t.xlsx -w '%{http_code} %{content_type}\n' \
  "https://<host>/api/file/downloadTemplate?name=%E7%94%A8%E6%88%B7%E5%AF%BC%E5%85%A5%E6%A8%A1%E6%9D%BF"

# 4) 学员导入模板：应 200 且是 xlsx
curl -s -b cookie.txt -o stu.xlsx -w '%{http_code} %{content_type}\n' \
  https://<host>/api/teaching/classes/member/template

# 5) 未知模板名：应 404（JSON body 里 code=4040），而不是 500
curl -s -b cookie.txt -o /dev/null -w '%{http_code}\n' \
  "https://<host>/api/file/downloadTemplate?name=%E4%B8%8D%E5%AD%98%E5%9C%A8"

# 6) 库里核对：一条记录、路径与缩略图都在
docker exec -i mysql mysql -uroot -p"$DB_PASSWORD" surveyking -e "
  SELECT id, original_name, file_path, thumb_file_path, shared, visibility, origin
  FROM t_file WHERE id='<fileId>';"

# 7) ids 越权：学员 token 查别人的 id，应返回空数组而不是别人的文件
curl -s -b student.txt "https://<host>/api/file/list?ids=<他人文件id>"

# 8) 回收站三段：删除 → 还原 → 仍能下载
curl -s -b cookie.txt -X POST -H 'Content-Type: application/json' \
  -d '{"id":"<fileId>"}' https://<host>/api/file/delete
curl -s -b cookie.txt -X POST "https://<host>/api/file/restore?id=<fileId>"
curl -s -b cookie.txt -o out.bin -w '%{http_code}\n' "https://<host>/api/file?id=<fileId>"

# 9) 跨用户删除：管理员走 /manageDelete 成功，走旧 /delete 应 403
curl -s -b admin.txt -X POST -H 'Content-Type: application/json' \
  -d '{"id":"<他人文件id>"}' https://<host>/api/file/manageDelete
curl -s -b admin.txt -o /dev/null -w '%{http_code}\n' -X POST -H 'Content-Type: application/json' \
  -d '{"id":"<他人文件id>"}' https://<host>/api/file/delete

# 10) 分享链接：生成 → 匿名下载 → 撤销后 403
curl -s -b cookie.txt -X POST -H 'Content-Type: application/json' \
  -d '{"id":"<fileId>","days":1}' https://<host>/api/file/share
curl -s -o /dev/null -w '%{http_code}\n' https://<host>/api/public/share/<token>
```

预期：1) 返回 `id`；2) `shared=1` 时 200、否则 403；3) 200 且 `content_type` 为 Excel；4) 学员模板 200、xlsx；5) 未知模板 404；6) 行存在且 `file_path` 落在 `file-storage.local.root-path` 之下；7) 返回 `[]`（不报错、不泄露）；8) 删除后 `is_deleted=1`，还原后能 200 下载；9) 管理员 `/manageDelete` 200、旧 `/delete` 403；10) 生成返回 `token`，匿名下载 200，撤销后 403。

## 相关文档

- [权限、角色与用户组](./permissions.md)
- [权限变更流程（新增权限点/改角色/缓存/迁移）](../flows/permission-change.md)
- [首页与统计](./dashboard.md)
- [权限设计基线（历史推导，部分已过期）](./permissions.md)
- [模块页模板](https://github.com/Hermannmayer/xuri-classroom/blob/main/docs/ai/module-template.md)
- [文档入口与维护规则](../start/docs-workflow.md)
