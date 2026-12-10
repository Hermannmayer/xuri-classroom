-- 2.9.0 课程表与课程目录底座（幂等）
SET NAMES utf8mb4;

-- 1. 课程目录与默认配置表
CREATE TABLE IF NOT EXISTS `t_course` (
  `id` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '主键ID',
  `name` varchar(128) COLLATE utf8mb4_bin NOT NULL COMMENT '课程名称',
  `code` varchar(64) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '课程编码',
  `category` varchar(64) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '课程分类（如：电工实操/理论基础）',
  `description` varchar(1024) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '课程简介',
  `total_hours` int DEFAULT NULL COMMENT '总学时',
  `org_dept_id` varchar(64) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '归属教研组/部门ID（t_dept.dept_type=org）',
  `shared` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否全校共享：1=共享 / 0=仅本组及创建人可用',
  `default_repo_id` varchar(64) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '默认关联题库ID（t_repo.id）',
  `folder_id` varchar(64) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '课程资料根目录ID（t_file_folder.id）',
  `status` tinyint NOT NULL DEFAULT '1' COMMENT '1=启用 / 0=归档停用',
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `create_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `create_by` varchar(256) COLLATE utf8mb4_bin DEFAULT NULL,
  `update_at` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `update_by` varchar(256) COLLATE utf8mb4_bin DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_course_org` (`org_dept_id`,`status`,`is_deleted`),
  KEY `idx_course_shared` (`shared`,`status`,`is_deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin COMMENT='课程目录';

-- 2. 作息节次模板表（可选辅助排课）
CREATE TABLE IF NOT EXISTS `t_schedule_period` (
  `id` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '主键ID',
  `period_no` int NOT NULL COMMENT '节次序号（1,2,3...）',
  `name` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '节次名称（如：第1节）',
  `start_time` varchar(8) COLLATE utf8mb4_bin NOT NULL COMMENT '开始时间 HH:mm（如 08:30）',
  `end_time` varchar(8) COLLATE utf8mb4_bin NOT NULL COMMENT '结束时间 HH:mm（如 09:15）',
  `sort_code` int NOT NULL DEFAULT '0',
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `create_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `create_by` varchar(256) COLLATE utf8mb4_bin DEFAULT NULL,
  `update_at` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `update_by` varchar(256) COLLATE utf8mb4_bin DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_period_sort` (`sort_code`,`period_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin COMMENT='作息节次模板';

-- 3. 班级课表主表
CREATE TABLE IF NOT EXISTS `t_class_schedule` (
  `id` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '主键ID',
  `class_id` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '班级ID（t_dept.id, dept_type=class）',
  `name` varchar(128) COLLATE utf8mb4_bin NOT NULL COMMENT '课表名称（如：2026秋·电工1班课表）',
  `term` varchar(64) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '学期/期次标识',
  `start_date` date NOT NULL COMMENT '课表生效开始日期',
  `end_date` date NOT NULL COMMENT '课表生效结束日期',
  `status` varchar(16) COLLATE utf8mb4_bin NOT NULL DEFAULT 'DRAFT' COMMENT 'DRAFT=草稿 / PUBLISHED=已发布 / ARCHIVED=已归档',
  `published_at` datetime DEFAULT NULL COMMENT '发布时间',
  `published_by` varchar(64) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '发布人',
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `create_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `create_by` varchar(256) COLLATE utf8mb4_bin DEFAULT NULL,
  `update_at` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `update_by` varchar(256) COLLATE utf8mb4_bin DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_class_schedule_cls` (`class_id`,`status`,`is_deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin COMMENT='班级课表';

-- 4. 课表课次明细表
CREATE TABLE IF NOT EXISTS `t_schedule_item` (
  `id` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '主键ID',
  `schedule_id` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '所属课表ID（t_class_schedule.id）',
  `class_id` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '冗余班级ID，加速按班/冲突查询',
  `course_id` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '课程ID（t_course.id）',
  `teacher_id` varchar(64) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '授课老师ID（t_user.id, user_type=staff）',
  `lesson_title` varchar(256) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '本节主题/章节名称',
  `lesson_date` date NOT NULL COMMENT '上课日期 YYYY-MM-DD',
  `day_of_week` tinyint NOT NULL COMMENT '星期几 1=周一..7=周日',
  `period_no` int DEFAULT NULL COMMENT '节次序号（可选）',
  `start_at` datetime NOT NULL COMMENT '上课开始时间',
  `end_at` datetime NOT NULL COMMENT '下课结束时间',
  `location` varchar(128) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '教室/实训室/线上会议链接',
  `status` varchar(16) COLLATE utf8mb4_bin NOT NULL DEFAULT 'NORMAL' COMMENT 'NORMAL=正常 / CANCELLED=停课 / RESCHEDULED=已调课',
  `config_json` text COLLATE utf8mb4_bin COMMENT 'JSON：{fileIds:[], repoIds:[], summary:"", allowTeacherOverlap:false}',
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `create_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `create_by` varchar(256) COLLATE utf8mb4_bin DEFAULT NULL,
  `update_at` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `update_by` varchar(256) COLLATE utf8mb4_bin DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_schedule_item_sched` (`schedule_id`,`lesson_date`),
  KEY `idx_schedule_item_class_time` (`class_id`,`start_at`,`end_at`),
  KEY `idx_schedule_item_teacher_time` (`teacher_id`,`start_at`,`end_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin COMMENT='课表课次明细';

-- 5. 课次 × 试卷 / 定时发卷桥接表
CREATE TABLE IF NOT EXISTS `t_schedule_exam_binding` (
  `id` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '主键ID',
  `schedule_item_id` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '课次ID（t_schedule_item.id）',
  `class_id` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '班级ID',
  `course_id` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '课程ID',
  `project_id` varchar(64) COLLATE utf8mb4_bin NOT NULL COMMENT '试卷/考试ID（当前为t_project.id，未来可对接新考试模块ID）',
  `session_name` varchar(128) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '发放场次名称',
  `session_id` varchar(64) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '派发后回填的 t_project_session.id',
  `class_resource_id` varchar(64) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '派发后回填的 t_class_resource.id',
  `dispatch_mode` varchar(24) COLLATE utf8mb4_bin NOT NULL COMMENT 'IMMEDIATE=立即 / FIXED_TIME=定时 / RELATIVE_TO_LESSON=相对本节课',
  `relative_anchor` varchar(24) COLLATE utf8mb4_bin DEFAULT NULL COMMENT 'BEFORE_START / BEFORE_END / AFTER_END',
  `offset_minutes` int DEFAULT '0' COMMENT '相对偏移分钟数（>=0）',
  `trigger_at` datetime NOT NULL COMMENT '调度器扫描触发时间',
  `exam_start_at` datetime DEFAULT NULL COMMENT '试卷开放开始时间（写入t_class_resource.start_at）',
  `exam_end_at` datetime DEFAULT NULL COMMENT '试卷截止时间（写入t_class_resource.end_at）',
  `dispatch_status` varchar(16) COLLATE utf8mb4_bin NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING / PROCESSING / DISPATCHED / CANCELLED / FAILED',
  `auto_notify` tinyint(1) NOT NULL DEFAULT '1' COMMENT '派发成功是否自动发班级公告',
  `error_msg` varchar(512) COLLATE utf8mb4_bin DEFAULT NULL COMMENT '失败原因',
  `dispatched_at` datetime DEFAULT NULL COMMENT '实际派发时间',
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `create_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `create_by` varchar(256) COLLATE utf8mb4_bin DEFAULT NULL,
  `update_at` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `update_by` varchar(256) COLLATE utf8mb4_bin DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_binding_item` (`schedule_item_id`,`is_deleted`),
  KEY `idx_binding_dispatch_scan` (`dispatch_status`,`trigger_at`,`is_deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin COMMENT='课表定时发卷绑定表';

UPDATE t_role
SET authority = CONCAT(authority, ',course:list')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%course:list%';

UPDATE t_role
SET authority = CONCAT(authority, ',course:manage')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%course:manage%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:list')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:list%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:manage')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:manage%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:assignTeacher')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:assignTeacher%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:exam:dispatch')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:exam:dispatch%';

UPDATE t_role
SET authority = CONCAT(authority, ',course:list')
WHERE code = 'teacher' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%course:list%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:list')
WHERE code = 'teacher' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:list%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:exam:dispatch')
WHERE code = 'teacher' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:exam:dispatch%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:student:view')
WHERE code = 'student' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:student:view%';

UPDATE t_role
SET authority = CONCAT(authority, ',course:resource:read')
WHERE code = 'student' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%course:resource:read%';
