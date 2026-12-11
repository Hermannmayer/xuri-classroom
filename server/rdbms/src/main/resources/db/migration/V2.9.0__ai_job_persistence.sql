-- AI 异步长任务持久化（Phase 2，幂等）
-- 目的：替代 AiJobService 内存 ConcurrentHashMap，支持重启不丢任务、增量结果展示、软取消与失败项断点重试。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `t_ai_job` (
  `id`              varchar(64)  NOT NULL COMMENT '任务ID',
  `scene`           varchar(32)  NOT NULL COMMENT 'repo_audit / grade_batch / paper_pick / paper_check / practice_recommend',
  `biz_id`          varchar(64)  DEFAULT NULL COMMENT '关联业务ID（repoId / projectId）',
  `owner_id`        varchar(64)  NOT NULL COMMENT '发起人ID',
  `status`          varchar(16)  NOT NULL DEFAULT 'queued' COMMENT 'queued / running / partial / done / failed / canceled',
  `progress`        int          NOT NULL DEFAULT 0 COMMENT '0-100',
  `total_items`     int          NOT NULL DEFAULT 0 COMMENT '总子项数',
  `done_items`      int          NOT NULL DEFAULT 0 COMMENT '已完成数',
  `failed_items`    int          NOT NULL DEFAULT 0 COMMENT '失败数',
  `cancel_flag`     tinyint(1)   NOT NULL DEFAULT 0 COMMENT '软取消标记',
  `params_json`     mediumtext   DEFAULT NULL COMMENT '任务入参快照',
  `result_json`     longtext     DEFAULT NULL COMMENT '汇总结果快照',
  `error_code`      varchar(32)  DEFAULT NULL COMMENT '主错误码',
  `error_message`   varchar(500) DEFAULT NULL COMMENT '主错误信息',
  `create_at`       timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_at`       timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `finished_at`     timestamp    NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ai_job_owner_scene` (`owner_id`, `scene`, `create_at`),
  KEY `idx_ai_job_biz_status` (`biz_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='AI异步长任务主表';

CREATE TABLE IF NOT EXISTS `t_ai_job_item` (
  `id`              varchar(64)  NOT NULL COMMENT '子项ID',
  `job_id`          varchar(64)  NOT NULL COMMENT '所属任务ID',
  `batch_no`        int          NOT NULL DEFAULT 0 COMMENT '批次序号',
  `target_id`       varchar(64)  NOT NULL COMMENT '目标ID（templateId / answerId）',
  `target_title`    varchar(120) DEFAULT NULL COMMENT '目标标题摘要',
  `status`          varchar(16)  NOT NULL DEFAULT 'pending' COMMENT 'pending / done / failed / skipped',
  `retry_count`     int          NOT NULL DEFAULT 0 COMMENT '已重试次数',
  `payload_json`    mediumtext   DEFAULT NULL COMMENT '该项产出的patch或评分结果',
  `error_code`      varchar(32)  DEFAULT NULL,
  `error_message`   varchar(500) DEFAULT NULL,
  `create_at`       timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_at`       timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ai_job_item_job_status` (`job_id`, `status`),
  KEY `idx_ai_job_item_target` (`job_id`, `target_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='AI异步任务子项表（支持增量结果与断点重试）';
