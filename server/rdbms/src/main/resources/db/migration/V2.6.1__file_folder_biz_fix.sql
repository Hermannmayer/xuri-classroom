-- 2.6.1 修正：上一版只回填了 biz_id 没改 owner_type，目录仍被当成系统抽屉。
-- 幂等：只处理「owner_type=system 且有 biz_id」的行，重复执行无副作用。
SET NAMES utf8mb4;

UPDATE t_file_folder
SET owner_type = 'biz'
WHERE owner_type = 'system'
  AND biz_id IS NOT NULL AND biz_id <> ''
  AND is_deleted = 0
  AND depth >= 2;
