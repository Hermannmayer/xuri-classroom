-- 文件柜 v3 存量搬迁（第 2 步，会改数据）：把文件按业务归属搬到新目录。
-- 前提：先跑 V2.6.0（加 biz 三列并回填考试目录），再跑 01_backup.sql 备份。
-- 回滚：99_p4_rollback.sql（依赖本脚本建的 _p4_backup 表）。
SET NAMES utf8mb4;

-- ---------- 0. 记录旧值，供回滚 ----------
CREATE TABLE IF NOT EXISTS _p4_backup (
  file_id varchar(64) NOT NULL,
  old_folder_id varchar(64) DEFAULT NULL,
  new_folder_id varchar(64) DEFAULT NULL,
  moved_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (file_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='文件柜 v3 搬迁回滚表';

INSERT IGNORE INTO _p4_backup (file_id, old_folder_id)
SELECT id, folder_id FROM t_file WHERE is_deleted = 0;

-- ---------- 1. 个人上传：搬进「我的文件」 ----------
-- 个人空间根目录：owner_type=user、名字固定「我的文件」，按 create_by 归属。
INSERT IGNORE INTO t_file_folder (id, parent_id, name, path, depth, sort_code, owner_type, owner_id, is_deleted)
SELECT CONCAT('pf_', MD5(s.uid)), '0', '我的文件', CONCAT('/pf_', MD5(s.uid)), 1, 0, 'user', s.uid, 0
FROM (SELECT DISTINCT create_by AS uid FROM t_file
      WHERE is_deleted = 0 AND origin = 'personal' AND create_by IS NOT NULL AND create_by <> '') s
WHERE NOT EXISTS (
  SELECT 1 FROM t_file_folder d
  WHERE d.owner_type = 'user' AND d.owner_id = s.uid AND d.name = '我的文件' AND d.is_deleted = 0
);

UPDATE t_file f
JOIN t_file_folder d ON d.owner_type = 'user' AND d.owner_id = f.create_by
                    AND d.name = '我的文件' AND d.is_deleted = 0
SET f.folder_id = d.id
WHERE f.is_deleted = 0 AND f.origin = 'personal';

-- ---------- 2. 站点素材 / 导入导出：进系统抽屉（已经在那的不动） ----------
UPDATE t_file f
JOIN t_file_folder d ON d.owner_type = 'system' AND d.name = '系统资源' AND d.is_deleted = 0
SET f.folder_id = d.id
WHERE f.is_deleted = 0 AND f.origin IN ('logo', 'theme')
  AND (f.folder_id IS NULL OR f.folder_id = '');

-- ---------- 3. 把改动写进回滚表 ----------
UPDATE _p4_backup b
JOIN t_file f ON f.id = b.file_id
SET b.new_folder_id = f.folder_id;

SELECT '已备份' AS step, COUNT(*) AS rows_count FROM _p4_backup
UNION ALL SELECT '目录已变更', COUNT(*) FROM _p4_backup WHERE old_folder_id <> new_folder_id
UNION ALL SELECT '仍无目录', COUNT(*) FROM t_file WHERE is_deleted = 0 AND (folder_id IS NULL OR folder_id = '');
