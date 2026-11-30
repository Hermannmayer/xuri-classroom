-- 2.4.5 文件管理地基（幂等）：t_file 增 8 列与 6 个索引、新建目录/ACL/分享三张表；
-- 首次加列时顺带回填老数据（路径归一化、shared→visibility、origin 归类），并把 5 个新权限点补进内置角色。
-- 只做加列/加索引/建表/补数据，不删任何东西：回滚程序版本时旧代码仍可运行。
SET NAMES utf8mb4;

-- ---------- 0. 先把 origin 列是否存在记下来，回填只在「首次加列」时执行一次 ----------
SET @origin_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND COLUMN_NAME = 'origin'
);

-- ---------- 1. t_file 增列：缺哪列补哪列 ----------
SET @add_cols := '';
SET @add_cols := CONCAT(@add_cols, IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND COLUMN_NAME = 'storage_platform') = 0,
  ' ADD COLUMN storage_platform varchar(64) NOT NULL DEFAULT ''local-1'' COMMENT ''存储平台标识'',', ''));
SET @add_cols := CONCAT(@add_cols, IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND COLUMN_NAME = 'mime_type') = 0,
  ' ADD COLUMN mime_type varchar(128) DEFAULT NULL COMMENT ''内容类型'',', ''));
SET @add_cols := CONCAT(@add_cols, IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND COLUMN_NAME = 'folder_id') = 0,
  ' ADD COLUMN folder_id varchar(64) DEFAULT NULL COMMENT ''所属目录'',', ''));
SET @add_cols := CONCAT(@add_cols, IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND COLUMN_NAME = 'sha256') = 0,
  ' ADD COLUMN sha256 char(64) DEFAULT NULL COMMENT ''内容摘要，用于去重与校验'',', ''));
SET @add_cols := CONCAT(@add_cols, IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND COLUMN_NAME = 'visibility') = 0,
  ' ADD COLUMN visibility tinyint NOT NULL DEFAULT 0 COMMENT ''0 私有 / 1 全站 / 2 范围'',', ''));
SET @add_cols := CONCAT(@add_cols, IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND COLUMN_NAME = 'origin') = 0,
  ' ADD COLUMN origin varchar(16) NOT NULL DEFAULT ''answer'' COMMENT ''来源：answer/question/project/logo/theme/managed/imported/legacy'',', ''));
SET @add_cols := CONCAT(@add_cols, IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND COLUMN_NAME = 'deleted_at') = 0,
  ' ADD COLUMN deleted_at datetime DEFAULT NULL COMMENT ''进回收站的时间'',', ''));
SET @add_cols := CONCAT(@add_cols, IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND COLUMN_NAME = 'deleted_by') = 0,
  ' ADD COLUMN deleted_by varchar(64) DEFAULT NULL COMMENT ''谁删除的'',', ''));

SET @ddl := IF(@add_cols <> '',
  CONCAT('ALTER TABLE t_file', TRIM(TRAILING ',' FROM @add_cols)),
  'SELECT ''t_file columns already exist'' AS skipped_columns');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ---------- 2. t_file 增索引：缺哪个补哪个 ----------
SET @add_idx := '';
SET @add_idx := CONCAT(@add_idx, IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND INDEX_NAME = 'idx_file_folder') = 0,
  ' ADD KEY idx_file_folder (folder_id, is_deleted, create_at),', ''));
SET @add_idx := CONCAT(@add_idx, IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND INDEX_NAME = 'idx_file_create_by') = 0,
  ' ADD KEY idx_file_create_by (create_by, is_deleted, create_at),', ''));
SET @add_idx := CONCAT(@add_idx, IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND INDEX_NAME = 'idx_file_type_time') = 0,
  ' ADD KEY idx_file_type_time (storage_type, is_deleted, create_at),', ''));
SET @add_idx := CONCAT(@add_idx, IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND INDEX_NAME = 'idx_file_platform_path') = 0,
  ' ADD KEY idx_file_platform_path (storage_platform, file_path(255)),', ''));
SET @add_idx := CONCAT(@add_idx, IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND INDEX_NAME = 'idx_file_sha256') = 0,
  ' ADD KEY idx_file_sha256 (sha256),', ''));
SET @add_idx := CONCAT(@add_idx, IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_file' AND INDEX_NAME = 'idx_file_name') = 0,
  ' ADD KEY idx_file_name (original_name(64)),', ''));

