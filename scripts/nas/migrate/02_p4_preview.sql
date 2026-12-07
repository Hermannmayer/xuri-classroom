-- 文件柜 v3 存量搬迁：第 1 步 —— 只读预览，不改任何数据。
-- 先跑这个看统计，再决定要不要跑 03_p4_apply.sql。
SET NAMES utf8mb4;

SELECT '未删除文件总数' AS metric, COUNT(*) AS value FROM t_file WHERE is_deleted = 0
UNION ALL SELECT '个人上传(origin=personal)', COUNT(*) FROM t_file WHERE is_deleted = 0 AND origin = 'personal'
UNION ALL SELECT '试卷/题库题图(origin=project)', COUNT(*) FROM t_file WHERE is_deleted = 0 AND origin = 'project'
UNION ALL SELECT '答卷附件(storage_type=4)', COUNT(*) FROM t_file WHERE is_deleted = 0 AND storage_type = 4
UNION ALL SELECT '站点素材(logo/theme)', COUNT(*) FROM t_file WHERE is_deleted = 0 AND origin IN ('logo', 'theme')
UNION ALL SELECT '导入/导出', COUNT(*) FROM t_file WHERE is_deleted = 0 AND origin IN ('imported', 'export')
UNION ALL SELECT '无目录', COUNT(*) FROM t_file WHERE is_deleted = 0 AND (folder_id IS NULL OR folder_id = '');

-- 按当前落点聚合：看清有多少文件还在 system 抽屉、多少已在 biz 归档
SELECT COALESCE(d.name, '(无目录)') AS folder_name,
       COALESCE(d.owner_type, '-') AS owner_type,
       COALESCE(d.biz_type, '-') AS biz_type,
       COALESCE(f.origin, '-') AS origin,
       COUNT(*) AS files,
       ROUND(SUM(f.file_size) / 1024 / 1024, 1) AS mb
FROM t_file f
LEFT JOIN t_file_folder d ON f.folder_id = d.id
WHERE f.is_deleted = 0
GROUP BY d.name, d.owner_type, d.biz_type, f.origin
ORDER BY files DESC;

-- 目录侧：哪些目录能唯一确定业务对象（biz_id 已有），哪些还靠名字里的短码
SELECT owner_type, COALESCE(biz_type, '-') AS biz_type,
       SUM(CASE WHEN biz_id IS NOT NULL AND biz_id <> '' THEN 1 ELSE 0 END) AS has_biz_id,
       SUM(CASE WHEN biz_id IS NULL OR biz_id = '' THEN 1 ELSE 0 END) AS missing_biz_id
FROM t_file_folder
WHERE is_deleted = 0 AND owner_type IN ('system', 'biz') AND depth >= 3
GROUP BY owner_type, biz_type;
