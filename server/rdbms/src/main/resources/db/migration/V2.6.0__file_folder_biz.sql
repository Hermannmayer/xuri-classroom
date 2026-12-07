-- 2.6.0 文件柜 v3 地基（幂等）：t_file_folder 增业务归属三列与索引。
-- 只加列/加索引，不删不改既有数据；owner_type 新增 biz 取值，老行仍是 user/dept/system，旧代码可继续运行。
SET NAMES utf8mb4;

-- ---------- 1. 三列：缺哪列补哪列 ----------
SET @add_cols := '';
SET @add_cols := CONCAT(@add_cols, IF((SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file_folder' AND COLUMN_NAME = 'biz_type') = 0,
  ' ADD COLUMN biz_type varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT ''业务类型：repo/project/answer/class/course'',', ''));
SET @add_cols := CONCAT(@add_cols, IF((SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file_folder' AND COLUMN_NAME = 'biz_id') = 0,
  ' ADD COLUMN biz_id varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT ''业务对象 id'',', ''));
SET @add_cols := CONCAT(@add_cols, IF((SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file_folder' AND COLUMN_NAME = 'archived_at') = 0,
  ' ADD COLUMN archived_at datetime DEFAULT NULL COMMENT ''业务对象归档时间；非空表示目录只读'',', ''));

SET @ddl := IF(@add_cols <> '',
  CONCAT('ALTER TABLE t_file_folder', TRIM(TRAILING ',' FROM @add_cols)),
  'SELECT ''t_file_folder biz columns already exist'' AS skipped_columns');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ---------- 2. 业务维度索引 ----------
SET @add_idx := '';
SET @add_idx := CONCAT(@add_idx, IF((SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file_folder' AND INDEX_NAME = 'idx_folder_biz') = 0,
  ' ADD KEY idx_folder_biz (biz_type, biz_id),', ''));

SET @ddl := IF(@add_idx <> '',
  CONCAT('ALTER TABLE t_file_folder', TRIM(TRAILING ',' FROM @add_idx)),
  'SELECT ''t_file_folder biz index already exists'' AS skipped_indexes');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ---------- 3. 存量考试目录回填业务归属：按名字末尾「（短码）」匹配项目/题库 ----------
-- 只处理 owner_type=system 且 biz_id 为空、名字带短码的目录；认不出来的一律不动。
-- 注意：owner_type 必须一起改成 biz，否则目录仍走系统抽屉分支（前端不给操作、清理任务也可能误判）。
UPDATE t_file_folder f
JOIN t_project p ON p.id = SUBSTRING_INDEX(SUBSTRING_INDEX(f.name, '（', -1), '）', 1)
SET f.biz_type = IF(f.name LIKE '考试附件%', 'answer', 'project'),
    f.biz_id = p.id,
    f.owner_type = 'biz'
WHERE f.owner_type = 'system'
  AND f.biz_id IS NULL
  AND f.is_deleted = 0
  AND f.depth >= 2
  AND f.name LIKE '%（%'
  AND f.name LIKE '%）';

UPDATE t_file_folder f
JOIN t_repo r ON r.id = SUBSTRING_INDEX(SUBSTRING_INDEX(f.name, '（', -1), '）', 1)
SET f.biz_type = 'repo',
    f.biz_id = r.id,
    f.owner_type = 'biz'
WHERE f.owner_type = 'system'
  AND f.biz_id IS NULL
  AND f.is_deleted = 0
  AND f.depth >= 2
  AND f.name LIKE '%（%'
  AND f.name LIKE '%）';

-- 已经回填过 biz_id 但仍停在 system 的目录（首次迁移的旧版本留下的），只补类型
UPDATE t_file_folder
SET owner_type = 'biz'
WHERE owner_type = 'system' AND biz_id IS NOT NULL AND biz_id <> '' AND is_deleted = 0 AND depth >= 2;
