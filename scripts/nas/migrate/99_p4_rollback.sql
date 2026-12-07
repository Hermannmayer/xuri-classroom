-- 文件柜 v3 存量搬迁：回滚。把 folder_id 还原成搬迁前记录的值。
SET NAMES utf8mb4;

UPDATE t_file f
JOIN _p4_backup b ON b.file_id = f.id
SET f.folder_id = b.old_folder_id
WHERE b.new_folder_id IS NOT NULL AND f.folder_id = b.new_folder_id;

SELECT '已回滚' AS step, COUNT(*) AS rows_count FROM _p4_backup WHERE old_folder_id <> new_folder_id;

-- 确认无误后可以删掉回滚表与搬迁期间新建的个人空间根目录
-- DROP TABLE IF EXISTS _p4_backup;
