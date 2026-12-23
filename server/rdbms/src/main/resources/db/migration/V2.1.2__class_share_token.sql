-- 班级专属考试链接（2.1.2，幂等） t_class_resource.share_token：每个班级 × 考试分配一行； 公开链接 /s/{projectId}?classToken=... 由后端反查 class_id，把匿名答卷归到该班。
SET NAMES utf8mb4;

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

SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_class_resource' AND COLUMN_NAME = 'share_token'
);
SET @ddl := IF(@col_exists = 0,
  'ALTER TABLE t_class_resource ADD COLUMN share_token varchar(64) DEFAULT NULL COMMENT ''班级专属考试链接 token；空=未生成'' AFTER resource_id',
  'SELECT ''share_token already exists'' AS skipped_share_token');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @idx_exists := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_class_resource' AND INDEX_NAME = 'uk_class_resource_share'
);
SET @ddl := IF(@idx_exists = 0,
  'ALTER TABLE t_class_resource ADD UNIQUE KEY uk_class_resource_share (share_token)',
  'SELECT ''uk_class_resource_share already exists'' AS skipped_share_index');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
