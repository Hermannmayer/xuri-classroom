SET NAMES utf8mb4;

SET @add_col := IF(
    (SELECT COUNT(1) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_answer' AND COLUMN_NAME = 'attempt_no') = 0,
    'ALTER TABLE t_answer ADD COLUMN attempt_no int NOT NULL DEFAULT 0 COMMENT ''同项目同答题人的第几次作答（从 0 开始）''',
    'SELECT 1'
);
PREPARE stmt FROM @add_col;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_col := IF(
    (SELECT COUNT(1) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_answer' AND COLUMN_NAME = 'anonymous_subject_id') = 0,
    'ALTER TABLE t_answer ADD COLUMN anonymous_subject_id varchar(64) DEFAULT NULL COMMENT ''匿名答题主体（t_anonymous_subject.id）；登录用户为 NULL''',
    'SELECT 1'
);
PREPARE stmt FROM @add_col;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_col := IF(
    (SELECT COUNT(1) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_answer' AND COLUMN_NAME = 'is_anonymous') = 0,
    'ALTER TABLE t_answer ADD COLUMN is_anonymous tinyint(1) NOT NULL DEFAULT 0 COMMENT ''是否匿名答卷：1 是 0 否''',
    'SELECT 1'
);
PREPARE stmt FROM @add_col;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @idx_exists := (
    SELECT COUNT(1)
    FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND table_name = 't_answer'
      AND index_name = 'idx_answer_proj_anon_attempt'
);
SET @ddl := IF(
    @idx_exists = 0,
    'CREATE INDEX idx_answer_proj_anon_attempt ON t_answer (project_id, anonymous_subject_id, attempt_no)',
    'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

UPDATE t_answer a
JOIN (
    SELECT id,
           ROW_NUMBER() OVER (
               PARTITION BY project_id,
                            COALESCE(NULLIF(anonymous_subject_id, ''), id),
                            COALESCE(TRIM(answerer_name), '')
               ORDER BY create_at ASC, id ASC
           ) - 1 AS new_attempt_no
    FROM t_answer
    WHERE is_anonymous = 1
) t ON a.id = t.id
SET a.attempt_no = t.new_attempt_no
WHERE a.attempt_no <> t.new_attempt_no;
