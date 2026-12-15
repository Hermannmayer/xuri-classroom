-- 为错题本/收藏记录持久化单题快照，避免试卷自建题或原题库变更后无法训练。
SET @col_exists := (
    SELECT COUNT(1)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 't_user_book'
      AND column_name = 'question_snapshot'
);
SET @ddl := IF(
    @col_exists = 0,
    'ALTER TABLE t_user_book ADD COLUMN question_snapshot LONGTEXT NULL COMMENT ''单题 SurveySchema JSON 快照''',
    'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
