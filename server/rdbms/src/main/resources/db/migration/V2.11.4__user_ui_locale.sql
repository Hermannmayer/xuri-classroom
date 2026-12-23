-- V2.11.4: Add per-user UI locale preference (BCP-47, e.g. zh-CN / en-US) to t_user.
-- Idempotent across re-runs via INFORMATION_SCHEMA guard (also ensures ui_theme exists on legacy DBs).
SET NAMES utf8mb4;

SET @has_ui_theme := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 't_user'
    AND COLUMN_NAME = 'ui_theme'
);

SET @sql_add_ui_theme := IF(
  @has_ui_theme = 0,
  'ALTER TABLE `t_user` ADD COLUMN `ui_theme` varchar(10) DEFAULT ''light'' COMMENT ''主题 light/dark''',
  'SELECT 1'
);

PREPARE stmt_ui_theme FROM @sql_add_ui_theme;
EXECUTE stmt_ui_theme;
DEALLOCATE PREPARE stmt_ui_theme;

SET @has_ui_locale := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 't_user'
    AND COLUMN_NAME = 'ui_locale'
);

SET @sql_add_ui_locale := IF(
  @has_ui_locale = 0,
  'ALTER TABLE `t_user` ADD COLUMN `ui_locale` varchar(16) DEFAULT NULL COMMENT ''界面语言偏好 zh-CN/en-US'' AFTER `ui_theme`',
  'SELECT 1'
);

PREPARE stmt_ui_locale FROM @sql_add_ui_locale;
EXECUTE stmt_ui_locale;
DEALLOCATE PREPARE stmt_ui_locale;
