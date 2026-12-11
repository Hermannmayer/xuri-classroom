-- ============================================================================
-- 旭日云课堂（xuri-classroom）阶段二权限模型升级迁移脚本
-- 文件名建议：server/rdbms/src/main/resources/db/migration/V2.9.1__role_category_and_data_scope.sql
-- 目标：为 t_role 新增 role_category（角色类别隔离）与 data_scope（数据可见范围）
-- 兼容性：MySQL 8.0+ / MariaDB 10.5+（幂等可重复执行）
-- ============================================================================

-- 1. 新增 role_category 字段（staff = 教职工/管理类，student = 学员类）
SET @col_exists := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 't_role'
    AND COLUMN_NAME = 'role_category'
);
SET @sql := IF(
  @col_exists = 0,
  'ALTER TABLE t_role ADD COLUMN role_category VARCHAR(16) NOT NULL DEFAULT ''staff'' COMMENT ''角色类别: staff / student'' AFTER code',
  'SELECT ''column role_category already exists'''
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. 新增 data_scope 字段（all = 全部数据，assigned = 所负责班级/资源，self = 仅本人）
SET @col_exists := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 't_role'
    AND COLUMN_NAME = 'data_scope'
);
SET @sql := IF(
  @col_exists = 0,
  'ALTER TABLE t_role ADD COLUMN data_scope VARCHAR(16) NOT NULL DEFAULT ''assigned'' COMMENT ''数据范围: all / assigned / self'' AFTER role_category',
  'SELECT ''column data_scope already exists'''
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 3. 历史角色数据回填（安全幂等）
-- 3.1 内置超级管理员
UPDATE t_role
SET role_category = 'staff',
    data_scope    = 'all'
WHERE code = 'admin';

-- 3.2 内置学员角色及仅含学员门户的自定义角色
UPDATE t_role
SET role_category = 'student',
    data_scope    = 'self'
WHERE code IN ('student', 'xueyuan')
   OR (
     FIND_IN_SET('portal:student', authority) > 0
     AND FIND_IN_SET('portal:teacher', authority) = 0
     AND FIND_IN_SET('portal:admin', authority) = 0
     AND authority NOT LIKE '%system:%'
   );

-- 3.3 其余教职工角色默认归为 staff + assigned（拥有 system:user:list 或 system:role:list 的高权角色可按需在后台调整为 all）
UPDATE t_role
SET role_category = 'staff',
    data_scope    = 'assigned'
WHERE code NOT IN ('admin', 'student', 'xueyuan')
  AND role_category = 'staff'
  AND (data_scope IS NULL OR data_scope = '');

-- 4. 可选索引（按角色类别筛选列表）
SET @idx_exists := (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 't_role'
    AND INDEX_NAME = 'idx_t_role_category'
);
SET @sql := IF(
  @idx_exists = 0,
  'CREATE INDEX idx_t_role_category ON t_role (role_category, status)',
  'SELECT ''index idx_t_role_category already exists'''
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
