# 旭日云课堂 · 考试与学习平台

面向职业技能培训场景的一体化考评系统：**出卷 → 组卷 → 答题 → 判分 → 数据分析 → 练习巩固**，覆盖考试、问卷、题库、错题本全链路。

> 📖 **完整文档**：<https://hermannmayer.github.io/xuri-classroom/>
> 部署安装、版本升级、常见问题、开发指南、模块地图、架构与决策记录都在这里。
> 只想尽快跑起来？看 **[QUICKSTART.md](QUICKSTART.md)**（一屏看完）。
>
> 🧩 **AI 与智能体**：右下角 AI 助手（对话框里直接说「把这个班没批的卷子批了」就能批卷）+
> 从题库抽题组卷 / 试卷质检 / 题库体检 / 错题重练 / 公告草稿，以及 MCP 接入（Codex / Cursor / VS Code），
> 见 [AI 模块](https://hermannmayer.github.io/xuri-classroom/modules/ai)。

## 🚀 部署安装

**安装文档：[部署总览](https://hermannmayer.github.io/xuri-classroom/deploy/)**，Windows / Linux / Docker 三种方式任选。

| 场景 | 安装方式 | 一句话 |
|---|---|---|
| 一台 Windows 电脑 | [Windows 便携包](https://hermannmayer.github.io/xuri-classroom/deploy/windows) | 解压 → 双击 `setup.cmd`，首次向导自动下载 JRE 25 + MySQL 8 并初始化 |
| Linux 服务器 | [Linux 安装包](https://hermannmayer.github.io/xuri-classroom/deploy/linux) | `tar -xzf …` → `sudo bash install.sh --port 8080`，装成 systemd 服务 |
| 已有 Docker | [Docker](https://hermannmayer.github.io/xuri-classroom/deploy/docker) | 一条命令：`curl -fsSL …/docker-one-line.sh \| sudo bash`，自动建目录、生成密码、拉镜像、起服务 |

### Docker 一键部署

一台干净的 Linux 机器（已装 Docker），**复制这一行就能跑完**：

```bash
curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/scripts/deploy/docker-one-line.sh | sudo bash
```

脚本会自己做完这些事：建 `/opt/xuri-classroom` → 生成随机数据库密码与 JWT 密钥 → 拉 `ghcr.io/hermannmayer/xuri-classroom` 镜像 → 起 MySQL 8 + 应用 → 打健康检查 → 打印访问地址。

常用变体：

```bash
# 换端口 / 换安装目录 / 固定版本
curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/scripts/deploy/docker-one-line.sh \
  | sudo APP_PORT=9090 XURI_HOME=/srv/xuri VERSION=2.5.7 bash
```

- **重复执行是幂等的**：保留 `.env` 与数据卷，只更新 compose 文件并 `up -d`。升级就是重跑这一行。
- 需要 Docker Compose **v2**（`docker compose` 子命令）；检测到旧版 v1 会直接提示升级，不会装出半吊子环境。
- 国内网络拉不动镜像时，改 `.env` 里的 `XURI_IMAGE` 指向镜像源后重跑。

<details>
<summary>不想跑脚本？手工起（把下面整段粘进终端）</summary>

```bash
mkdir -p /opt/xuri-classroom && cd /opt/xuri-classroom
umask 077
{ echo "DB_PASSWORD=$(openssl rand -hex 16)"; echo "JWT_SECRET=$(openssl rand -base64 48)"; } > .env
curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/docker/compose-online.yaml \
  | docker compose --env-file .env -f - up -d
```

</details>

- 已经有仓库副本时，默认的 `docker-compose.yml` 也是镜像版：`cp .env.example .env` 改两个密码后 `docker compose up -d`，**不触发任何编译**。
- 默认地址 `http://<本机IP>:8080`；默认管理员 `admin / 123456`，**首次登录立即修改**（程序不强制，属运维要求）。
- 数据库使用 **MySQL 8**。
- 装不上、起不来、打不开：[部署常见问题](https://hermannmayer.github.io/xuri-classroom/deploy/faq)；版本与升级：[版本与升级](https://hermannmayer.github.io/xuri-classroom/deploy/versioning)。

> 开发文档：[docs/index.md](https://hermannmayer.github.io/xuri-classroom/)；模块索引与参考手册见 [docs/README.md](https://github.com/Hermannmayer/xuri-classroom/blob/main/docs/README.md)。本地预览：`npm run docs:dev`。

界面采用蓝图/工程制图风格（0 圆角、无渐变、`--bp-*` 变量），深浅两套主题，并提供 90%～175% 六档字号缩放，照顾年长学员与投影场景。

---

## 界面预览

**考试与试卷管理** —— 一条主线看清「谁在考、考了多少、还差什么」：

![考试与试卷管理](docs/screenshots/01-project.png)

**在线答题** —— 一页一题 / 瀑布流自动切换，答题卡、标记、字号调节、倒计时与切屏限制齐备：

![在线答题](docs/screenshots/02-answer.png)

**可视化出卷** —— 拖拽题型面板，题干选项直接编辑，右侧实时手机预览：

![可视化出卷](docs/screenshots/03-designer.png)

**答卷数据与统计** —— 班级/时间/交卷/批改/分数段/姓名六维筛选，勾选批量导出（Excel、成绩单、答题卷、长图、确认单）：

![答卷数据](docs/screenshots/04-data.png)

**发布设置** —— 显示、考试控制、回收限制、投放分享集中一页：

![发布设置](docs/screenshots/05-settings.png)

**权限配置** —— 权限点按功能分组，按角色勾选，超级管理员只读保护：

![权限配置](docs/screenshots/06-permissions.png)

---

## 功能

### 考试

- 新建考试时可从题库组卷，也可在设计器里直接出题；设计器面板共 **20 种题型**（单选、多选、下拉、NPS、矩阵单选/多选/填空、级联、判断、填空、多空填空、多行文本、地址、评分、签名、上传、题组、说明、分割线、富文本）。
- 发布设置集中在一页：答题显示、考试控制、回收限制、投放分享、协作者，不再多层跳转。
- 考试控制项**均由服务端裁决**：开始/结束时间、最短/最长交卷时长、最大切屏次数（超限自动交卷）、闯关模式（每题限时、到点锁题）、随机题目顺序、排名与成绩单可见性。
- 「再考一次」生成的是一份**全新答卷**，历次成绩全部保留，学员可查看「最高 X 分 · 共 N 次」并逐次打开成绩单与解析。

### 问卷

- 匿名收集、需要登录、凭密码、白名单、回收上限、每 IP 限次、每台设备限次、回收截止时间。
- 答题页按题型自动选择「一页一题」或「瀑布流」；题目**逐题下发**，一次请求拿不到整卷。
- **问卷默认不判分**：不显示分值、正确答案、成绩单、排名和正确率；计分作为项目级开关，问卷也可以手动开启，开启后才按考试规则判分。
- 问卷数据看板提供已开始、已提交、完成率、匿名答卷数、平均填写时长、选项分布和文本答案聚合。

### 题库

- 题库分组、题目增删改、Excel 导入导出、组卷抽题。
- 导入覆盖**编辑器里的全部可渲染题型**：Excel 一个题型一个 sheet（单选/多选/判断/填空/简答/下拉/级联/评分/NPS/矩阵单选/矩阵多选/矩阵填空/上传题），另有「高级配置(JSON)」列可兜底任意题型；**Excel 里贴在题干所在行的图片会按行归属**，Word 可直接贴图并用 `【矩阵单选】` 这类标记题型。
- 题库导出需要**导出密码**（系统设置里配置，可留空关闭），且每次导出写审计日志。
- 题库可按用户组授权，也能单独授权给个人；授权现状可查看、可撤销。

### 练习与错题

- 题库练习支持顺序/随机、继续上次进度、一页一题或瀑布流，题目**懒加载**（首屏 10 题，滚到底追加）。
- 答错自动进错题本，按「搜索期考试」维度归档；支持批量删除、重点标记、按错误次数/时间筛选、一键「继续练习」。
- 考试交卷后可「只练本场错题」。

### 数据与统计

- 答卷列表、逐份查看、**六维筛选**（班级、时间段、交卷状态、批改状态、分数段、姓名），选「未交」时直接列出未交名单。
- **勾选批量导出**：Excel 明细、成绩单 PDF、答题卷 PDF（与学员答题页一致）、答卷长图（每人一张 PNG，省纸、可直接发微信）、成绩确认单（整班一张表，签名列留空手写）。签名与上传图片始终包含，解析可选（考试期间默认不附）。
- 学情报表支持班级 + 时间段筛选，逐题正确率、选项分布、平均分走势；问卷只看收集指标和选项分布，开启计分后才看正确率，分析并入数据页，不再单独开一个入口。

### 账号与权限

- 权限模型：**权限点 → 角色 → 用户组/用户**。组只负责「成员 + 绑定角色 + 有效期」，不再承载权限串。
- 用户可同时属于多个组（主组决定数据可见范围，附加组用于权限与有效期继承）。
- 角色可自定义：内置超级管理员/老师/学员，其余角色可自由新建、改名、删改权限；超级管理员始终全权限且不可修改。
- 用户组支持**有效期**，过期后组内成员无法登录并提示具体组名与到期日。
- 权限判定统一在服务端（`@PreAuthorize` + 数据权限切面），前端按钮隐藏只是体验优化。

### 内容保护与审计

- 全站水印（姓名 + 手机号，中间四位打码，可配置）；防复制（右键/复制/剪切/拖拽，粘贴始终放行）。
- 导出需一次性令牌或导出密码，密码不出现在下载 URL；操作日志页可查谁在何时导出了哪个题库或答卷。

### 首页

- 三种视角（管理员/老师/学员）各自的数据首页：用户构成、开班中与在册学员、进行中考试、答卷与批改进度、平均分与及格率、近 14 天趋势，图表全部手写 SVG（不额外引依赖），单块失败只降级该块。

### 使用体验

- 蓝图/工程制图风格，深浅主题切换。
- 字号 90%～175% 六档调节，全局生效。
- 答题页支持题目标记、答题卡跳题、进度显示、自动暂存与草稿恢复。

---

## 技术栈

| 层 | 选型 |
|---|---|
| 前端 | Vite 8 + React 19 + TypeScript + Ant Design 6；开发时由 Vite 提供，发布包内嵌进 jar |
| 后端 | Java 25 + Spring Boot 4.1 + MyBatis-Plus 3.5 + Tomcat，端口默认 **7007**（发布包由 `SERVER_PORT` 覆盖为 **8080**） |
| 数据库 | **MySQL 8** |
| 认证 | JWT + HttpOnly Cookie，权限串 + 数据权限切面 |
| 部署 | 单 jar 内嵌 SPA（前端不需要 nginx）；Windows 便携包 / Linux systemd / Docker compose 三种安装包 |

开发时前端通过 Vite 代理把 `/api`、`/captcha`、`/files` 转发到后端 7007；发布包把前端打进 jar，只暴露一个端口。

> 构建要求：**JDK 25**（`server/build.gradle` 用 toolchain 25，机器上没有 JDK 25 会直接报
> `No matching toolchains found for requested specification: {languageVersion=25}`）、Node ≥ 20.19（Vite 8 的要求）、Python ≥ 3.8（发版与结构校验脚本用）。

---

## 部署安装（简版）

> 系统要求、初始化、备份、升级、回滚与排查都在文档站：**[部署总览](https://hermannmayer.github.io/xuri-classroom/deploy/)**。

### Windows 便携包

1. 下载 `xuri-classroom-<版本>-windows-x64.zip`（约 73MB，不含 JRE / MySQL）。
2. 解压到可写目录，例如 `D:\xuri-classroom`（不要放 `C:\Program Files`）。
3. 双击 `setup.cmd`：首次向导从国内镜像下载 JRE 25（约 59MB）与 MySQL 8（约 212MB，失败回退官方源），校验后自动初始化数据库并启动。
4. 浏览器打开 `http://<本机IP>:8080`。数据在 `data/`、日志在 `logs/`、停止用 `stop.cmd`。
5. 向导失败先跑 `doctor.cmd`，详见 [Windows 部署](https://hermannmayer.github.io/xuri-classroom/deploy/windows)。

### Linux 服务器

```bash
tar -xzf xuri-classroom-<版本>-linux-x64.tar.gz
cd xuri-classroom-<版本>-linux-x64
sudo bash install.sh --port 8080 --db-password '改成强密码'   # 没有 Java 加 --download-jre；自动建库加 --init-db
```

- 装成 systemd 服务 `xuri-classroom`；配置 `/opt/xuri-classroom/app.env`；卸载 `sudo ./uninstall.sh`。
- 连接已有 MySQL：`--db-host / --db-port / --db-name / --db-user / --db-password`。
- 详见 [Linux 部署](https://hermannmayer.github.io/xuri-classroom/deploy/linux)。

### Docker

```bash
# 方式一：一行脚本（推荐，纯净系统直接跑）
curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/scripts/deploy/docker-one-line.sh | sudo bash

# 方式二：仓库默认编排（镜像版，不编译）
cp .env.example .env      # 改 DB_PASSWORD / JWT_SECRET，按需改 APP_PORT
docker compose up -d

# 方式三：Release 的 docker.tar.gz 部署包（包内就是 docker/ 目录那份）
cp .env.example .env
docker compose -f docker-compose.release.yml up -d

# 方式四：从源码自己编译（需要 Node 20+ / JDK 25，首次约 5-10 分钟）
docker compose -f docker-compose.build.yml up -d --build
```

- 镜像 `ghcr.io/hermannmayer/xuri-classroom:<版本>` + `mysql:8.0`；端口 `APP_PORT`（默认 8080）；数据卷 `xuri-classroom-db-data`、`xuri-classroom-app-files`；`.env` 里 `DB_PASSWORD`、`JWT_SECRET` 必填。
- 离线：`docker pull` → `docker save` → 拷到目标机 `docker load`（或直接用部署包里的 `Dockerfile.runtime` 本地构建）。详见 [Docker 部署](https://hermannmayer.github.io/xuri-classroom/deploy/docker)。

---

## 版本与发版

- 版本遵循语义化版本：`feat` 升 MINOR，`fix` / `perf` 升 PATCH，`BREAKING CHANGE` 升 MAJOR。
- 根目录 `VERSION` 是唯一版本源，`CHANGELOG.md` 随版本更新，git tag 形如 `v2.0.0`。
- tag `v*` 触发 GitHub Actions 构建，产物挂在仓库 **Releases**：

  | 产物 | 说明 |
  |---|---|
  | `xuri-classroom-<version>-windows-x64.zip` | Windows 便携包 |
  | `xuri-classroom-<version>-linux-x64.tar.gz` | Linux 安装包 |
  | `xuri-classroom-<version>-docker.tar.gz` | Docker 部署包（compose / env / README / Dockerfile / jar / 初始化 SQL，不是镜像 tar） |
  | `xuri-classroom-<version>.jar` | 可独立运行的 jar |
  | `SHA256SUMS` / `RELEASE_NOTES.md` | 校验和与版本说明 |

- **发版在云端完成**：本地准备版本号、CHANGELOG 与 tag，安装包由 GitHub Actions 构建并挂到 Releases。
- 用户升级、回滚与版本查看：[版本与升级](https://hermannmayer.github.io/xuri-classroom/deploy/versioning)。

---

## 更新方式

> 更新前先备份数据库和附件目录；升级只跑增量迁移，**不要对已有数据的库执行 `init-mysql.sql`**。

### Windows 便携包

1. 先停服务，备份整个 `data/` 与 `config/`。
2. 下载新版本 zip，解压到旧安装目录并覆盖 `app/` 与 `VERSION`；**不要覆盖 `data/`、`config/`**。
3. 双击新包里的 `upgrade.cmd`，或直接 `start.cmd` 启动。
4. 打开 `/api/system` 确认版本号；升级脚本失败时会自动恢复旧程序。

### Linux 安装包

1. 先停服务并备份数据库、附件目录和 `app.env`。
2. 解压新包：`tar -xzf xuri-classroom-<版本>-linux-x64.tar.gz`。
3. 进入新包目录执行：`sudo bash upgrade.sh`。脚本会备份、换 jar、启动并校验，失败自动回滚。
4. 手工升级则停服务 → 替换 `app.jar` → 启动；数据库迁移在启动时自动执行。

### Docker

发布包内执行：

```bash
tar -xzf xuri-classroom-<版本>-docker.tar.gz
cd xuri-classroom-<版本>-docker
sudo bash upgrade.sh
```

也可以直接用一键升级脚本（不用手工下载整包，脚本会拉取对应版本的 Docker 发布包并调用其中的 `upgrade.sh`）：

```bash
curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/scripts/deploy/docker-one-line-upgrade.sh | sudo bash
```

需要固定某个版本时：

```bash
curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/scripts/deploy/docker-one-line-upgrade.sh | sudo VERSION=<版本号> bash
```

- 不指定 `VERSION` 时默认取 GitHub Releases 最新版本，避免以后复制到过期版本号。
- 脚本会保留 `.env` 与数据卷，先备份数据库、附件和 `.env`，再升级；**不会执行 `docker compose down -v`**。
- 安装目录不是 `/opt/xuri-classroom` 时加：`sudo XURI_HOME=/你的目录 bash`；需要固定版本再加 `VERSION=<版本号>`。
- 脚本源码：[scripts/deploy/docker-one-line-upgrade.sh](scripts/deploy/docker-one-line-upgrade.sh)；完整说明：[升级与迁移](https://hermannmayer.github.io/xuri-classroom/deploy/upgrade)。

> 三端升级完成后都建议打开 `/api/system/version`，确认 `version` 和 `schemaStatus` 正常；数据库迁移只做增量变更，程序回滚通常不需要回滚数据库。

### 检查更新

管理员登录后进入 **系统设置 → 检查更新**，可以配置：

- 自动检查开关
- GitHub 仓库（`owner/repo`）
- GitHub API 前缀（国内可填兼容镜像）
- 自建更新清单 URL（填写后优先于 GitHub）
- 检查间隔（1–168 小时）

点「立即检查」会读取远端 Release 信息并显示当前版本、最新版本和更新说明；**只提示，不下载、不执行升级**。未配置更新源或检查失败时不会影响系统正常运行。

---

## 数据与备份

- **数据只有两样：数据库 + 附件目录。**

  | 安装方式 | 数据库 | 附件 |
  |---|---|---|
  | Windows 便携包 | `data/mysql/` | `data/files/` |
  | Linux 安装包 | 你的 MySQL 数据目录 | `/opt/xuri-classroom/files/` |
  | Docker | 卷 `xuri-classroom-db-data` | 卷 `xuri-classroom-app-files` |

- **备份**：`mysqldump --single-transaction` 导出库 + 打包附件目录（Windows 也可直接停服务后整目录复制）。**升级前必须备份，并且定期演练一次恢复**。
- **初始化脚本只对空库执行**：`init-mysql.sql` 开头有 26 处 `DROP TABLE IF EXISTS`，对已有数据的库执行等于清库；升级只能跑迁移脚本。
- 恢复顺序：停服务 → 空库导入 `db.sql.gz` → 解开附件 → 启动 → 抽查列表与答卷。
- 各端详细命令见 [Windows](https://hermannmayer.github.io/xuri-classroom/deploy/windows#备份)、[Linux](https://hermannmayer.github.io/xuri-classroom/deploy/linux#备份)、[Docker](https://hermannmayer.github.io/xuri-classroom/deploy/docker#备份)。

## 数据与隐私

- 仓库**不包含任何业务数据**：题库存放在你的 MySQL 中，初始化脚本只建表与必要种子（角色、部门、系统参数）。
- 上传附件落在附件目录（Windows `data/files/`、Linux `/opt/xuri-classroom/files/`、Docker 卷 `xuri-classroom-app-files`）。
- 导出受密码与审计双重约束，水印可用于截图溯源。

---

## 常见问题

| 问题 | 处理 |
|---|---|
| 端口 8080 被占用 | 停掉占用进程，或改端口：Windows `config/app.env` 的 `PORT`、Linux `--port`、Docker `.env` 的 `APP_PORT` |
| Windows 首次向导下载失败 | 检查网络/代理，或把 JRE / MySQL 压缩包放进 `cache/` 离线安装；先跑 `doctor.cmd` 自检 |
| 页面白屏 / 404 | 发布包应设 `SK_WEB_SPA_ENABLED=true`；自己拼部署时不要只转发 `/api`，单端口应用要整体反代 |
| 登录报「账号或密码错误」但密码没错 | 登录密码走 RSA 加密，脚本发明文必然失败；用浏览器或先取 `/api/system` 的 `publicKey` |
| 重启后所有人掉线 | 没配 `SK_JWT_SECRET`，每次启动随机生成；在配置里固定一个 |
| 升级后接口 500（`Unknown column`） | 数据库没迁移：按发布说明先跑迁移 SQL 再启动 |
| 忘了 admin 密码 | 用 MySQL 客户端改 `t_account.auth_secret`（BCrypt），或恢复备份 |
| 局域网打不开 | 防火墙没放行端口（Windows 入站规则 / Linux `ufw` 或 `firewall-cmd`） |

更多按现象排查：[部署常见问题](https://hermannmayer.github.io/xuri-classroom/deploy/faq)。

---

## 许可

自 `v2.9.5` 起本项目采用 **AGPL-3.0** 协议（历史已按 MIT 发布的版本不受追溯），详见 [LICENSE](LICENSE) 与 [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)。

---

## 说明

后端代码部分来自卷王开源版本 SurveyKing，感谢原作者的开源工作：

- [javahuang/SurveyKing](https://github.com/javahuang/SurveyKing)
- [SurveyKing 开源仓库](https://github.com/javahuang/SurveyKing)