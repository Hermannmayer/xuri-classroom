-- 默认主题从暗色改成亮色（幂等；兼容缺少 ui_theme 列的老版数据库）。
SET NAMES utf8mb4;

SET @has_ui_theme := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 't_user'
    AND COLUMN_NAME = 'ui_theme'
);
SET @ddl_ui_theme := IF(
  @has_ui_theme = 0,
  'ALTER TABLE `t_user` ADD COLUMN `ui_theme` varchar(10) DEFAULT ''light'' COMMENT ''主题 light/dark''',
  'ALTER TABLE `t_user` ALTER COLUMN `ui_theme` SET DEFAULT ''light'''
);
PREPARE stmt_ui_theme FROM @ddl_ui_theme;
EXECUTE stmt_ui_theme;
DEALLOCATE PREPARE stmt_ui_theme;

UPDATE `t_user` SET `ui_theme` = 'light' WHERE `ui_theme` = 'dark';
