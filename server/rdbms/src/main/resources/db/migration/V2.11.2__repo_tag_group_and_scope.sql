-- 题库标签字典支持二级分组（group_name）与题库/全局双层索引（幂等可重复执行）
SET NAMES utf8mb4;

SET @col_exists := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 't_repo_tag'
    AND COLUMN_NAME = 'group_name'
);
SET @sql := IF(
  @col_exists = 0,
  'ALTER TABLE t_repo_tag ADD COLUMN group_name VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT ''标签分组/大类'' AFTER normalized',
  'SELECT ''column group_name already exists'''
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @idx_exists := (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 't_repo_tag'
    AND INDEX_NAME = 'idx_repo_tag_group'
);
SET @sql := IF(
  @idx_exists = 0,
  'CREATE INDEX idx_repo_tag_group ON t_repo_tag (repo_id, group_name)',
  'SELECT ''index idx_repo_tag_group already exists'''
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
