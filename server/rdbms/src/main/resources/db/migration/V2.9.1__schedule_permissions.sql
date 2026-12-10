-- 2.9.1 为内置角色补齐课程与课表权限（幂等，仅追加不覆盖自定义串）
SET NAMES utf8mb4;

UPDATE t_role
SET authority = CONCAT(authority, ',course:list')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%course:list%';

UPDATE t_role
SET authority = CONCAT(authority, ',course:manage')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%course:manage%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:list')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:list%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:manage')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:manage%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:assignTeacher')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:assignTeacher%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:exam:dispatch')
WHERE code = 'admin' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:exam:dispatch%';

UPDATE t_role
SET authority = CONCAT(authority, ',course:list')
WHERE code = 'teacher' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%course:list%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:list')
WHERE code = 'teacher' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:list%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:exam:dispatch')
WHERE code = 'teacher' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:exam:dispatch%';

UPDATE t_role
SET authority = CONCAT(authority, ',schedule:student:view')
WHERE code = 'student' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%schedule:student:view%';

UPDATE t_role
SET authority = CONCAT(authority, ',course:resource:read')
WHERE code = 'student' AND authority IS NOT NULL AND authority <> '' AND authority NOT LIKE '%course:resource:read%';
