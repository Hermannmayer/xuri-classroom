-- 审计日志状态列与联合索引优化（幂等可重复执行）
SET NAMES utf8mb4;

SET @col_exists := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 't_audit_log'
    AND COLUMN_NAME = 'status'
);
SET @sql := IF(
  @col_exists = 0,
  'ALTER TABLE t_audit_log ADD COLUMN status TINYINT NOT NULL DEFAULT 1 COMMENT ''执行结果: 1=成功 0=失败'' AFTER detail',
  'SELECT ''column status already exists'''
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

UPDATE t_audit_log
SET status = 0
WHERE status = 1
  AND detail LIKE '%失败%';

SET @idx_exists := (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 't_audit_log'
    AND INDEX_NAME = 'idx_audit_time_action_status'
);
SET @sql := IF(
  @idx_exists = 0,
  'CREATE INDEX idx_audit_time_action_status ON t_audit_log (create_at, action, status)',
  'SELECT ''index idx_audit_time_action_status already exists'''
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
