-- 文件柜 v3 存量搬迁：只读预览（不改任何数据，可反复执行）
SET NAMES utf8mb4;

SELECT '=== 现状 ===' AS step;
SELECT concat('文件总数=', count(*)) AS x FROM t_file WHERE is_deleted = 0;
SELECT concat('目录总数=', count(*)) AS x FROM t_file_folder WHERE is_deleted = 0;
SELECT concat('回收站文件=', count(*)) AS x FROM t_file WHERE is_deleted = 1;

SELECT '=== 会被改判为 biz 的自动目录（预估） ===' AS step;
SELECT concat(d.name, '  ->  ', CASE
         WHEN r.id IS NOT NULL THEN concat('repo:', r.id)
         WHEN p.id IS NOT NULL THEN concat(CASE WHEN d.name LIKE '考试附件%' OR d.name LIKE '%作答验收%' OR d.name LIKE '%答卷%' THEN 'answer:' ELSE 'project:' END, p.id)
         ELSE '未匹配（保持 system）' END) AS x
FROM t_file_folder d
LEFT JOIN t_repo r ON (r.id = SUBSTRING_INDEX(SUBSTRING_INDEX(d.name, '（', -1), '）', 1)
                   OR r.id LIKE CONCAT('%', SUBSTRING_INDEX(SUBSTRING_INDEX(d.name, '（', -1), '）', 1)))
LEFT JOIN t_project p ON (p.id = SUBSTRING_INDEX(SUBSTRING_INDEX(d.name, '（', -1), '）', 1)
                   OR p.id LIKE CONCAT('%', SUBSTRING_INDEX(SUBSTRING_INDEX(d.name, '（', -1), '）', 1)))
WHERE d.is_deleted = 0 AND d.owner_type = 'system' AND d.depth >= 2
  AND d.name LIKE '%（%' AND d.name LIKE '%）'
  AND d.name NOT IN ('系统分类','考试附件','题目图片','试卷与题库','课程资料','系统资源','导入产物','导出产物','班级资料','其它')
ORDER BY d.name;

SELECT '=== 会被收进「我的文件」的文件（预估） ===' AS step;
SELECT concat(coalesce(create_by,'(空)'), ' : ', count(*), ' 个') AS x
FROM t_file WHERE is_deleted = 0 AND origin = 'personal'
  AND create_by IS NOT NULL AND create_by <> '' AND create_by <> 'guest'
GROUP BY create_by;

SELECT '=== 风险检查 ===' AS step;
SELECT concat('folder_id 指向不存在目录的文件=', count(*)) AS x
FROM t_file f LEFT JOIN t_file_folder d ON f.folder_id = d.id
WHERE f.is_deleted = 0 AND f.folder_id IS NOT NULL AND f.folder_id <> '' AND d.id IS NULL;
SELECT concat('同名 biz 目录冲突=', count(*)) AS x FROM (
  SELECT biz_type, biz_id FROM t_file_folder WHERE is_deleted = 0 AND owner_type = 'biz' AND biz_id IS NOT NULL
  GROUP BY biz_type, biz_id HAVING count(*) > 1
) t;