SET @ddl := IF(@add_idx <> '',
  CONCAT('ALTER TABLE t_file', TRIM(TRAILING ',' FROM @add_idx)),
  'SELECT ''t_file indexes already exist'' AS skipped_indexes');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ---------- 3. 新建三张表 ----------
CREATE TABLE IF NOT EXISTS `t_file_folder` (
  `id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `parent_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT '0',
  `name` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `path` varchar(768) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT 'id 链：/id1/id2/id3，不含 name',
  `depth` tinyint NOT NULL DEFAULT '1' COMMENT '层级，上限 8',
  `sort_code` int NOT NULL DEFAULT '0',
  `owner_type` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT 'user/dept/role',
  `owner_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `storage_platform` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT '空=继承',
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `deleted_at` datetime DEFAULT NULL,
  `create_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `create_by` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `update_at` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `update_by` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_folder_name` (`owner_type`,`owner_id`,`parent_id`,`name`,`is_deleted`),
  KEY `idx_folder_parent` (`parent_id`),
  KEY `idx_folder_owner` (`owner_type`,`owner_id`,`parent_id`),
  KEY `idx_folder_path` (`path`(255))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin COMMENT='文件柜目录';

CREATE TABLE IF NOT EXISTS `t_file_acl` (
  `id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `file_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `folder_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `subject_type` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT 'user/dept/role（班级=dept）',
  `subject_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `permission` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT 'read/write',
  `expire_at` datetime DEFAULT NULL,
  `create_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_acl` (`file_id`,`folder_id`,`subject_type`,`subject_id`,`permission`),
  KEY `idx_acl_file` (`file_id`),
  KEY `idx_acl_folder` (`folder_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin COMMENT='文件与目录的访问控制';

CREATE TABLE IF NOT EXISTS `t_file_share` (
  `id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `file_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `token` char(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT '独立于文件 id，撤销即失效',
  `expire_at` datetime NOT NULL,
  `password_hash` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `max_downloads` int DEFAULT NULL,
  `download_count` int NOT NULL DEFAULT '0',
  `revoked` tinyint(1) NOT NULL DEFAULT '0',
  `created_by` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `create_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_share_token` (`token`),
  KEY `idx_share_file` (`file_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin COMMENT='匿名分享链接';

-- ---------- 4. 老数据回填 ----------
-- 4.1 路径分隔符归一化：接 OSS 之前必须做，否则 Windows 反斜杠 key 在对象存储里读不出
UPDATE t_file SET file_path = REPLACE(file_path, CHAR(92), '/')
WHERE LOCATE(CHAR(92), file_path) > 0;
UPDATE t_file SET thumb_file_path = REPLACE(thumb_file_path, CHAR(92), '/')
WHERE LOCATE(CHAR(92), thumb_file_path) > 0;

-- 4.2 shared 降级为派生字段：shared=1 等价于 visibility=1
UPDATE t_file SET visibility = 1 WHERE shared = 1 AND visibility = 0;

-- 4.3 origin 只在首次加列时归类一次；之后再跑会把新写入的 answer 误改成 question
SET @ddl := IF(@origin_exists = 0,
  'UPDATE t_file SET origin = ''question'' WHERE origin = ''answer'' AND storage_type = 3',
  'SELECT ''origin backfill skipped'' AS skipped_origin');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
SET @ddl := IF(@origin_exists = 0,
  'UPDATE t_file SET origin = ''legacy'' WHERE origin = ''answer'' AND storage_type IS NOT NULL AND storage_type NOT IN (3, 4)',
  'SELECT ''origin backfill skipped'' AS skipped_origin');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ---------- 5. 新权限点补进内置角色（自定义角色不自动扩权，需在权限页手动勾选） ----------
UPDATE t_role SET authority = CONCAT(authority, ',file:folder')
WHERE code IN ('admin','teacher') AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%file:folder%';
UPDATE t_role SET authority = CONCAT(authority, ',file:share')
WHERE code IN ('admin','teacher') AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%file:share%';
UPDATE t_role SET authority = CONCAT(authority, ',file:manage')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%file:manage%';
UPDATE t_role SET authority = CONCAT(authority, ',file:restore')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%file:restore%';
UPDATE t_role SET authority = CONCAT(authority, ',file:list,file:detail')
WHERE code = 'student' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%file:list%';
UPDATE t_role SET authority = CONCAT(authority, ',course:resource:read')
WHERE code IN ('admin','teacher','student') AND authority IS NOT NULL AND authority <> ''
  AND authority NOT LIKE '%course:resource:read%';
