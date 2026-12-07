<!-- 由 npm run docs:gen 生成；不要手改。来源：client/src/router.tsx -->

# 路由表（生成）

> 由 `client/src/router.tsx` 解析；守卫列写的是前端 `guard(...)` 的权限码。后端还会做 `@PreAuthorize` 二次校验。

| 路径 | 组件 | 前端守卫 |
|---|---|---|
| `/user/login` | `Login` | 公开/仅登录 |
| `/user/register` | `Register` | 公开/仅登录 |
| `/` | `BasicLayout` | 公开/仅登录 |
| `/home` | `Home` | 公开/仅登录 |
| `/ai` | `Navigate` | 公开/仅登录 |
| `/notice` | `NoticeCenter` | `notice:list` |
| `/teaching` | `TeachingHome` | `project:list`<br>`class:list` |
| `/survey/list` | `SurveyList` | `project:list` |
| `/teaching/:tab` | `TeachingHome` | `project:list`<br>`class:list` |
| `/teaching/:tab/:classId` | `TeachingHome` | `project:list`<br>`class:list` |
| `/tasks` | `TaskCenter` | `project:answer` |
| `/project` | `ProjectEntry` | `project:list` |
| `/project/trash` | `ProjectTrash` | `project:list` |
| `/file` | `FileManager` | `file:list` |
| `/my/resources` | `MyResources` | `course:resource:read` |
| `/project/:id` | `Placeholder` | 公开/仅登录 |
| `/exercise` | `ExerciseList` | `exercise:list` |
| `/exercise/practice/:repoId` | `Practice` | `exercise:list` |
| `/exercise/:repoId` | `Placeholder` | 公开/仅登录 |
| `/repo/index` | `RepoList` | `repo:list` |
| `/repo/:repoId/report` | `RepoReport` | `repo:report` |
| `/repo/book` | `RepoBook` | `repo:book` |
| `/repo/:repoId/practice` | `RepoPracticeHome` | `repo:practice` |
| `/repo/book/practice` | `BookPractice` | `repo:book` |
| `/repo/:repoId/questions/:mode` | `RepoQuestions` | `repo:detail`<br>`repo:questions:read`<br>`template:list` |
| `/account/settings` | `AccountSettings` | 公开/仅登录 |
| `/survey/:id` | `SurveyOverview` | `project:detail` |
| `/survey/:id/edit` | `SurveyEditor` | `project:update` |
| `/survey/:id/print` | `SurveyPrint` | `project:detail` |
| `/survey/:id/setting` | `SurveySetting` | `project:update` |
| `/survey/:id/data` | `SurveyData` | `answer:list` |
| `/survey/:id/report` | `SurveyReport` | `project:report` |
| `/survey/:id/poster` | `Placeholder` | 公开/仅登录 |
| `/system` | `SystemHome` | `system:user:list`<br>`system:role:list`<br>`system:dept:list`<br>`notice:manage:system`<br>`notice:manage:class`<br>`system:log:list` |
| `/system/access` | `SystemAccess` | `system:user:list`<br>`system:role:list`<br>`system:dept:list` |
| `/system/user` | `Navigate` | 公开/仅登录 |
| `/system/group` | `Navigate` | 公开/仅登录 |
| `/system/permissions` | `Navigate` | 公开/仅登录 |
| `/system/setting` | `SystemSetting` | `system:role:list` |
| `/system/notice` | `NoticeAdmin` | `notice:manage:system`<br>`notice:manage:class` |
| `/system/audit` | `SystemAudit` | `system:log:list` |
| `/system/storage` | `StorageStatPage` | `file:manage` |
| `/s/:id` | `PublicAnswer` | 公开/仅登录 |
| `/s/:id/:answerId` | `PublicAnswer` | 公开/仅登录 |
| `/s/:id/exam-result/:answerId` | `ExamResult` | 公开/仅登录 |
| `/s/:id/result/:resultId` | `PublicQuery` | 公开/仅登录 |
| `/setup` | `Placeholder` | 公开/仅登录 |
| `/*` | `Placeholder` | 公开/仅登录 |
