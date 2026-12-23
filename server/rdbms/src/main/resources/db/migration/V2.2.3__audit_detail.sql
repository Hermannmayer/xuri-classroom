-- 审计细化（2.2.3，幂等） 目标：让「把 8 分改成 10 分」这类高危操作事后可追溯。

SET NAMES utf8mb4;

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

SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_audit_log' AND COLUMN_NAME = 'before_json'
);
SET @ddl := IF(@col_exists = 0,
  'ALTER TABLE t_audit_log ADD COLUMN before_json text NULL COMMENT ''操作前快照（仅高危动作）'' AFTER detail',
  'SELECT ''before_json already exists'' AS skipped_before_json');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_audit_log' AND COLUMN_NAME = 'after_json'
);
SET @ddl := IF(@col_exists = 0,
  'ALTER TABLE t_audit_log ADD COLUMN after_json text NULL COMMENT ''操作后快照（仅高危动作）'' AFTER before_json',
  'SELECT ''after_json already exists'' AS skipped_after_json');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_audit_log' AND COLUMN_NAME = 'source'
);
SET @ddl := IF(@col_exists = 0,
  'ALTER TABLE t_audit_log ADD COLUMN source varchar(16) DEFAULT ''web'' COMMENT ''来源：web / mcp / api'' AFTER after_json',
  'SELECT ''source already exists'' AS skipped_source');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_audit_log' AND COLUMN_NAME = 'request_id'
);
SET @ddl := IF(@col_exists = 0,
  'ALTER TABLE t_audit_log ADD COLUMN request_id varchar(64) DEFAULT NULL COMMENT ''同一次请求关联 id'' AFTER source',
  'SELECT ''request_id already exists'' AS skipped_request_id');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


SET @idx_exists := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_audit_log' AND INDEX_NAME = 'idx_audit_target'
);
SET @ddl := IF(@idx_exists = 0,
  'ALTER TABLE t_audit_log ADD KEY idx_audit_target (target_id, create_at)',
  'SELECT ''idx_audit_target already exists'' AS skipped_idx_audit_target');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
