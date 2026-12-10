---
id: module-schedule
title: 课程与课表
status: current
keywords:
  - 课程
  - 课程目录
  - 作息节次
  - 班级课表
  - 排课
  - 定时发卷
  - t_course
  - t_schedule_period
  - t_class_schedule
  - t_schedule_item
  - t_schedule_exam_binding
source_globs:
  - client/src/api/schedule.ts
  - client/src/pages/teaching/schedule/**
  - client/src/pages/tasks/StudentSchedule.tsx
  - client/src/pages/tasks/StudentLessonDrawer.tsx
  - server/api/src/main/java/cn/surveyking/server/api/CourseApi.java
  - server/api/src/main/java/cn/surveyking/server/api/ScheduleApi.java
  - server/api/src/main/java/cn/surveyking/server/api/ScheduleExamApi.java
  - server/api/src/main/java/cn/surveyking/server/api/ScheduleStudentApi.java
  - server/shared/src/main/java/cn/surveyking/server/service/CourseService.java
  - server/shared/src/main/java/cn/surveyking/server/service/CourseFileService.java
  - server/shared/src/main/java/cn/surveyking/server/service/ScheduleService.java
  - server/shared/src/main/java/cn/surveyking/server/service/ScheduleExamService.java
  - server/shared/src/main/java/cn/surveyking/server/service/ScheduleStudentService.java
  - server/rdbms/src/main/java/cn/surveyking/server/service/ScheduleExamGateway.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/CourseServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/CourseFileServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/ScheduleServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/SchedulePermissionEvaluator.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/ProjectScheduleExamGatewayImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/ScheduleExamServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/ScheduleExamDispatchJob.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/ScheduleStudentServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/domain/model/Course.java
  - server/rdbms/src/main/java/cn/surveyking/server/domain/model/SchedulePeriod.java
  - server/rdbms/src/main/java/cn/surveyking/server/domain/model/ClassSchedule.java
  - server/rdbms/src/main/java/cn/surveyking/server/domain/model/ScheduleItem.java
  - server/rdbms/src/main/java/cn/surveyking/server/domain/model/ScheduleExamBinding.java
  - server/rdbms/src/main/java/cn/surveyking/server/mapper/CourseMapper.java
  - server/rdbms/src/main/java/cn/surveyking/server/mapper/SchedulePeriodMapper.java
  - server/rdbms/src/main/java/cn/surveyking/server/mapper/ClassScheduleMapper.java
  - server/rdbms/src/main/java/cn/surveyking/server/mapper/ScheduleItemMapper.java
  - server/rdbms/src/main/java/cn/surveyking/server/mapper/ScheduleExamBindingMapper.java
  - server/shared/src/main/java/cn/surveyking/server/domain/dto/Course*.java
  - server/shared/src/main/java/cn/surveyking/server/domain/dto/Schedule*.java
entrypoints:
  - client/src/pages/teaching/schedule/ScheduleWorkspace.tsx
  - client/src/pages/tasks/StudentSchedule.tsx
  - server/api/src/main/java/cn/surveyking/server/api/CourseApi.java
  - server/api/src/main/java/cn/surveyking/server/api/ScheduleApi.java
  - server/api/src/main/java/cn/surveyking/server/api/ScheduleExamApi.java
  - server/api/src/main/java/cn/surveyking/server/api/ScheduleStudentApi.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/CourseServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/CourseFileServiceImpl.java
  - server/rdbms/src/main/java/cn/surveyking/server/impl/ScheduleServiceImpl.java
apis:
  - GET /api/course/list
  - GET /api/course/{id}
  - POST /api/course/create
  - POST /api/course/update
  - POST /api/course/delete
  - GET /api/course/periods
  - POST /api/course/periods/save
  - GET /api/schedule/class-schedules
  - POST /api/schedule/class-schedule/save
  - POST /api/schedule/class-schedule/publish
  - GET /api/schedule/items
  - POST /api/schedule/item/save
  - POST /api/schedule/item/batch
  - POST /api/schedule/item/status
  - POST /api/schedule/item/delete
  - POST /api/schedule/item/check-conflict
  - GET /api/schedule/item/template
  - POST /api/schedule/item/import
  - GET /api/schedule/exam/selectable
  - GET /api/schedule/exam/list
  - POST /api/schedule/exam/dispatch
  - POST /api/schedule/exam/cancel
  - POST /api/schedule/exam/retry
  - GET /api/schedule/student/week
  - GET /api/schedule/student/item/{id}
tables:
  - t_course
  - t_schedule_period
  - t_class_schedule
  - t_schedule_item
  - t_schedule_exam_binding
permissions:
  - course:list
  - course:manage
  - schedule:list
  - schedule:manage
  - schedule:assignTeacher
  - schedule:exam:dispatch
  - schedule:student:view
depends_on:
  - module-teaching
  - module-files
  - module-permissions
tests:
  - server/shared/src/test/java/cn/surveyking/server/core/constant/PermissionEnumTest.java
last_verified: 2026-12-11
verified_against: b88498f6ea257b97f9e384be4b3e160dd3d02437
---

# 课程与课表

## 30 秒摘要

提供课程目录（`t_course`）、作息节次模板（`t_schedule_period`）、班级课表（`t_class_schedule`）、课次明细（`t_schedule_item`）与定时发卷绑定（`t_schedule_exam_binding`）的数据底座，以及课程目录 CRUD、作息节次配置和课表学习资料读取能力。

## 什么时候看这篇

- 新增或调整课程目录字段、作息节次校验逻辑时。
- 调整课表相关权限点或课程资料文件预览放行策略时。
- 后续扩展排课引擎、定时发卷与学员课表工作台时。

## 代码地图

- 控制器：`server/api/src/main/java/cn/surveyking/server/api/CourseApi.java`、`ScheduleApi.java`、`ScheduleExamApi.java`、`ScheduleStudentApi.java`
- 服务实现：`server/rdbms/src/main/java/cn/surveyking/server/impl/CourseServiceImpl.java`、`CourseFileServiceImpl.java`、`ScheduleServiceImpl.java`、`ScheduleImportService.java`
- 前端工作台：`ScheduleWorkspace.tsx`（二维周日历 `ScheduleWeekGrid`、月日历 `ScheduleMonthGrid`、卡片 `ScheduleCardList`、Excel 导入 `ScheduleImportModal`）及学员端 `StudentSchedule.tsx`
- 文件权限：`server/rdbms/src/main/java/cn/surveyking/server/impl/FilePermissionEvaluator.java`
- 实体与 Mapper：`Course` / `SchedulePeriod` / `ClassSchedule` / `ScheduleItem` / `ScheduleExamBinding`
- 迁移脚本：`V2.9.0__course_schedule.sql`

## 关键流程

1. 课程目录查询：`/api/course/list` 支持关键词、分类、状态过滤；当 `selectableOnly=true` 时仅返回启用课程，非管理员按「全校共享 OR 本人创建 OR 本人教研组可见范围」过滤。
2. 课程删除保护：删除课程前检查 `t_schedule_item` 引用数，若已排课则拒绝删除并提示改为归档停用。
3. 课表学习资料读取：`CourseFileServiceImpl` 结合 `courseId`（`t_course.folder_id`）与 `scheduleItemId`（`t_schedule_item.config_json.fileIds`）查询未删除文件，并由 `FilePermissionEvaluator` 对授课老师与在册班级学员放行预览。

## 修改指南

- 调整权限枚举后需运行 `npm run docs:gen` 同步 `client/src/auth/permission-codes.ts`，并同步 `init-mysql.sql` 与迁移脚本。
- 新增表或索引时需同步 `init-mysql.sql`、`db/migration/V*.sql` 与 `db/schema.json`。

## 权限与数据范围

- `course:list` / `course:manage`：控制课程目录查看与维护（非管理员仅可修改本人创建或本教研组课程）。
- `schedule:list` / `schedule:manage` / `schedule:assignTeacher` / `schedule:exam:dispatch`：控制课表、指派老师与定时发卷。
- `schedule:student:view`：学员专属权限，不注入管理员角色。

## 坑与已知限制

- `t_schedule_item.config_json` 存储扩展 JSON（`fileIds` / `repoIds` / `summary` / `allowTeacherOverlap`），使用 Jackson 3（`tools.jackson.databind.ObjectMapper`）解析。

## 验证

- `python scripts/release/check_schema.py`
- `cd server && .\gradlew.bat :shared:test :rdbms:test :api:test :api:compileJava`
- `cd client && npm run check && npm run build`
- `npm run docs:check`

## 相关文档

- [权限体系](./permissions.md)
- [文件管理](./files.md)
- [班级与教学工作台](./teaching.md)
