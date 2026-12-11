-- 修复历史随堂测场次 is_default = 0 导致的唯一键冲突
UPDATE t_project_session SET is_default = NULL WHERE is_default = 0;
