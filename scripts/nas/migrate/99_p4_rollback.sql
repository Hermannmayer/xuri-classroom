-- 文件柜 v3 存量搬迁：回滚（幂等）
-- 把 folder_id 还原成 _p4_backup 记录的旧值。
-- 安全边界：只还原 new_folder_id 有记录（即搬迁确实动过）的文件；
--           搬迁后用户自己又移动过的文件（当前 folder_id != new_folder_id）**不覆盖**，避免冲掉后续操作。
SET NAMES utf8mb4;

SELECT '=== 回滚前 ===' AS step;
SELECT concat('回滚表记录=', count(*)) AS x FROM _p4_backup;
SELECT concat('搬迁确实改动过的文件=', count(*)) AS x
FROM _p4_backup WHERE new_folder_id IS NOT NULL AND NOT (old_folder_id <=> new_folder_id);

-- 1) 文件目录还原
UPDATE t_file f
JOIN _p4_backup b ON b.file_id = f.id
SET f.folder_id = b.old_folder_id
WHERE b.new_folder_id IS NOT NULL
  AND NOT (b.old_folder_id <=> b.new_folder_id)   -- 搬迁确实改过
  AND (f.folder_id <=> b.new_folder_id);          -- 当前仍在搬迁后的位置
SELECT concat('已还原文件=', ROW_COUNT()) AS x;

-- 2) 目录归属还原：只处理业务对象已不存在的孤儿 biz 目录
UPDATE t_file_folder f
SET f.owner_type = 'system', f.biz_type = NULL, f.biz_id = NULL
WHERE f.is_deleted = 0 AND f.owner_type = 'biz' AND f.biz_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM t_project p WHERE p.id = f.biz_id)
  AND NOT EXISTS (SELECT 1 FROM t_repo r WHERE r.id = f.biz_id);
SELECT concat('孤儿目录还原为 system=', ROW_COUNT()) AS x;

SELECT '=== 回滚后 ===' AS step;
SELECT concat('biz 目录数=', count(*)) AS x FROM t_file_folder WHERE is_deleted = 0 AND owner_type = 'biz';
SELECT concat('folder_id 为空=', count(*)) AS x FROM t_file WHERE is_deleted = 0 AND (folder_id IS NULL OR folder_id = '');
