-- 2.8.1 匿名未绑定附件归属主体（幂等）：t_file 增加 anonymous_subject_id 列与索引。
SET NAMES utf8mb4;

SET @add_col := IF((SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND COLUMN_NAME = 'anonymous_subject_id') = 0,
  'ALTER TABLE t_file ADD COLUMN anonymous_subject_id VARCHAR(64) NULL COMMENT ''匿名上传主体ID（t_anonymous_subject.id）''',
  'SELECT ''t_file.anonymous_subject_id already exists'' AS skipped_column');
PREPARE stmt FROM @add_col;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_idx := IF((SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND INDEX_NAME = 'idx_t_file_anon_subject') = 0,
  'CREATE INDEX idx_t_file_anon_subject ON t_file (anonymous_subject_id)',
  'SELECT ''idx_t_file_anon_subject already exists'' AS skipped_index');
PREPARE stmt FROM @add_idx;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
