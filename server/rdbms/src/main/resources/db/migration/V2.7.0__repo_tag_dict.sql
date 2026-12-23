-- 题库标签字典：把标签从「逗号串」升级成可审核、可合并、可复用的实体。
-- 只新增表，不动 t_template.tag；题目仍然用自己的标签串，
-- 这张表负责「标签池 + 待确认状态 + 合并去向 + 使用计数」。
CREATE TABLE IF NOT EXISTS `t_repo_tag` (
  `id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `repo_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT '所属题库；NULL 表示全站通用',
  `name` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT '标签名（展示用）',
  `normalized` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT '规范化后的名字，用于去重匹配',
  `status` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT 'approved' COMMENT 'approved 已确认 / pending 待确认（AI 新建）',
  `source` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT 'manual 人工 / ai 体检自动',
  `merged_to` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT '被合并到的标签 id',
  `use_count` int NOT NULL DEFAULT 0 COMMENT '被多少题使用',
  `create_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `create_by` varchar(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_repo_tag` (`repo_id`, `normalized`),
  KEY `idx_repo_tag_status` (`repo_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin COMMENT='题库标签字典';

-- 回填存量标签：把每题 tag JSON 数组里的元素展开成字典行。
-- 幂等：uk_repo_tag 唯一键 + INSERT IGNORE，重跑不会重复插入。
-- 不写死 repo_id，按题目当前归属归类；空标签与纯空白跳过。
INSERT IGNORE INTO `t_repo_tag` (`id`, `repo_id`, `name`, `normalized`, `status`, `source`, `use_count`, `create_at`)
SELECT REPLACE(UUID(),'-',''), t.repo_id, jt.tag,
       LOWER(REPLACE(TRIM(jt.tag),' ','')), 'approved', 'manual', 1, NOW()
FROM `t_template` t,
JSON_TABLE(CAST(t.tag AS JSON), '$[*]' COLUMNS (tag VARCHAR(64) PATH '$')) jt
WHERE t.tag IS NOT NULL AND t.tag <> ''
  AND JSON_VALID(t.tag)
  AND jt.tag IS NOT NULL AND TRIM(jt.tag) <> '';
