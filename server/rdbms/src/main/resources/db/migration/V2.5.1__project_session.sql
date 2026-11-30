-- 2.6.0 考试场次（幂等）：新建 t_project_session，t_answer 增 session_id 与索引。
-- 只做建表/加列/加索引，不删不改既有数据：回滚程序版本时旧代码仍可运行。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `t_project_session` (
  `id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `project_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT '所属考试/问卷',
  `name` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT '场次名',
  `token` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT '分发链接 token',
  `start_at` datetime DEFAULT NULL COMMENT '开始时间，空表示不限',
  `end_at` datetime DEFAULT NULL COMMENT '结束时间，空表示不限',
  `status` tinyint NOT NULL DEFAULT '1' COMMENT '1 开放 0 关闭',
  `class_ids` varchar(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT '关联班级 id，逗号分隔',
  `is_default` tinyint(1) NOT NULL DEFAULT '0' COMMENT '未显式建场次时的兜底场次',
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否删除',
  `create_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `create_by` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `update_at` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `update_by` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE KEY `uk_session_token` (`token`) USING BTREE,
  KEY `idx_session_project` (`project_id`,`create_at`) USING BTREE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin COMMENT='考试场次：一次实际发放，答卷归属到它';

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_answer' AND COLUMN_NAME = 'session_id');
SET @ddl := IF(@has_col = 0,
  'ALTER TABLE t_answer ADD COLUMN session_id varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT ''所属场次''',
  'SELECT ''t_answer.session_id already exists'' AS skipped_column');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_answer' AND INDEX_NAME = 'idx_answer_session');
SET @ddl2 := IF(@has_idx = 0,
  'ALTER TABLE t_answer ADD INDEX idx_answer_session (session_id)',
  'SELECT ''idx_answer_session already exists'' AS skipped_index');
PREPARE stmt2 FROM @ddl2;
EXECUTE stmt2;
DEALLOCATE PREPARE stmt2;
