-- 2.5.3 场次默认唯一（幂等）：is_default 改成可空，只有默认场次写 1，普通场次写 NULL，
-- 这样 (project_id, is_default) 唯一键既能保证「一个试卷只有一个默认场次」，又不限制普通场次数量。
-- 只做可空放宽、数据归一与加索引，不删任何数据：回滚程序版本时旧代码仍可运行。
SET NAMES utf8mb4;

ALTER TABLE `t_project_session`
  MODIFY COLUMN `is_default` tinyint(1) DEFAULT NULL COMMENT '1=默认场次；NULL=普通场次';

UPDATE `t_project_session` SET `is_default` = NULL WHERE `is_default` = 0;

UPDATE `t_project_session` s
JOIN (
  SELECT project_id, MIN(create_at) AS keep_at
  FROM `t_project_session`
  WHERE is_default = 1 AND is_deleted = 0
  GROUP BY project_id HAVING COUNT(*) > 1
) d ON d.project_id = s.project_id
SET s.is_default = NULL
WHERE s.is_default = 1 AND s.is_deleted = 0 AND s.create_at > d.keep_at;

SET @has := (SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_project_session' AND INDEX_NAME = 'uk_session_default');
SET @ddl := IF(@has = 0,
  'ALTER TABLE t_project_session ADD UNIQUE KEY uk_session_default (project_id, is_default)',
  'SELECT ''uk_session_default already exists'' AS skipped');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
