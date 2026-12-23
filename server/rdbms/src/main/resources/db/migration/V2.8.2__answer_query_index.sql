-- 2.8.2 答卷班级与时间复合索引（幂等）：加速班级答卷列表与报表过滤。
SET NAMES utf8mb4;

SET @add_col := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_answer' AND COLUMN_NAME = 'class_id') = 0,
  'ALTER TABLE t_answer ADD COLUMN class_id varchar(64) DEFAULT NULL COMMENT ''答题时所在班级''',
  'SELECT ''t_answer.class_id already exists'' AS skipped_column');
PREPARE stmt FROM @add_col;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_idx := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_answer' AND INDEX_NAME = 'idx_t_answer_proj_class_time') = 0,
  'CREATE INDEX idx_t_answer_proj_class_time ON t_answer (project_id, class_id, create_at)',
  'SELECT ''idx_t_answer_proj_class_time skipped'' AS skipped_index');
PREPARE stmt FROM @add_idx;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
