<!-- 由 npm run docs:gen 生成；不要手改。来源：server/api/**/*.java -->

# 接口表（生成）

> 共 361 个方法级映射。`${api.prefix}` 在运行时由配置替换；权限列为空表示方法上没有 `@PreAuthorize`。

| 方法 | 路径 | 类/方法 | 权限 | 数据权限 |
|---|---|---|---|---|
| POST | `${api.prefix}/ai/paper/pick` | `AiApi#pickPaper` | `hasAuthority('ai:use')` | — |
| GET | `${api.prefix}/ai/paper/job/{jobId}` | `AiApi#job` | `hasAuthority('ai:use')` | — |
| GET | `${api.prefix}/ai/jobs/{jobId}` | `AiApi#getJob` | `hasAuthority('ai:use')` | — |
| POST | `${api.prefix}/ai/jobs/{jobId}/cancel` | `AiApi#cancelJob` | `hasAuthority('ai:use')` | — |
| POST | `${api.prefix}/ai/jobs/{jobId}/retry-failed` | `AiApi#retryFailedJob` | `hasAuthority('ai:use')` | — |
| GET | `${api.prefix}/ai/jobs/mine` | `AiApi#listMyJobs` | `hasAuthority('ai:use')` | — |
| POST | `${api.prefix}/ai/paper/apply` | `AiApi#applyPaper` | `hasAuthority('ai:use') and hasAuthority('project:update')` | — |
| POST | `${api.prefix}/ai/paper/check` | `AiApi#checkPaper` | `hasAuthority('ai:use')` | — |
| POST | `${api.prefix}/ai/repo/audit` | `AiApi#auditRepo` | `hasAuthority('ai:use')` | — |
| POST | `${api.prefix}/ai/repo/audit/apply` | `AiApi#applyRepoAudit` | `hasAuthority('ai:use') and (hasAuthority('repo:update') or hasAuthority('template:update'))` | — |
| POST | `${api.prefix}/ai/repo/audit/apply/async` | `AiApi#applyRepoAuditAsync` | `hasAuthority('ai:use') and (hasAuthority('repo:update') or hasAuthority('template:update'))` | — |
| POST | `${api.prefix}/ai/practice/recommend` | `AiApi#recommendPractice` | `hasAuthority('ai:use') and (hasAuthority('project:report') or hasRole('admin'))` | — |
| POST | `${api.prefix}/ai/notice/draft` | `AiApi#draftNotice` | `hasAuthority('ai:use')` | — |
| POST | `${api.prefix}/ai/question/rewrite` | `AiApi#rewriteQuestion` | `hasAuthority('ai:use')` | — |
| POST | `${api.prefix}/ai/grade/suggest` | `AiApi#suggestGrade` | `hasAuthority('ai:use') and hasAuthority('answer:grade')` | — |
| POST | `${api.prefix}/ai/grade/batch` | `AiApi#batchGrade` | `hasAuthority('ai:use') and hasAuthority('answer:grade')` | — |
| POST | `${api.prefix}/ai/grade/undo` | `AiApi#undoGrade` | `hasAuthority('ai:use') and hasAuthority('answer:grade')` | — |
| POST | `${api.prefix}/ai/report/summary` | `AiApi#summarizeReport` | `hasAuthority('ai:use') and hasAuthority('project:report')` | — |
| POST | `${api.prefix}/ai/chat` | `AiApi#chat` | `hasAuthority('ai:use')` | — |
| GET | `${api.prefix}/ai/status` | `AiApi#status` | `hasAuthority('ai:use')` | — |
| GET | `${api.prefix}/ai/usage/today` | `AiApi#usageToday` | `hasAuthority('ai:use')` | — |
| GET | `${api.prefix}/answer/list` | `AnswerApi#listAnswer` | `hasAuthority('answer:list')` | 是 |
| GET | `${api.prefix}/answer/trash` | `AnswerApi#listAnswerDeleted` | `hasAuthority('answer:list')` | 是 |
| GET | `${api.prefix}/answer` | `AnswerApi#getAnswer` | `hasAuthority('answer:detail')` | — |
| POST | `${api.prefix}/answer/create` | `AnswerApi#saveAnswer` | `hasAuthority('answer:create')` | 是 |
| POST | `${api.prefix}/answer/update` | `AnswerApi#updateAnswer` | `hasAuthority('answer:update')` | 是 |
| POST | `${api.prefix}/answer/delete` | `AnswerApi#deleteAnswer` | `hasAuthority('answer:delete')` | — |
| POST | `${api.prefix}/answer/destroy` | `AnswerApi#batchDestroyAnswer` | `hasAuthority('answer:delete')` | — |
| POST | `${api.prefix}/answer/restore` | `AnswerApi#restoreAnswer` | `hasAuthority('answer:restore') or hasRole('admin')` | — |
| GET | `${api.prefix}/answer/download` | `AnswerApi#download` | `hasAuthority('answer:export')` | — |
| POST | `${api.prefix}/answer/export/token` | `AnswerApi#exportToken` | `hasAuthority('answer:export')` | — |
| POST | `${api.prefix}/answer/upload` | `AnswerApi#upload` | `hasAuthority('answer:upload')` | — |
| POST | `${api.prefix}/answer/export/pdf-job` | `AnswerExportApi#createPdfJob` | `hasAuthority('answer:export')` | — |
| GET | `${api.prefix}/answer/export/pdf-job/recent` | `AnswerExportApi#listRecentPdfJobs` | `hasAuthority('answer:export')` | — |
| GET | `${api.prefix}/answer/export/pdf-job/{id}` | `AnswerExportApi#getPdfJob` | `hasAuthority('answer:export')` | — |
| POST | `${api.prefix}/answer/export/pdf-job/{id}/archive` | `AnswerExportApi#archivePdfJob` | `hasAuthority('answer:export')` | — |
| GET | `${api.prefix}/answer/export/pdf-job/{id}/file` | `AnswerExportApi#downloadPdfJob` | `hasAuthority('answer:export')` | — |
| DELETE | `${api.prefix}/answer/export/pdf-job/{id}` | `AnswerExportApi#cancelPdfJob` | `hasAuthority('answer:export')` | — |
| GET | `${api.prefix}/answer/grade/list` | `AnswerGradeApi#listPending` | `hasAuthority('answer:grade') or hasRole('admin')` | 是 |
| GET | `${api.prefix}/answer/grade/detail` | `AnswerGradeApi#detail` | `hasAuthority('answer:grade') or hasRole('admin')` | — |
| POST | `${api.prefix}/answer/grade` | `AnswerGradeApi#submit` | `hasAuthority('answer:grade') or hasRole('admin')` | — |
| POST | `${api.prefix}/answer/grade/reset` | `AnswerGradeApi#reset` | `hasAuthority('answer:grade') or hasRole('admin')` | — |
| GET | `${api.prefix}/system/api-token` | `ApiTokenApi#list` | `hasRole('admin') or hasAuthority('system:setting:update')` | — |
| POST | `${api.prefix}/system/api-token` | `ApiTokenApi#create` | `hasRole('admin') or hasAuthority('system:setting:update')` | — |
| POST | `${api.prefix}/system/api-token/revoke` | `ApiTokenApi#revoke` | `hasRole('admin') or hasAuthority('system:setting:update')` | — |
| GET | `${api.prefix}/system/audit/list` | `AuditApi#list` | `hasAuthority('system:log:list')` | — |
| GET | `${api.prefix}/system/audit/retention` | `AuditApi#retention` | `hasAuthority('system:log:list')` | — |
| POST | `${api.prefix}/system/audit/clean` | `AuditApi#clean` | `hasRole('admin')` | — |
| GET | `${api.prefix}/system/audit/actions` | `AuditApi#actions` | `hasAuthority('system:log:list')` | — |
| GET | `${api.prefix}/audit/answer-timeline` | `AuditTimelineApi#answerTimeline` | `hasAuthority('answer:detail')` | — |
| POST | `/captcha/get` | `CaptchaApi#get` | — | — |
| POST | `/captcha/check` | `CaptchaApi#check` | — | — |
| POST | `/captcha/verify` | `CaptchaApi#verify` | — | — |
| GET | `${api.prefix}/compose/stats` | `ComposeApi#stats` | `hasAnyAuthority('repo:list','project:create','project:update') or hasRole('admin')` | — |
| POST | `${api.prefix}/compose/plan` | `ComposeApi#plan` | `hasAuthority('project:create') or hasRole('admin')` | — |
| POST | `${api.prefix}/compose/create` | `ComposeApi#create` | `hasAuthority('project:create') or hasRole('admin')` | — |
| POST | `${api.prefix}/compose/pick` | `ComposeApi#pick` | `hasAnyAuthority('project:create','project:update') or hasRole('admin')` | — |
| GET | `${api.prefix}/course/list` | `CourseApi#list` | `hasAuthority('course:list') or hasRole('admin')` | — |
| GET | `${api.prefix}/course/{id}` | `CourseApi#getById` | `hasAuthority('course:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/course/create` | `CourseApi#create` | `hasAuthority('course:manage') or hasRole('admin')` | — |
| POST | `${api.prefix}/course/update` | `CourseApi#update` | `hasAuthority('course:manage') or hasRole('admin')` | — |
| POST | `${api.prefix}/course/delete` | `CourseApi#delete` | `hasAuthority('course:manage') or hasRole('admin')` | — |
| GET | `${api.prefix}/course/periods` | `CourseApi#listPeriods` | `isAuthenticated()` | — |
| POST | `${api.prefix}/course/periods/save` | `CourseApi#savePeriods` | `hasAuthority('schedule:manage') or hasRole('admin')` | — |
| GET | `${api.prefix}/dashboard/list` | `DashboardApi#listDashboard` | `hasAuthority('project:detail')` | — |
| GET | `${api.prefix}/dashboard/overview` | `DashboardApi#overview` | `hasAuthority('portal:admin') or hasRole('admin')` | — |
| GET | `${api.prefix}/dashboard/trend` | `DashboardApi#trend` | `hasAuthority('portal:admin') or hasRole('admin')` | — |
| GET | `${api.prefix}/dashboard/teacher` | `DashboardApi#teacher` | `hasAuthority('project:detail') or hasRole('admin')` | — |
| GET | `${api.prefix}/dashboard/teacher/trend` | `DashboardApi#teacherTrend` | `hasAuthority('project:detail') or hasRole('admin')` | — |
| GET | `${api.prefix}/dashboard/student` | `DashboardApi#student` | `hasAuthority('project:detail') or hasRole('admin')` | — |
| GET | `${api.prefix}/system/dept/list` | `DeptApi#listDept` | `hasAnyAuthority('system:dept:list','org:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/system/dept/create` | `DeptApi#addOrg` | `hasAuthority('system:dept:create')` | — |
| POST | `${api.prefix}/system/dept/update` | `DeptApi#updateOrg` | `hasAuthority('system:dept:update')` | — |
| GET | `${api.prefix}/system/dept/delete-check` | `DeptApi#deleteCheck` | `hasAuthority('system:dept:delete') or hasRole('admin')` | — |
| POST | `${api.prefix}/system/dept/delete` | `DeptApi#deleteOrg` | `hasAuthority('system:dept:delete')` | — |
| POST | `${api.prefix}/system/dept/sort` | `DeptApi#sortOrg` | `hasAuthority('system:dept:create')` | — |
| GET | `${api.prefix}/system/dict/list` | `DictApi#listDict` | `hasAuthority('system:dict:list')` | — |
| POST | `${api.prefix}/system/dict/create` | `DictApi#addDict` | `hasAuthority('system:dict:create')` | — |
| POST | `${api.prefix}/system/dict/update` | `DictApi#updateDict` | `hasAuthority('system:dict:update')` | — |
| POST | `${api.prefix}/system/dict/delete` | `DictApi#deleteDict` | `hasAuthority('system:dict:delete')` | — |
| GET | `${api.prefix}/system/dictItem/list` | `DictApi#listDictItem` | `hasAuthority('system:dictItem:list')` | — |
| POST | `${api.prefix}/system/dictItem/create` | `DictApi#createDictItem` | `hasAuthority('system:dictItem:create')` | — |
| POST | `${api.prefix}/system/dictItem/update` | `DictApi#updateItem` | `hasAuthority('system:dictItem:update')` | — |
| POST | `${api.prefix}/system/dictItem/import` | `DictApi#importDictItem` | `hasAuthority('system:dictItem:import')` | — |
| POST | `${api.prefix}/system/dictItem/delete` | `DictApi#deleteDictItem` | `hasAuthority('system:dictItem:delete')` | — |
| GET | `${api.prefix}/exercise/list` | `ExerciseApi#historyExercise` | `hasAuthority('exercise:list')` | — |
| POST | `${api.prefix}/exercise/delete` | `ExerciseApi#deleteExercise` | `hasAuthority('exercise:list')` | — |
| GET | `${api.prefix}/public/features` | `FeatureFlagApi#features` | — | — |
| GET | `${api.prefix}/file` | `FileApi#getFile` | `hasAuthority('file:detail')` | — |
| GET | `${api.prefix}/file/list` | `FileApi#listFiles` | `hasAuthority('file:list')` | — |
| GET | `${api.prefix}/file/page` | `FileApi#pageFiles` | `hasAuthority('file:list')` | — |
| GET | `${api.prefix}/file/picker` | `FileApi#pickerFiles` | `hasAuthority('file:detail')` | — |
| POST | `${api.prefix}/file/move` | `FileApi#moveFiles` | `hasAuthority('file:folder')` | — |
| POST | `${api.prefix}/file/create` | `FileApi#upload` | `hasAnyAuthority('file:upload','file:import') or hasRole('admin')` | — |
| POST | `${api.prefix}/file/delete` | `FileApi#deleteImage` | `hasAuthority('file:delete')` | — |
| POST | `${api.prefix}/file/deleteBatch` | `FileApi#deleteBatch` | `hasAuthority('file:delete')` | — |
| POST | `${api.prefix}/file/restore` | `FileApi#restore` | `hasAuthority('file:restore')` | — |
| POST | `${api.prefix}/file/purge` | `FileApi#purge` | `hasAuthority('file:restore')` | — |
| POST | `${api.prefix}/file/restore/batch` | `FileApi#restoreBatch` | `hasAuthority('file:restore')` | — |
| POST | `${api.prefix}/file/purge/batch` | `FileApi#purgeBatch` | `hasAuthority('file:restore')` | — |
| GET | `${api.prefix}/file/share/list` | `FileApi#listShares` | `hasAuthority('file:share')` | — |
| POST | `${api.prefix}/file/share` | `FileApi#createShare` | `hasAuthority('file:share')` | — |
| DELETE | `${api.prefix}/file/share/{id}` | `FileApi#revokeShare` | `hasAuthority('file:share')` | — |
| POST | `${api.prefix}/file/manageDelete` | `FileApi#manageDelete` | `hasAuthority('file:manage')` | — |
| POST | `${api.prefix}/file/ingest` | `FileApi#ingest` | `hasAuthority('file:manage')` | — |
| POST | `${api.prefix}/file/download/zip` | `FileApi#downloadZip` | `hasAuthority('file:detail')` | — |
| GET | `${api.prefix}/file/storage` | `FileApi#storage` | `hasAuthority('file:manage')` | — |
| GET | `${api.prefix}/file/mine` | `FileApi#myUploads` | `hasAuthority('file:list')` | — |
| GET | `${api.prefix}/file/policy` | `FileApi#filePolicy` | `hasAuthority('file:manage')` | — |
| POST | `${api.prefix}/file/policy` | `FileApi#updateFilePolicy` | `hasAuthority('file:manage')` | — |
| GET | `${api.prefix}/file/downloadTemplate` | `FileApi#downloadTemplate` | `hasAnyAuthority('file:import','template:import') or hasRole('admin')` | — |
| GET | `${api.prefix}/file/folder/tree` | `FileFolderApi#tree` | `hasAuthority('file:list')` | — |
| POST | `${api.prefix}/file/folder/create` | `FileFolderApi#create` | `hasAuthority('file:folder')` | — |
| PUT | `${api.prefix}/file/folder/update` | `FileFolderApi#update` | `hasAuthority('file:folder')` | — |
| POST | `${api.prefix}/file/folder/move` | `FileFolderApi#move` | `hasAuthority('file:folder')` | — |
| GET | `${api.prefix}/file/folder/trash` | `FileFolderApi#trash` | `hasAuthority('file:folder')` | — |
| POST | `${api.prefix}/file/folder/restore` | `FileFolderApi#restore` | `hasAuthority('file:folder')` | — |
| POST | `${api.prefix}/file/folder/purge` | `FileFolderApi#purge` | `hasAuthority('file:folder')` | — |
| POST | `${api.prefix}/file/folder/delete` | `FileFolderApi#delete` | `hasAuthority('file:folder')` | — |
| GET | `${api.prefix}/file/{id}/refs` | `FileRefApi#listRefs` | `hasAuthority('file:detail')` | — |
| POST | `${api.prefix}/import/parse` | `ImportApi#parse` | `hasAnyAuthority('project:create','project:update','template:import') or hasRole('admin')` | — |
| POST | `${api.prefix}/import/ai/parse` | `ImportApi#parseByAi` | `hasAuthority('ai:use') and (hasAnyAuthority('project:create','project:update','template:import') or hasRole('admin'))` | — |
| POST | `${api.prefix}/import/record` | `ImportApi#record` | `hasAnyAuthority('project:update') or hasRole('admin')` | 是 |
| POST | `${api.prefix}/system/local-reset-admin` | `LocalAdminResetApi#localResetAdmin` | — | — |
| GET | `${api.prefix}/my-report/list` | `MyReportApi#listMine` | `hasAuthority('project:report') or hasRole('admin')` | — |
| GET | `${api.prefix}/notice/list` | `NoticeApi#list` | `hasAuthority('notice:list') or hasRole('admin')` | — |
| GET | `${api.prefix}/notice/unread-count` | `NoticeApi#unreadCount` | `hasAuthority('notice:list') or hasRole('admin')` | — |
| GET | `${api.prefix}/notice` | `NoticeApi#detail` | `hasAuthority('notice:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/notice/read` | `NoticeApi#read` | `hasAuthority('notice:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/notice/create` | `NoticeApi#create` | `hasAnyAuthority('notice:manage:system','notice:manage:class') or hasRole('admin')` | — |
| POST | `${api.prefix}/notice/update` | `NoticeApi#update` | `hasAnyAuthority('notice:manage:system','notice:manage:class') or hasRole('admin')` | — |
| POST | `${api.prefix}/notice/publish` | `NoticeApi#publish` | `hasAnyAuthority('notice:manage:system','notice:manage:class') or hasRole('admin')` | — |
| POST | `${api.prefix}/notice/archive` | `NoticeApi#archive` | `hasAnyAuthority('notice:manage:system','notice:manage:class') or hasRole('admin')` | — |
| POST | `${api.prefix}/notice/delete` | `NoticeApi#delete` | `hasAnyAuthority('notice:manage:system','notice:manage:class') or hasRole('admin')` | — |
| POST | `${api.prefix}/public/oauth/login/{provider}/start` | `OAuthApi#startLogin` | — | — |
| POST | `${api.prefix}/oauth/bind/{provider}/start` | `OAuthApi#startBind` | `isAuthenticated()` | — |
| POST | `${api.prefix}/public/oauth/survey/wechat/start` | `OAuthApi#startSurveyWechat` | `isAuthenticated()` | — |
| GET | `${api.prefix}/public/oauth/callback/{channel}` | `OAuthApi#callback` | — | — |
| GET | `${api.prefix}/public/oauth/register/{ticket}` | `OAuthApi#registration` | — | — |
| POST | `${api.prefix}/public/oauth/register/{ticket}` | `OAuthApi#completeRegistration` | — | — |
| GET | `${api.prefix}/oauth/bindings` | `OAuthApi#bindings` | `isAuthenticated()` | — |
| DELETE | `${api.prefix}/oauth/bindings/{bindingId}` | `OAuthApi#unbind` | `isAuthenticated()` | — |
| GET | `${api.prefix}/paper/{id}/docx` | `PaperExportApi#docx` | `hasAuthority('project:detail') or hasRole('admin')` | 是 |
| GET | `${api.prefix}/file/preview/{id}` | `PreviewApi#describe` | `hasAuthority('file:detail')` | — |
| GET | `${api.prefix}/file/preview/{id}/html` | `PreviewApi#renderHtml` | `hasAuthority('file:detail')` | — |
| GET | `${api.prefix}/file/preview/{id}/slide/{index}` | `PreviewApi#renderSlide` | `hasAuthority('file:detail')` | — |
| GET | `${api.prefix}/project/list` | `ProjectApi#listProject` | `hasAuthority('project:list') or hasAuthority('exercise:list')` | — |
| GET | `${api.prefix}/project/categories` | `ProjectApi#categories` | `hasAuthority('project:list') or hasRole('admin')` | — |
| GET | `${api.prefix}/project/tree` | `ProjectApi#tree` | `hasAuthority('project:list') or hasRole('admin')` | — |
| GET | `${api.prefix}/project` | `ProjectApi#getProject` | `hasAuthority('project:detail')` | 是 |
| GET | `${api.prefix}/project/{id}/sessions` | `ProjectApi#listProjectSessions` | `hasAuthority('project:detail')` | 是 |
| POST | `${api.prefix}/project/{id}/sessions` | `ProjectApi#createProjectSession` | `hasAuthority('project:update')` | 是 |
| PUT | `${api.prefix}/project/{id}/sessions` | `ProjectApi#updateProjectSession` | `hasAuthority('project:update')` | 是 |
| DELETE | `${api.prefix}/project/{id}/sessions/{sessionId}` | `ProjectApi#deleteProjectSession` | `hasAuthority('project:update')` | 是 |
| GET | `${api.prefix}/project/class-anonymous-stats` | `ProjectApi#classAnonymousStats` | `hasAuthority('project:report') or hasRole('admin')` | 是 |
| GET | `${api.prefix}/project/setting` | `ProjectApi#getSetting` | `hasAuthority('project:detail')` | 是 |
| POST | `${api.prefix}/project/create` | `ProjectApi#addProject` | `hasAuthority('project:create')` | 是 |
| POST | `${api.prefix}/project/update` | `ProjectApi#updateProject` | `hasAuthority('project:update')` | 是 |
| POST | `${api.prefix}/project/status` | `ProjectApi#updateProjectStatus` | `hasAuthority('project:publish') or hasRole('admin')` | 是 |
| POST | `${api.prefix}/project/delete` | `ProjectApi#deleteProject` | `hasAuthority('project:delete')` | 是 |
| GET | `${api.prefix}/project/partner/list` | `ProjectApi#listProjectPartner` | `hasAuthority('project:detail')` | 是 |
| POST | `${api.prefix}/project/partner/create` | `ProjectApi#addProjectPartner` | `hasAuthority('project:partner') or hasRole('admin')` | 是 |
| POST | `${api.prefix}/project/partner/delete` | `ProjectApi#deleteProjectPartner` | `hasAuthority('project:partner') or hasRole('admin')` | 是 |
| POST | `${api.prefix}/project/partner/update` | `ProjectApi#updateProjectPartner` | `hasAuthority('project:partner') or hasRole('admin')` | 是 |
| GET | `${api.prefix}/project/partner/download` | `ProjectApi#downloadPartner` | `hasAuthority('project:partner') or hasRole('admin')` | 是 |
| POST | `${api.prefix}/project/partner/import` | `ProjectApi#importPartner` | `hasAuthority('project:partner') or hasRole('admin')` | 是 |
| GET | `${api.prefix}/project/trash` | `ProjectApi#getDeleted` | `hasAuthority('project:list')` | 是 |
| POST | `${api.prefix}/project/destroy` | `ProjectApi#batchDestroyProject` | `hasAuthority('project:delete')` | — |
| POST | `${api.prefix}/project/restore` | `ProjectApi#restoreProject` | `hasAuthority('project:create')` | — |
| POST | `${api.prefix}/project/selectUser` | `ProjectApi#selectUser` | `hasAnyAuthority('project:detail','project:create','project:update')` | — |
| POST | `${api.prefix}/project/selectDept` | `ProjectApi#selectDept` | `hasAnyAuthority('project:detail','project:create','project:update')` | — |
| POST | `${api.prefix}/project/selectRole` | `ProjectApi#selectRole` | `hasAnyAuthority('project:detail','project:create','project:update')` | — |
| POST | `${api.prefix}/project/selectPosition` | `ProjectApi#selectPosition` | `hasAnyAuthority('project:detail','project:create','project:update')` | — |
| POST | `${api.prefix}/project/selectTemplate` | `ProjectApi#selectTemplate` | `hasAnyAuthority('project:detail','project:create','project:update')` | — |
| POST | `${api.prefix}/project/selectRepo` | `ProjectApi#selectRepo` | — | — |
| POST | `${api.prefix}/project/selectTag` | `ProjectApi#selectTag` | — | — |
| POST | `${api.prefix}/project/export/token` | `ProjectExportApi#exportToken` | `hasAuthority('project:detail') or hasRole('admin')` | — |
| GET | `${api.prefix}/project/{id}/export/json` | `ProjectExportApi#exportJson` | `hasAuthority('project:detail') or hasRole('admin')` | 是 |
| GET | `${api.prefix}/project/{id}/export/docx` | `ProjectExportApi#exportDocx` | `hasAuthority('project:detail') or hasRole('admin')` | 是 |
| GET | `${api.prefix}/repo/list` | `RepoApi#listRepo` | `hasAnyAuthority('repo:list', 'exercise:list')` | — |
| GET | `${api.prefix}/repo/categories` | `RepoApi#listRepoCategories` | `hasAuthority('repo:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/repo/categories/create` | `RepoApi#createRepoCategory` | `hasAuthority('repo:create') or hasRole('admin')` | — |
| POST | `${api.prefix}/repo/categories/rename` | `RepoApi#renameRepoCategory` | `hasAuthority('repo:create') or hasRole('admin')` | — |
| POST | `${api.prefix}/repo/categories/move` | `RepoApi#moveRepoCategory` | `hasAuthority('repo:create') or hasRole('admin')` | — |
| POST | `${api.prefix}/repo/categories/delete` | `RepoApi#deleteRepoCategory` | `hasAuthority('repo:create') or hasRole('admin')` | — |
| GET | `${api.prefix}/repo/report` | `RepoApi#report` | `hasAuthority('repo:report')` | — |
| GET | `${api.prefix}/repo/detail` | `RepoApi#getRpo` | `hasAnyAuthority('repo:detail','repo:questions:read')` | — |
| POST | `${api.prefix}/repo/create` | `RepoApi#addRepo` | `hasAuthority('repo:create')` | — |
| POST | `${api.prefix}/repo/update` | `RepoApi#updateRepo` | `hasAuthority('repo:update')` | — |
| POST | `${api.prefix}/repo/delete` | `RepoApi#deleteRepo` | `hasAuthority('repo:delete')` | — |
| GET | `${api.prefix}/repo/partner/list` | `RepoApi#listRepoPartner` | `hasAuthority('repo:list')` | — |
| POST | `${api.prefix}/repo/partner/create` | `RepoApi#addRepoPartner` | `hasAuthority('repo:grant') or hasRole('admin')` | — |
| POST | `${api.prefix}/repo/partner/delete` | `RepoApi#deleteRepoPartner` | `hasAuthority('repo:grant') or hasRole('admin')` | — |
| POST | `${api.prefix}/repo/partner/update` | `RepoApi#updateRepoPartner` | `hasAuthority('repo:grant') or hasRole('admin')` | — |
| POST | `${api.prefix}/repo/batchCreate` | `RepoApi#batchAddRepoTemplate` | `hasAuthority('repo:create')` | — |
| POST | `${api.prefix}/repo/unbind` | `RepoApi#batchUnBindTemplate` | `hasAuthority('repo:update')` | — |
| POST | `${api.prefix}/repo/pick` | `RepoApi#pickQuestionFromRepo` | `hasAnyAuthority('repo:detail','repo:book','repo:practice') or hasRole('admin')` | — |
| POST | `${api.prefix}/repo/import` | `RepoApi#importFromTemplate` | `hasAuthority('template:import') or hasRole('admin')` | — |
| POST | `${api.prefix}/repo/import/questions` | `RepoApi#importQuestions` | `hasAuthority('template:import') or hasRole('admin')` | — |
| GET | `${api.prefix}/repo/book/list` | `RepoApi#listUserBook` | `hasAnyAuthority('repo:book','repo:practice')` | — |
| GET | `${api.prefix}/repo/book/question` | `RepoApi#getUserBookQuestion` | `hasAnyAuthority('repo:book','repo:practice')` | — |
| POST | `${api.prefix}/repo/book/create` | `RepoApi#createUserBook` | `hasAuthority('repo:book')` | — |
| GET | `${api.prefix}/repo/book/favorites` | `RepoApi#listFavorites` | `hasAnyAuthority('repo:book','repo:practice')` | — |
| POST | `${api.prefix}/repo/book/favorite` | `RepoApi#toggleFavorite` | `hasAuthority('repo:book')` | — |
| POST | `${api.prefix}/repo/book/update` | `RepoApi#updateUserBook` | `hasAuthority('repo:book')` | — |
| POST | `${api.prefix}/repo/book/delete` | `RepoApi#deleteUserBook` | `hasAuthority('repo:book')` | — |
| GET | `${api.prefix}/repo/export` | `RepoApi#exportRepoQuestions` | `hasAuthority('repo:export')` | — |
| POST | `${api.prefix}/repo/export/token` | `RepoApi#exportToken` | `hasAuthority('repo:export') or hasAuthority('answer:export')` | — |
| GET | `/api/repo/tag/list` | `RepoTagApi#list` | `hasAuthority('repo:list')` | — |
| POST | `/api/repo/tag/approve` | `RepoTagApi#approve` | `hasAuthority('repo:update')` | — |
| POST | `/api/repo/tag/merge` | `RepoTagApi#merge` | `hasAuthority('repo:update')` | — |
| POST | `/api/repo/tag/rename` | `RepoTagApi#rename` | `hasAuthority('repo:update')` | — |
| POST | `/api/repo/tag/organize/propose` | `RepoTagApi#propose` | `hasAuthority('repo:update')` | — |
| GET | `/api/repo/tag/organize/jobs` | `RepoTagApi#organizeJobs` | `hasAuthority('repo:update')` | — |
| POST | `/api/repo/tag/organize/apply` | `RepoTagApi#applyOrganize` | `hasAuthority('repo:update')` | — |
| POST | `${api.prefix}/report/statistics` | `ReportApi#statProject` | `hasAuthority('project:report') or hasRole('admin')` | 是 |
| GET | `${api.prefix}/report/class/{shortId}` | `ReportApi#getClassData` | `hasAuthority('project:report') or hasRole('admin')` | 是 |
| GET | `${api.prefix}/report/class/{shortId}/analytics` | `ReportApi#getClassAnalytics` | `hasAuthority('project:report') or hasRole('admin')` | — |
| GET | `${api.prefix}/report/{shortId}/analytics` | `ReportApi#getAnalytics` | `hasAuthority('project:report')` | 是 |
| GET | `${api.prefix}/report/{shortId}` | `ReportApi#getData` | `hasAuthority('project:report')` | 是 |
| REQUEST | `${api.prefix}/system/role/list` | `RoleApi#roles` | `hasAuthority('system:role:list')` | — |
| GET | `${api.prefix}/system/role/options` | `RoleApi#roleOptions` | `hasAnyAuthority('system:role:list','system:dept:list','system:dept:update','org:list','class:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/system/role/create` | `RoleApi#createRole` | `hasAuthority('system:role:create')` | — |
| POST | `${api.prefix}/system/role/update` | `RoleApi#updateRole` | `hasAuthority('system:role:update')` | — |
| POST | `${api.prefix}/system/role/delete` | `RoleApi#deleteRole` | `hasAuthority('system:role:delete')` | — |
| GET | `${api.prefix}/system/permission/list` | `RoleApi#permissions` | `hasAuthority('system:role:list') or hasRole('admin')` | — |
| GET | `${api.prefix}/system/permission/diff` | `RoleApi#extractCodeDiffDbPermissions` | `hasRole('admin')` | — |
| GET | `${api.prefix}/system/user/{userId}/effective-permissions` | `RoleApi#getUserEffectivePermissions` | `hasAuthority('system:role:list') or hasAuthority('system:user:list') or hasRole('admin')` | — |
| GET | `${api.prefix}/schedule/class-schedules` | `ScheduleApi#listClassSchedules` | `hasAuthority('schedule:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/schedule/class-schedule/save` | `ScheduleApi#saveClassSchedule` | `hasAuthority('schedule:manage') or hasRole('admin')` | — |
| POST | `${api.prefix}/schedule/class-schedule/publish` | `ScheduleApi#publishClassSchedule` | `hasAuthority('schedule:manage') or hasRole('admin')` | — |
| GET | `${api.prefix}/schedule/items` | `ScheduleApi#listItems` | `hasAuthority('schedule:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/schedule/item/save` | `ScheduleApi#saveItem` | `hasAnyAuthority('schedule:manage','schedule:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/schedule/item/batch` | `ScheduleApi#batchCreateItems` | `hasAuthority('schedule:manage') or hasRole('admin')` | — |
| POST | `${api.prefix}/schedule/item/status` | `ScheduleApi#updateItemStatus` | `hasAuthority('schedule:manage') or hasRole('admin')` | — |
| POST | `${api.prefix}/schedule/item/delete` | `ScheduleApi#deleteItem` | `hasAuthority('schedule:manage') or hasRole('admin')` | — |
| POST | `${api.prefix}/schedule/item/check-conflict` | `ScheduleApi#checkConflicts` | `hasAuthority('schedule:manage') or hasRole('admin')` | — |
| GET | `${api.prefix}/schedule/item/template` | `ScheduleApi#downloadImportTemplate` | `hasAuthority('schedule:manage') or hasRole('admin')` | — |
| POST | `${api.prefix}/schedule` | `ScheduleApi#importItems` | `hasAuthority('schedule:manage') or hasRole('admin')` | — |
| GET | `${api.prefix}/schedule/exam/selectable` | `ScheduleExamApi#listSelectable` | `hasAuthority('schedule:exam:dispatch') or hasRole('admin')` | — |
| GET | `${api.prefix}/schedule/exam/list` | `ScheduleExamApi#listByItem` | `hasAuthority('schedule:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/schedule/exam/dispatch` | `ScheduleExamApi#dispatch` | `hasAuthority('schedule:exam:dispatch') or hasRole('admin')` | — |
| POST | `${api.prefix}/schedule/exam/cancel` | `ScheduleExamApi#cancel` | `hasAuthority('schedule:exam:dispatch') or hasRole('admin')` | — |
| POST | `${api.prefix}/schedule/exam/retry` | `ScheduleExamApi#retry` | `hasAuthority('schedule:exam:dispatch') or hasRole('admin')` | — |
| GET | `${api.prefix}/schedule/student/week` | `ScheduleStudentApi#listWeek` | `hasAuthority('schedule:student:view') or hasRole('admin')` | — |
| GET | `${api.prefix}/schedule/student/item/{id}` | `ScheduleStudentApi#getItemDetail` | `hasAuthority('schedule:student:view') or hasRole('admin')` | — |
| GET | `${api.prefix}/public/setup/status` | `SetupApi#status` | — | — |
| POST | `${api.prefix}/public/setup/init` | `SetupApi#init` | — | — |
| POST | `${api.prefix}/public/loadProject` | `SurveyApi#loadProject` | — | — |
| POST | `${api.prefix}/public/projectOutline` | `SurveyApi#projectOutline` | — | — |
| POST | `${api.prefix}/public/validateProjectOutline` | `SurveyApi#validateProjectOutline` | — | — |
| POST | `${api.prefix}/public/question` | `SurveyApi#question` | — | — |
| POST | `${api.prefix}/public/questions/batch` | `SurveyApi#questionsBatch` | — | — |
| POST | `${api.prefix}/public/validateProject` | `SurveyApi#validateProject` | — | — |
| POST | `${api.prefix}/public/saveAnswer` | `SurveyApi#saveAnswer` | — | — |
| POST | `${api.prefix}/public/tempSaveAnswer` | `SurveyApi#tempSaveAnswer` | — | — |
| POST | `${api.prefix}/public/upload` | `SurveyApi#upload` | — | — |
| GET | `${api.prefix}/public/preview/{attachmentId}` | `SurveyApi#preview` | — | — |
| GET | `${api.prefix}/public/preview/{attachmentId}/html` | `SurveyApi#previewHtml` | — | — |
| GET | `${api.prefix}/public/preview/{attachmentId}/slide/{index}` | `SurveyApi#previewSlide` | — | — |
| GET | `${api.prefix}/public/share/{token}` | `SurveyApi#shareDownload` | — | — |
| POST | `${api.prefix}/public/loadQuery` | `SurveyApi#loadQuery` | — | — |
| POST | `${api.prefix}/public/getQueryResult` | `SurveyApi#getQueryResult` | — | — |
| POST | `${api.prefix}/public/loadExamResult` | `SurveyApi#loadExamResult` | — | — |
| POST | `${api.prefix}/public/loadLinkResult` | `SurveyApi#loadLinkResult` | — | — |
| POST | `${api.prefix}/public/exam/switch-screen` | `SurveyApi#recordSwitchScreen` | — | — |
| POST | `${api.prefix}/public/attempts` | `SurveyApi#listAttempts` | — | — |
| GET | `${api.prefix}/public/anonymous/answers` | `SurveyApi#anonymousAnswers` | — | — |
| POST | `${api.prefix}/public/anonymous/claim` | `SurveyApi#claimAnonymousAnswers` | — | — |
| POST | `${api.prefix}/public/resetAnonymousSession` | `SurveyApi#resetAnonymousSession` | — | — |
| GET | `${api.prefix}/system/backup` | `SystemBackupApi#fullSiteBackup` | `hasRole('admin') or hasAuthority('system:setting:update')` | — |
| POST | `${api.prefix}/system` | `SystemBackupApi#restoreBackup` | `hasRole('admin') or hasAuthority('system:setting:update')` | — |
| POST | `${api.prefix}/system/anonymous/cleanup` | `SystemBackupApi#cleanupAnonymousAnswers` | `hasRole('admin') or hasAuthority('system:setting:update')` | — |
| GET | `${api.prefix}/system/logs/export` | `SystemBackupApi#exportDiagnostics` | `hasAuthority('system:log:list')` | — |
| POST | `${api.prefix}/system/protection` | `SystemProtectionApi#updateProtection` | `hasAuthority('content:protect') or hasRole('admin')` | — |
| GET | `${api.prefix}/system` | `SystemSettingApi#getSystemInfo` | — | — |
| GET | `${api.prefix}/system/aiSetting` | `SystemSettingApi#getSystemAiSetting` | `hasRole('admin') or hasAuthority('system:setting:update')` | — |
| POST | `${api.prefix}/system/aiModels` | `SystemSettingApi#aiModels` | `hasRole('admin') or hasAuthority('system:setting:update')` | — |
| GET | `${api.prefix}/system/oauthSetting` | `SystemSettingApi#getOAuthSetting` | `hasRole('admin')` | — |
| POST | `${api.prefix}/system/oauthSetting` | `SystemSettingApi#updateOAuthSetting` | `hasRole('admin')` | — |
| POST | `${api.prefix}/system/oauthSetting/test` | `SystemSettingApi#testOAuthSetting` | `hasRole('admin')` | — |
| POST | `${api.prefix}/system/update` | `SystemSettingApi#updateSystemInfo` | `hasRole('admin') or hasAuthority('system:setting:update')` | — |
| GET | `${api.prefix}/system/version` | `SystemUpdateApi#version` | — | — |
| POST | `${api.prefix}/system/schema/upgrade` | `SystemUpdateApi#upgradeSchema` | `hasRole('admin') or hasAuthority('system:setting:update')` | — |
| GET | `${api.prefix}/system/update/check` | `SystemUpdateApi#checkUpdate` | `isAuthenticated()` | — |
| GET | `${api.prefix}/system/update/pending` | `SystemUpdateApi#updatePending` | `hasAuthority('system:setting:update')` | — |
| POST | `${api.prefix}/system/update/download` | `SystemUpdateApi#downloadUpdate` | `hasAuthority('system:setting:update')` | — |
| GET | `${api.prefix}/system/update/download/status` | `SystemUpdateApi#downloadStatus` | `hasAuthority('system:setting:update')` | — |
| GET | `${api.prefix}/system/update/downloads` | `SystemUpdateApi#downloadHistory` | `hasAuthority('system:setting:update')` | — |
| DELETE | `${api.prefix}/system/update/downloads/{version}` | `SystemUpdateApi#deleteDownload` | `hasAuthority('system:setting:update')` | — |
| POST | `${api.prefix}/system/update/downloads/delete` | `SystemUpdateApi#deleteDownloadPost` | `hasAuthority('system:setting:update')` | — |
| POST | `${api.prefix}/system/update/downloads/clear` | `SystemUpdateApi#clearDownloads` | `hasAuthority('system:setting:update')` | — |
| POST | `${api.prefix}/system/update/apply` | `SystemUpdateApi#applyUpdate` | `hasAuthority('system:setting:update')` | — |
| GET | `${api.prefix}/teaching/projects` | `TeachingApi#myProjects` | `hasAuthority('project:report') or hasRole('admin')` | — |
| GET | `${api.prefix}/teaching/classes` | `TeachingApi#classes` | `hasAuthority('project:report') or hasRole('admin')` | — |
| GET | `${api.prefix}/teaching/classes/answers` | `TeachingApi#classAnswers` | `hasAuthority('project:report') or hasRole('admin')` | — |
| GET | `${api.prefix}/teaching/classes/unsubmitted` | `TeachingApi#unsubmittedStudents` | `hasAuthority('class:detail') or hasRole('admin')` | — |
| GET | `${api.prefix}/teaching/classes/tree` | `TeachingApi#classTree` | `hasAuthority('class:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/create` | `TeachingApi#createClass` | `hasAuthority('class:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/update` | `TeachingApi#updateClass` | `hasAuthority('class:list') or hasRole('admin')` | — |
| GET | `${api.prefix}/teaching/classes/my-resources` | `TeachingApi#myClassResources` | `hasAuthority('course:resource:read') or hasAuthority('class:list') or hasRole('admin')` | — |
| GET | `${api.prefix}/teaching/classes/resources` | `TeachingApi#classResources` | `hasAuthority('class:list') or hasAuthority('file:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/resources/link` | `TeachingApi#classShareLink` | `hasAuthority('class:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/resources/assign` | `TeachingApi#assignClassResource` | `hasAuthority('class:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/resources/update` | `TeachingApi#updateClassResource` | `hasAuthority('class:list') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/resources/delete` | `TeachingApi#deleteClassResource` | `hasAuthority('class:list') or hasRole('admin')` | — |
| GET | `${api.prefix}/teaching/classes/members` | `TeachingApi#classMembers` | `hasAuthority('class:detail') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/status` | `TeachingApi#updateClassStatus` | `hasAuthority('class:member:update') or hasRole('admin')` | — |
| GET | `${api.prefix}/teaching/classes/pending-students` | `TeachingApi#pendingStudents` | `hasAuthority('class:detail') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/pending-students/approve` | `TeachingApi#approvePendingStudent` | `hasAuthority('class:member:approve') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/pending-students/reject` | `TeachingApi#rejectPendingStudent` | `hasAuthority('class:member:approve') or hasRole('admin')` | — |
| GET | `${api.prefix}/teaching/classes/member/candidates` | `TeachingApi#memberCandidates` | `hasAuthority('class:member:assign') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/member/add-existing` | `TeachingApi#addExistingStudents` | `hasAuthority('class:member:assign') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/member/assign` | `TeachingApi#assignStudentClasses` | `hasAuthority('class:member:assign') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/member/remove-extra` | `TeachingApi#removeExtraClassMember` | `hasAuthority('class:member:assign') or hasRole('admin')` | — |
| GET | `${api.prefix}/teaching/classes/teachers` | `TeachingApi#classTeachers` | `hasAuthority('class:grant') or hasRole('admin')` | — |
| GET | `${api.prefix}/teaching/classes/teacher-options` | `TeachingApi#classTeacherOptions` | `hasAuthority('class:grant') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/partner/create` | `TeachingApi#addClassPartners` | `hasAuthority('class:grant') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/partner/update` | `TeachingApi#updateClassPartner` | `hasAuthority('class:grant') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/partner/delete` | `TeachingApi#deleteClassPartner` | `hasAuthority('class:grant') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/member/create` | `TeachingApi#createClassMember` | `hasAuthority('class:member:create') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/member/update` | `TeachingApi#updateClassMember` | `hasAuthority('class:member:update') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching/classes/member/delete` | `TeachingApi#deleteClassMember` | `hasAuthority('class:member:delete') or hasRole('admin')` | — |
| POST | `${api.prefix}/teaching` | `TeachingApi#importClassMembers` | `hasAuthority('class:member:create') or hasRole('admin')` | — |
| GET | `${api.prefix}/teaching/classes/member/template` | `TeachingApi#classMemberTemplate` | `hasAuthority('class:member:create') or hasRole('admin')` | — |
| GET | `${api.prefix}/template/list` | `TemplateApi#listQuestionTemplate` | `hasAnyAuthority('template:list','repo:detail','repo:questions:read') or hasRole('admin')` | — |
| GET | `${api.prefix}/template/practiceList` | `TemplateApi#practiceList` | `hasAuthority('repo:practice') or hasRole('admin')` | — |
| GET | `${api.prefix}/template/get` | `TemplateApi#getTemplate` | `hasAuthority('template:list')` | — |
| POST | `${api.prefix}/template/batchGet` | `TemplateApi#batchGetTemplates` | `hasAuthority('template:list')` | — |
| POST | `${api.prefix}/template/create` | `TemplateApi#addTemplate` | `hasAuthority('template:create')` | — |
| POST | `${api.prefix}/template/update` | `TemplateApi#updateTemplate` | `hasAuthority('template:update')` | — |
| POST | `${api.prefix}/template/batchUpdate` | `TemplateApi#batchUpdateTemplate` | `hasAuthority('template:update')` | — |
| POST | `${api.prefix}/template/delete` | `TemplateApi#deleteTemplate` | `hasAuthority('template:delete')` | — |
| GET | `${api.prefix}/template/listCategory` | `TemplateApi#listTemplateCategories` | `hasAuthority('template:list')` | — |
| GET | `${api.prefix}/template/listTag` | `TemplateApi#getTags` | `hasAuthority('template:list')` | — |
| REQUEST | `${api.prefix}/system/user/list` | `UserAdminApi#listUsers` | `hasAuthority('system:user:list')` | — |
| GET | `${api.prefix}/system/user/options` | `UserAdminApi#userOptions` | `hasAnyAuthority('system:user:list','user:select') or hasRole('admin')` | — |
| POST | `${api.prefix}/system/user/create` | `UserAdminApi#createUser` | `hasAnyAuthority('system:user:create','system:user:create:student','system:user:create:teacher') or hasRole('admin')` | — |
| POST | `${api.prefix}/system/user/update` | `UserAdminApi#updateUser` | `hasAuthority('system:user:update')` | — |
| POST | `${api.prefix}/system/user/updatePosition` | `UserAdminApi#updateUserPosition` | `hasRole('admin')` | — |
| POST | `${api.prefix}/system/user/delete` | `UserAdminApi#deleteUser` | `hasAuthority('system:user:delete')` | — |
| GET | `${api.prefix}/system/checkUsernameExist` | `UserAdminApi#checkUsernameExist` | `hasAuthority('system:user:list') or hasRole('admin')` | — |
| GET | `${api.prefix}/system/position/list` | `UserAdminApi#listPosition` | `hasRole('admin')` | — |
| POST | `${api.prefix}/system/position/create` | `UserAdminApi#addPosition` | `hasRole('admin')` | — |
| POST | `${api.prefix}/system/position/update` | `UserAdminApi#updatePosition` | `hasRole('admin')` | — |
| POST | `${api.prefix}/system/position/delete` | `UserAdminApi#deletePosition` | `hasRole('admin')` | — |
| POST | `${api.prefix}/public/login` | `UserApi#login` | — | — |
| POST | `${api.prefix}/public/logout` | `UserApi#logout` | — | — |
| POST | `${api.prefix}/public/register` | `UserApi#register` | — | — |
| GET | `${api.prefix}/public/registerClasses` | `UserApi#getRegisterClasses` | — | — |
| GET | `${api.prefix}/public/registerOptions` | `UserApi#getRegisterOptions` | — | — |
| GET | `${api.prefix}/currentUser` | `UserApi#currentUser` | `isAuthenticated()` | — |
| GET | `${api.prefix}/userOverview` | `UserApi#userOverview` | `isAuthenticated()` | — |
| POST | `${api.prefix}/user` | `UserApi#updateUser` | `hasAuthority('user:update')` | — |
| POST | `${api.prefix}/user/avatar` | `UserApi#uploadAvatar` | `isAuthenticated()` | — |
| GET | `${api.prefix}/public/listRegisterRole` | `UserApi#getRegisterRoles` | `isAuthenticated()` | — |
| POST | `${api.prefix}/importUser` | `UserApi#importUser` | `hasAnyAuthority('user:import','system:user:create','system:user:create:student','system:user:create:teacher') or hasRole('admin')` | — |
| POST | `${api.prefix}/user/ui-zoom` | `UserApi#updateUiZoom` | `isAuthenticated()` | — |
| POST | `${api.prefix}/user/ui-theme` | `UserApi#updateUiTheme` | `isAuthenticated()` | — |
| GET | `${api.prefix}/listUserTask` | `UserApi#myTask` | `isAuthenticated()` | — |
| GET | `${api.prefix}/listHistoryTask` | `UserApi#myHistoryTask` | `isAuthenticated()` | — |
