SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `t_user_book` (
  `id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `name` varchar(2048) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT '问题名称',
  `template_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT '模板ID',
  `wrong_times` int DEFAULT NULL COMMENT '错误次数',
  `correct_times` int DEFAULT NULL COMMENT '正确次数',
  `note` text CHARACTER SET utf8mb4 COLLATE utf8mb4_bin COMMENT '笔记',
  `status` int DEFAULT NULL COMMENT '1标记为简单',
  `type` int DEFAULT NULL COMMENT '1错题 2收藏',
  `create_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `create_by` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `update_at` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `update_by` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `repo_id` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `project_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT '来源考试ID（错题本按考试分开记）',
  `is_marked` tinyint DEFAULT NULL,
  `question_snapshot` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin COMMENT '单题 SurveySchema JSON 快照',
  PRIMARY KEY (`id`) USING BTREE,
  KEY `idx_user_book_project` (`create_by`,`project_id`),
  KEY `idx_user_book_user_type_tpl` (`create_by`,`type`,`template_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin ROW_FORMAT=DYNAMIC COMMENT='错题本';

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
