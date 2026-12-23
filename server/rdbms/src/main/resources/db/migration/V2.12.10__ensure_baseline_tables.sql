-- 2.12.10 兜底确保仅存在于 init-mysql.sql 的核心业务表在所有老库升级路径下均已创建（完全幂等）
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `t_class_partner` (
  `id` varchar(64) NOT NULL COMMENT 'ID',
  `dept_id` varchar(64) NOT NULL COMMENT '班级（t_dept.id）',
  `user_id` varchar(64) NOT NULL COMMENT '被授权的老师（t_user.id）',
  `access_level` tinyint NOT NULL DEFAULT '1' COMMENT '1=只读 2=可管理',
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否删除',
  `create_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `create_by` varchar(256) DEFAULT NULL,
  `update_at` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `update_by` varchar(256) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_class_partner` (`dept_id`,`user_id`),
  KEY `idx_class_partner_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='班级授权给老师';

CREATE TABLE IF NOT EXISTS `t_dept_role` (
  `id` varchar(64) NOT NULL COMMENT 'ID',
  `dept_id` varchar(64) NOT NULL COMMENT '用户组ID',
  `role_id` varchar(64) NOT NULL COMMENT '角色ID',
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `create_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `create_by` varchar(256) DEFAULT NULL,
  `update_at` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `update_by` varchar(256) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_dept_role` (`dept_id`,`role_id`),
  KEY `idx_dept` (`dept_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户组-角色绑定';

CREATE TABLE IF NOT EXISTS `t_class_resource` (
  `id` varchar(64) NOT NULL COMMENT 'ID',
  `class_id` varchar(64) NOT NULL COMMENT '班级（t_dept.id，dept_type=class）',
  `resource_type` varchar(16) NOT NULL COMMENT 'project=考试/问卷；repo=题库(P2)；course=课程(预留)',
  `resource_id` varchar(64) NOT NULL COMMENT '资源 id（project: t_project.id）',
  `share_token` varchar(64) DEFAULT NULL COMMENT '班级专属考试链接 token；空=未生成',
  `status` tinyint NOT NULL DEFAULT '1' COMMENT '0=关闭 1=开放（班级级手动开关）',
  `start_at` datetime DEFAULT NULL COMMENT '本班开始时间；空=继承全局',
  `end_at` datetime DEFAULT NULL COMMENT '本班结束时间；空=继承全局',
  `assigned_by` varchar(64) DEFAULT NULL COMMENT '分配人',
  `settings` text COMMENT '预留',
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否删除',
  `create_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `create_by` varchar(256) DEFAULT NULL,
  `update_at` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `update_by` varchar(256) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_class_resource` (`class_id`,`resource_type`,`resource_id`),
  UNIQUE KEY `uk_class_resource_share` (`share_token`),
  KEY `idx_cr_resource` (`resource_type`,`resource_id`),
  KEY `idx_cr_class` (`class_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='班级资源分配（按班级的考试窗口）';

CREATE TABLE IF NOT EXISTS `t_audit_log` (
  `id` varchar(64) NOT NULL COMMENT 'ID',
  `action` varchar(64) NOT NULL COMMENT '动作：EXPORT_REPO/EXPORT_ANSWER/IMPORT_REPO',
  `target_id` varchar(64) DEFAULT NULL COMMENT '目标 id',
  `target_name` varchar(256) DEFAULT NULL COMMENT '目标名称',
  `detail` varchar(512) DEFAULT NULL COMMENT '附加说明',
  `status` tinyint NOT NULL DEFAULT '1' COMMENT '执行结果: 1=成功 0=失败',
  `before_json` text NULL COMMENT '操作前快照（仅高危动作）',
  `after_json` text NULL COMMENT '操作后快照（仅高危动作）',
  `source` varchar(16) DEFAULT 'web' COMMENT '来源：web / mcp / api',
  `request_id` varchar(64) DEFAULT NULL COMMENT '同一次请求关联 id',
  `ip` varchar(64) DEFAULT NULL COMMENT '操作人 IP',
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `create_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `create_by` varchar(256) DEFAULT NULL,
  `update_at` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `update_by` varchar(256) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_audit_action_time` (`action`, `create_at`),
  KEY `idx_audit_create_by` (`create_by`),
  KEY `idx_audit_target` (`target_id`, `create_at`),
  KEY `idx_audit_create_at` (`create_at`),
  KEY `idx_audit_time_action_status` (`create_at`, `action`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='操作审计日志';

CREATE TABLE IF NOT EXISTS `t_user_book` (
  `id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `name` varchar(2048) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT '问题名称',
  `template_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT '模板ID',
  `wrong_times` int DEFAULT NULL COMMENT '错误次数',
  `correct_times` int DEFAULT NULL COMMENT '正确次数',
  `note` text CHARACTER SET utf8mb4 COLLATE utf8mb4_bin COMMENT '笔记',
  `status` int DEFAULT NULL COMMENT '1标记为简单',
  `type` int DEFAULT NULL COMMENT '1错题 2收藏',
  `create_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `create_by` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `update_at` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `update_by` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `repo_id` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `project_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT '来源考试ID（错题本按考试分开记）',
  `is_marked` tinyint DEFAULT NULL,
  `question_snapshot` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin COMMENT '单题 SurveySchema JSON 快照',
  PRIMARY KEY (`id`) USING BTREE,
  KEY `idx_user_book_project` (`create_by`,`project_id`),
  KEY `idx_user_book_user_type_tpl` (`create_by`,`type`,`template_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin ROW_FORMAT=DYNAMIC COMMENT='错题本';
