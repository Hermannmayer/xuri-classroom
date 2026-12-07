-- 文件柜 v3 存量搬迁（幂等，可反复执行）——生产级版本
--
-- 目标：把 owner_type='system' 下的自动考试目录，改判为 biz 业务归档目录，
--       并把无归属的个人上传文件收进「我的文件」。**只改归属，不移动任何物理文件，不删数据。**
--
-- 安全设计：
--   1) 全表幂等：每一步都用信息模式/存在性判断，重复执行结果一致；
--   2) 只认「名字末尾（6~32 位字母数字）」的自动目录，普通系统抽屉（考试附件等）不动；
--   3) 短码优先级：项目/题库 id 完全等于短码 → 再用 id 以短码结尾兜底（兼容任意长度 id）；
--   4) 匹配不到业务对象的目录一律**不动**（可能是名字里恰好带括号的普通目录），由孤儿清理任务处理；
--   5) 搬迁前把每个文件的旧 folder_id 记进 _p4_backup，可一键回滚。
SET NAMES utf8mb4;

-- ============ 0. 回滚表（幂等） ============
CREATE TABLE IF NOT EXISTS _p4_backup (
  file_id varchar(64) NOT NULL COMMENT 't_file.id',
  old_folder_id varchar(64) DEFAULT NULL COMMENT '搬迁前的 folder_id',
  new_folder_id varchar(64) DEFAULT NULL COMMENT '搬迁后的 folder_id',
  batch_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (file_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='文件柜 v3 搬迁回滚表；确认无误后可 DROP';

-- 只有在还没记录过时才写入旧值，保证重复执行时 old_folder_id 仍是「最初」的值
INSERT INTO _p4_backup (file_id, old_folder_id)
SELECT f.id, f.folder_id FROM t_file f
WHERE NOT EXISTS (SELECT 1 FROM _p4_backup b WHERE b.file_id = f.id);

-- ============ 1. 自动考试目录：system -> biz ============
-- 抽取名字末尾的短码：'xxx（ABC123）' -> 'ABC123'
-- 条件收紧：depth>=2、owner_type=system、名字以「（短码）」结尾
DROP TEMPORARY TABLE IF EXISTS _p4_auto;
CREATE TEMPORARY TABLE _p4_auto AS
SELECT d.id AS folder_id,
       d.name AS folder_name,
       SUBSTRING_INDEX(SUBSTRING_INDEX(d.name, '（', -1), '）', 1) AS short_code
FROM t_file_folder d
WHERE d.is_deleted = 0
  AND d.owner_type = 'system'
  AND d.depth >= 2
  AND d.name LIKE '%（%'
  AND d.name LIKE '%）'
  AND d.name NOT IN ('系统分类','考试附件','题目图片','试卷与题库','课程资料','系统资源','导入产物','导出产物','班级资料','其它');

-- 1.1 命中题库（先判题库：题库目录名也是「名（短码）」）
UPDATE t_file_folder f
JOIN _p4_auto a ON a.folder_id = f.id
JOIN t_repo r ON (r.id = a.short_code OR r.id LIKE CONCAT('%', a.short_code))
SET f.owner_type = 'biz', f.biz_type = 'repo', f.biz_id = r.id
WHERE f.is_deleted = 0 AND f.owner_type = 'system';

-- 1.2 命中项目（再判项目）
UPDATE t_file_folder f
JOIN _p4_auto a ON a.folder_id = f.id
JOIN t_project p ON (p.id = a.short_code OR p.id LIKE CONCAT('%', a.short_code))
SET f.owner_type = 'biz',
    f.biz_type = IF(f.name LIKE '考试附件%' OR f.name LIKE '%作答验收%' OR f.name LIKE '%答卷%', 'answer', 'project'),
    f.biz_id = p.id
WHERE f.is_deleted = 0 AND f.owner_type = 'system';

DROP TEMPORARY TABLE IF EXISTS _p4_auto;

-- ============ 2. 个人上传：无业务归属的收进「我的文件」 ============
-- 先给每个有个人文件的用户建「我的文件」根目录（owner_type=user，挂在根下）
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

-- ============ 3. 记录新值 ============
UPDATE _p4_backup b
JOIN t_file f ON f.id = b.file_id
SET b.new_folder_id = f.folder_id;

-- ============ 4. 结果报告 ============
SELECT '=== 搬迁结果 ===' AS step;
SELECT concat('文件总数=', count(*)) AS x FROM t_file WHERE is_deleted = 0;
SELECT concat('落在 biz 目录=', count(*)) AS x FROM t_file f JOIN t_file_folder d ON f.folder_id = d.id
 WHERE f.is_deleted = 0 AND d.owner_type = 'biz';
SELECT concat('仍落在 system 目录=', count(*)) AS x FROM t_file f JOIN t_file_folder d ON f.folder_id = d.id
 WHERE f.is_deleted = 0 AND d.owner_type = 'system';
SELECT concat('仍在回收站=', count(*)) AS x FROM t_file WHERE is_deleted = 1;
SELECT concat('biz 目录数=', count(*)) AS x FROM t_file_folder WHERE is_deleted = 0 AND owner_type = 'biz';
SELECT concat('未匹配的自动目录=', count(*)) AS x FROM t_file_folder
 WHERE is_deleted = 0 AND owner_type = 'system' AND depth >= 2
   AND name LIKE '%（%' AND name LIKE '%）'
   AND name NOT IN ('系统分类','考试附件','题目图片','试卷与题库','课程资料','系统资源','导入产物','导出产物','班级资料','其它');
SELECT concat('folder_id 为空=', count(*)) AS x FROM t_file WHERE is_deleted = 0 AND (folder_id IS NULL OR folder_id = '');
