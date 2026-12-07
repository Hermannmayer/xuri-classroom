# 文件柜 v3 存量搬迁说明

面向：从 2.5.x / 2.6.0 / 2.6.1 升级到 **2.6.2 及以上** 的部署。

## 一句话：升级即迁移，不用手工操作

搬迁逻辑已写成**幂等数据库迁移** `V2.6.2__file_folder_migrate.sql`，
应用启动时按 `db/schema.json` 的版本探测自动执行。**不需要**登录数据库手工跑脚本。

## 它做了什么

| 步骤 | 行为 | 影响 |
|---|---|---|
| 1 | 把「名字末尾带（短码）」的 `owner_type=system` 自动目录，改判为 `biz` 业务归档目录 | 只改 `owner_type/biz_type/biz_id` 三个字段 |
| 2 | 按短码匹配 `t_project` / `t_repo`，建立业务关联 | 匹配不到则**保持原样**，不猜测 |
| 3 | 把 `origin=personal` 且无业务归属的个人文件，收进各自的「我的文件」 | 只改 `folder_id` |

**不动的东西**（可反复核对）：

- 不移动、不删除任何物理文件；
- 不改 `t_file` 的 `file_path`/`storage_platform`/`sha256`；
- 不碰回收站里的行（`is_deleted=1`）；
- 不改系统抽屉（考试附件/题目图片/试卷与题库/… 这些固定名字的目录）；
- 匹配不到业务对象的目录一律不改，交给每日孤儿清理任务处理，**绝不误删**。

## 幂等性

脚本每一步都用 `NOT EXISTS` / 条件 `JOIN` 判断，**重复执行结果一致**。
已在生产数据上连续执行两次验证：两次输出完全相同。

## 回滚

手工脚本目录 `scripts/nas/migrate/` 提供：

| 文件 | 用途 |
|---|---|
| `02_p4_preview.sql` | 只读预览：列出会被改判的目录、会被收编的文件、风险检查（悬空 folder_id、同名 biz 目录冲突） |
| `03_p4_apply.sql` | 手工搬迁（与 V2.6.2 等价），带 `_p4_backup` 回滚表 |
| `99_p4_rollback.sql` | 回滚：按 `_p4_backup` 还原 `folder_id`，并把业务对象已不存在的孤儿 biz 目录打回 system |

> 回滚只还原「搬迁确实改动过、且之后没被别人再移动」的文件（`f.folder_id <=> b.new_folder_id`），
> 避免冲掉搬迁后用户的正常操作。

**执行前建议先备份**：

```bash
cd <部署目录>/deploy/nas/live
docker compose exec -T db sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" \
  --single-transaction --routines --triggers --databases surveyking' | gzip > /path/p4-before-$(date +%Y%m%d-%H%M%S).sql.gz
```

## 验证过的场景（2.6.2 实测）

| 场景 | 结果 |
|---|---|
| 正常升级（目录已是 biz） | 幂等，无变化 |
| 目录被还原成 system 后再跑迁移 | 正确改回 `biz/project/<id>`，文件仍可用 |
| 连续执行两次 | 输出完全一致 |
| 回滚后再次迁移 | 可恢复到迁移后状态 |
| 空业务对象的孤儿目录 | 保持 system 不动，无文件时由清理任务处理 |
| 回收站里的文件 | 完全不受影响 |

## 常见疑问

**Q：升级后文件会不会「不见」？**
不会。搬迁只改 `folder_id`（指向哪个目录），物理文件按 `file_path` 存，读文件不依赖目录归属。

**Q：目录名里的短码匹配不上怎么办？**
那说明对应的考试/题库已被删除。目录保持 system 不动；若目录是空的，每日 03:47 的清理任务会把它软删。

**Q：能不能先看会改什么再执行？**
可以。先跑 `02_p4_preview.sql`（只读），确认清单；或者先备份、升级后在回滚表基础上用 `99_p4_rollback.sql` 撤销。
