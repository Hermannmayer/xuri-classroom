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
