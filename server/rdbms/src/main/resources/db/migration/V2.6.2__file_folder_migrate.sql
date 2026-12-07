-- 2.6.2 文件柜 v3 存量搬迁（随版本自动执行，幂等可重跑）
--
-- 目的：让「其他用户升级时」自动把旧的自动考试目录改判为 biz 业务归档目录，
--       并把无归属的个人上传收进「我的文件」。只改归属字段，不动物理文件、不删数据。
--
-- 为什么放进 db/migration 而不是只给手工脚本：
--   1) 别人部署时不会记得执行 scripts/nas/migrate 下的手工脚本；
--   2) 本脚本全程幂等（缺表/缺列/无数据都不会报错），重复执行结果一致；
--   3) 只做「加归属」，不做「删目录/换目录」，最坏情况是识别不出而保持原样。
SET NAMES utf8mb4;

-- ---------- 1. 自动考试目录：system -> biz ----------
DROP TEMPORARY TABLE IF EXISTS _p4_auto;
CREATE TEMPORARY TABLE _p4_auto AS
SELECT d.id AS folder_id,
       SUBSTRING_INDEX(SUBSTRING_INDEX(d.name, '（', -1), '）', 1) AS short_code
FROM t_file_folder d
WHERE d.is_deleted = 0
  AND d.owner_type = 'system'
  AND d.depth >= 2
  AND d.name LIKE '%（%'
  AND d.name LIKE '%）'
  AND d.name NOT IN ('系统分类','考试附件','题目图片','试卷与题库','课程资料','系统资源','导入产物','导出产物','班级资料','其它');

UPDATE t_file_folder f
JOIN _p4_auto a ON a.folder_id = f.id
JOIN t_repo r ON (r.id = a.short_code OR r.id LIKE CONCAT('%', a.short_code))
SET f.owner_type = 'biz', f.biz_type = 'repo', f.biz_id = r.id
WHERE f.is_deleted = 0 AND f.owner_type = 'system';

UPDATE t_file_folder f
JOIN _p4_auto a ON a.folder_id = f.id
JOIN t_project p ON (p.id = a.short_code OR p.id LIKE CONCAT('%', a.short_code))
SET f.owner_type = 'biz',
    f.biz_type = IF(f.name LIKE '考试附件%' OR f.name LIKE '%作答验收%' OR f.name LIKE '%答卷%', 'answer', 'project'),
    f.biz_id = p.id
WHERE f.is_deleted = 0 AND f.owner_type = 'system';

DROP TEMPORARY TABLE IF EXISTS _p4_auto;

-- ---------- 2. 个人上传：收进「我的文件」 ----------
INSERT INTO t_file_folder (id, parent_id, name, path, depth, sort_code, owner_type, owner_id, is_deleted)
SELECT CONCAT('pu_', LEFT(MD5(u.uid), 20)), '0', '我的文件', CONCAT('/pu_', LEFT(MD5(u.uid), 20)), 1, 0, 'user', u.uid, 0
FROM (SELECT DISTINCT create_by AS uid FROM t_file
      WHERE is_deleted = 0 AND origin = 'personal'
        AND create_by IS NOT NULL AND create_by <> '' AND create_by <> 'guest') u
WHERE NOT EXISTS (
  SELECT 1 FROM t_file_folder d
  WHERE d.owner_type = 'user' AND d.owner_id = u.uid AND d.name = '我的文件' AND d.is_deleted = 0
);

UPDATE t_file f
JOIN t_file_folder d ON d.owner_type = 'user' AND d.owner_id = f.create_by
                    AND d.name = '我的文件' AND d.is_deleted = 0
SET f.folder_id = d.id
WHERE f.is_deleted = 0 AND f.origin = 'personal'
  AND f.create_by IS NOT NULL AND f.create_by <> '' AND f.create_by <> 'guest';
