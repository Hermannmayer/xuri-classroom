<p align="center">
  <a href="README.md">English</a>　·　<strong>简体中文</strong>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.png">
    <img src="docs/images/banner-light.png" alt="旭日课堂 · Xuri Classroom — 开源自托管考试与学习平台" width="100%">
  </picture>
</p>

<div align="center">
  <h3>面向职业技能培训与教学场景的一体化开源考评平台</h3>
  <p>出卷 · 组卷 · 答题 · 判分 · 数据分析 · 刷题巩固 · AI 与 MCP 全链路闭环</p>
</div>

<p align="center">
  <a href="server/build.gradle"><img src="https://img.shields.io/badge/Java-25-303746?style=flat&labelColor=1F242D&color=2563EB" alt="Java 25"></a>&nbsp;
  <a href="server/build.gradle"><img src="https://img.shields.io/badge/Spring%20Boot-4.1-303746?style=flat&labelColor=1F242D&color=16A34A" alt="Spring Boot 4.1"></a>&nbsp;
  <a href="client/package.json"><img src="https://img.shields.io/badge/React-19-303746?style=flat&labelColor=1F242D&color=0284C7" alt="React 19"></a>&nbsp;
  <a href="client/package.json"><img src="https://img.shields.io/badge/Ant%20Design-6-303746?style=flat&labelColor=1F242D&color=4F46E5" alt="Ant Design 6"></a>&nbsp;
  <a href="docker-compose.yml"><img src="https://img.shields.io/badge/MySQL-8.0-303746?style=flat&labelColor=1F242D&color=0369A1" alt="MySQL 8"></a>
</p>

<p align="center">
  <a href="https://github.com/Hermannmayer/xuri-classroom/releases"><img src="https://img.shields.io/github/v/release/Hermannmayer/xuri-classroom?style=flat&labelColor=303746&color=2563EB&label=Release" alt="Latest Release"></a>&nbsp;
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-303746?style=flat&labelColor=303746&color=0D9488" alt="AGPL-3.0"></a>&nbsp;
  <a href="https://github.com/Hermannmayer/xuri-classroom/stargazers"><img src="https://img.shields.io/github/stars/Hermannmayer/xuri-classroom?style=flat&labelColor=303746&color=D97706&label=Stars" alt="GitHub Stars"></a>&nbsp;
  <a href="https://hermannmayer.github.io/xuri-classroom/modules/ai"><img src="https://img.shields.io/badge/AI%20%26%20MCP-Ready-303746?style=flat&labelColor=303746&color=7C3AED" alt="AI & MCP Ready"></a>
</p>

<p align="center">
  <strong>
    <a href="https://hermannmayer.github.io/xuri-classroom/">在线文档</a>　·　
    <a href="https://exem.1618030.xyz">在线演示</a>　·　
    <a href="#-30-秒快速部署">快速部署</a>　·　
    <a href="#-界面巡览">界面巡览</a>　·　
    <a href="#-核心能力">核心能力</a>　·　
    <a href="#-开源版与-pro-版">开源版与 Pro 版</a>
  </strong>
</p>

<br>

## 🖼️ 界面巡览

<p align="center">
  <a href="docs/screenshots/01-project.png"><img src="docs/screenshots/01-project.png" width="49%" alt="考试与试卷管理"></a>
  <a href="docs/screenshots/03-designer.png"><img src="docs/screenshots/03-designer.png" width="49%" alt="可视化出卷设计器"></a>
</p>
<p align="center">
  <strong>考试与试卷管理</strong>（进度与归属一屏总览）　·　<strong>可视化出卷</strong>（20 种题型拖拽 + 实时预览）
</p>

<p align="center">
  <a href="docs/screenshots/02-answer.png"><img src="docs/screenshots/02-answer.png" width="49%" alt="在线答题"></a>
  <a href="docs/screenshots/04-data.png"><img src="docs/screenshots/04-data.png" width="49%" alt="答卷数据与统计"></a>
</p>
<p align="center">
  <strong>在线答题</strong>（一页一题 / 瀑布流 + 防作弊控制）　·　<strong>答卷数据与统计</strong>（六维筛选 + 批量多格式导出）
</p>

<p align="center">
  <a href="docs/screenshots/05-settings.png"><img src="docs/screenshots/05-settings.png" width="49%" alt="发布设置"></a>
  <a href="docs/screenshots/06-permissions.png"><img src="docs/screenshots/06-permissions.png" width="49%" alt="权限配置"></a>
</p>
<p align="center">
  <strong>发布设置</strong>（显示、考试控制、回收限制集中一页）　·　<strong>权限配置</strong>（权限点 → 角色 → 用户组）
</p>

<br>

## ✨ 核心能力

| 模块 | 核心特性 |
| :--- | :--- |
| **考试与试卷** | 20 种题型可视化拖拽出卷、题库抽题组卷、**一键复制试卷再编辑**；服务端裁决限时 / 切屏超限自动交卷 / 闯关模式 / 随机序；支持「再考一次」并保留完整历次成绩单 |
| **问卷调查** | 匿名 / 登录 / 密码 / 白名单 / IP 与设备限次收集；题目逐题下发；默认不判分，支持按项目开关按需启用计分；内置完成率与选项分布看板 |
| **题库与刷题** | 全题型 Excel / Word 导入（支持行内贴图自动归属）；全局与题库级双层标签；**即时反馈刷题模式** + 懒加载进度续练；答错自动按考试与题库维度归档进错题本，支持「只练本场错题」 |
| **AI 助手与 MCP** | 右下角内置 AI 助手，一句话完成**批改未批试卷、抽题组卷、试卷质检、题库体检、错题重练与公告草稿**；原生支持 **MCP** 接入 Codex / Cursor / VS Code（[详见 AI 模块文档](https://hermannmayer.github.io/xuri-classroom/modules/ai)） |
| **数据与导出** | 班级 / 时间 / 交卷 / 批改 / 分数段 / 姓名六维筛选，一键定位未交名单；支持勾选批量导出 **Excel 明细、成绩单 PDF、答题卷 PDF、答卷长图 PNG、成绩确认单**；手写零依赖 SVG 学情看板 |
| **权限与安全** | `权限点 → 角色 → 用户组 / 用户` 三层模型，支持主组 + 附加组与**账号组有效期**；服务端统一鉴权与数据权限切面；全站动态水印（姓名 + 脱敏手机号）、防复制、导出密码与审计日志 |
| **外观与无障碍** | **2D 可扩展主题系统**（Blueprint 蓝图 / Modern 现代 × 浅色 / 深色）+ **90%～175% 六档全局字号缩放**，兼顾年长学员与大屏投影场景 |

<details>
<summary><strong>展开查看各模块详细功能说明</strong></summary>

- **考试控制与防作弊**：开始/结束时间、最短/最长交卷时长、最大切屏次数（超限自动交卷）、闯关模式（每题限时、到点锁题）、随机题目顺序、排名与成绩单可见性均由服务端裁决；答题页支持题目标记、答题卡跳题、自动暂存与草稿恢复。
- **题库导入与授权**：Excel 一个题型一个 Sheet，另提供「高级配置 (JSON)」列兜底任意复杂题型；Word 支持直接贴图并以 `【矩阵单选】` 等标记识别题型。题库支持按用户组或个人授权，导出需校验导出密码并写入审计日志。
- **多视角首页**：管理员、教师、学员三种视角各自呈现数据首页，覆盖用户构成、开班与在册学员、进行中考试、批改进度、平均分与及格率、近 14 天趋势，单块失败独立降级。
- **内容保护与隐私**：仓库不包含任何业务数据；登录密码采用 RSA 加密传输；导出使用一次性令牌或导出密码（不暴露在 URL 中）；操作日志可追溯导出行为。

</details>

<br>

## 🚀 30 秒快速部署

> 完整部署指南见 **[部署总览](https://hermannmayer.github.io/xuri-classroom/deploy/)**，只想一屏看完可查阅 **[QUICKSTART.md](QUICKSTART.md)**。

| 场景 | 方式 | 一句话说明 |
| :--- | :--- | :--- |
| **已有 Docker（推荐）** | [Docker 部署](https://hermannmayer.github.io/xuri-classroom/deploy/docker) | 一条命令自动建目录、生成随机密钥、拉取镜像并启动服务 |
| **Windows 电脑** | [Windows 便携包](https://hermannmayer.github.io/xuri-classroom/deploy/windows) | 解压后双击 `setup.cmd`，首次向导自动下载 JRE 25 + MySQL 8 并初始化 |
| **Linux 服务器** | [Linux 安装包](https://hermannmayer.github.io/xuri-classroom/deploy/linux) | 解压执行 `sudo bash install.sh --port 8080`，自动注册为 `systemd` 服务 |

### Docker 一键启动

```bash
curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/scripts/deploy/docker-one-line.sh | sudo bash
```

- 默认访问地址：`http://<本机IP>:8080`；默认管理员账号 `admin / 123456`（**首次登录请立即修改**）。
- 脚本支持幂等重跑（保留 `.env` 与数据卷，需 Docker Compose v2）；国内网络拉取缓慢可在 `.env` 中修改 `XURI_IMAGE` 为镜像源后重跑。
- 自定义端口或安装目录：
  ```bash
  curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/scripts/deploy/docker-one-line.sh \
    | sudo APP_PORT=9090 XURI_HOME=/srv/xuri bash
  ```

<details>
<summary><strong>展开查看：手工 Docker / 源码构建 / Windows &amp; Linux 安装步骤</strong></summary>

#### 手工 Docker 启动（不运行脚本）
```bash
mkdir -p /opt/xuri-classroom && cd /opt/xuri-classroom
umask 077
{ echo "DB_PASSWORD=$(openssl rand -hex 16)"; echo "JWT_SECRET=$(openssl rand -base64 48)"; } > .env
curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/docker/compose-online.yaml \
  | docker compose --env-file .env -f - up -d
```

#### 仓库内编排与源码编译
```bash
# 使用预构建镜像（不触发编译）
cp .env.example .env      # 修改 DB_PASSWORD / JWT_SECRET，按需修改 APP_PORT
docker compose up -d

# 从源码自行构建（需 Node 20.19+ / JDK 25，首次约 5–10 分钟）
docker compose -f docker-compose.build.yml up -d --build
```

#### Windows 便携包
1. 从 [Releases](https://github.com/Hermannmayer/xuri-classroom/releases) 下载 `xuri-classroom-<版本>-windows-x64.zip`，解压至可写目录（如 `D:\xuri-classroom`，勿放 `C:\Program Files`）。
2. 双击 `setup.cmd`，向导自动下载校验 JRE 25 与 MySQL 8 并完成初始化。
3. 数据在 `data/`、日志在 `logs/`、停止使用 `stop.cmd`，异常先运行 `doctor.cmd` 自检。

#### Linux 安装包
```bash
tar -xzf xuri-classroom-<版本>-linux-x64.tar.gz
cd xuri-classroom-<版本>-linux-x64
sudo bash install.sh --port 8080 --db-password '改成强密码'   # 无 Java 加 --download-jre；自动建库加 --init-db
```
安装为 `systemd` 服务 `xuri-classroom`，配置位于 `/opt/xuri-classroom/app.env`，卸载执行 `sudo ./uninstall.sh`。

</details>

<details>
<summary><strong>展开查看：版本升级、数据备份与常见问题排查</strong></summary>

#### 版本升级（升级前务必先备份，切勿对已有数据的库执行 <code>init-mysql.sql</code>）
- **Docker 一键升级**（默认拉取最新 Release，自动备份后升级，不删除数据卷）：
  ```bash
  curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/scripts/deploy/docker-one-line-upgrade.sh | sudo bash
  ```
- **Windows / Linux**：停服务并备份数据库与附件目录 → 解压新包覆盖程序目录（保留 `data/`、`config/`、`app.env`）→ 运行 `upgrade.cmd` 或 `sudo bash upgrade.sh`。
- 升级后访问 `/api/system/version` 核对 `version` 与 `schemaStatus`；也可在 **系统设置 → 检查更新** 中开启远端 Release 检查。

#### 数据目录与备份
| 安装方式 | 数据库 | 附件目录 |
| :--- | :--- | :--- |
| Windows 便携包 | `data/mysql/` | `data/files/` |
| Linux 安装包 | MySQL 数据目录 | `/opt/xuri-classroom/files/` |
| Docker | 卷 `xuri-classroom-db-data` | 卷 `xuri-classroom-app-files` |

使用 `mysqldump --single-transaction` 备份数据库并打包附件目录。`init-mysql.sql` 含 `DROP TABLE IF EXISTS`，仅用于空库初始化。

#### 常见问题速查
| 现象 | 排查方式 |
| :--- | :--- |
| 端口 8080 被占用 | 修改 Windows `config/app.env` 的 `PORT`、Linux `--port` 或 Docker `.env` 的 `APP_PORT` |
| 页面白屏 / 404 | 确认 `SK_WEB_SPA_ENABLED=true`，反向代理需整体转发而非仅代理 `/api` |
| 登录报密码错误但密码无误 | 登录接口采用 RSA 加密传输，脚本直发明文会失败；请通过浏览器或先获取 `/api/system` 的 `publicKey` |
| 重启后全员掉线 | 未固定 `SK_JWT_SECRET` 导致每次启动随机生成，在配置中固定即可 |
| 升级后接口 500（`Unknown column`） | 按版本说明执行增量迁移 SQL 后重启 |
| 局域网无法访问 | 检查防火墙入站规则（Windows 防火墙 / Linux `ufw` / `firewall-cmd`） |

更多排查指南见 **[部署常见问题](https://hermannmayer.github.io/xuri-classroom/deploy/faq)** 与 **[升级与迁移](https://hermannmayer.github.io/xuri-classroom/deploy/upgrade)**。

</details>

<br>

## 🧩 开源版与 Pro 版

本项目采用 **Open-Core** 架构：开源版包含完整、可独立部署的考试、问卷、题库、刷题、统计与 AI/MCP 能力，不阉割核心考评流程；Pro 版在开源版之上通过扩展点叠加教务排课与企业交付能力。

| 能力模块 | 开源版（AGPL-3.0） | Pro 商业版 |
| :--- | :---: | :---: |
| 考试 / 问卷 / 20 种题型设计器 / 试卷复制 | ✅ | ✅ |
| 题库管理 / Excel & Word 导入 / 刷题与错题本 | ✅ | ✅ |
| AI 助手（批卷、组卷、质检）与 MCP 协议接入 | ✅ | ✅ |
| 多维统计报表 / 批量多格式导出 / 水印与审计 | ✅ | ✅ |
| RBAC 权限、班级有效期与 2D 双主题系统 | ✅ | ✅ |
| 教务排课与课程表系统（批量排课 2.0、冲突检测、按周复制、学员周课表） | — | ✅ |
| 运行时白标品牌定制（Logo / 站点名称 / 主题热更新） | — | ✅ |
| 离线私有化定制交付与企业级技术支持 | — | ✅ |

<br>

## 🛠️ 技术栈与构建要求

| 层次 | 技术选型 |
| :--- | :--- |
| **前端** | Vite 8 · React 19 · TypeScript · Ant Design 6（发布包内嵌进 JAR，无需额外 Nginx） |
| **后端** | Java 25 · Spring Boot 4.1 · MyBatis-Plus 3.5 · Tomcat（开发端口 `7007`，发布默认 `8080`） |
| **数据库与认证** | MySQL 8 · JWT + HttpOnly Cookie · `@PreAuthorize` + 数据权限切面 |
| **本地构建环境** | **JDK 25**（Gradle Toolchain 强校验）· **Node ≥ 20.19** · **Python ≥ 3.8**（校验与发版脚本） |

> 模块地图与开发者手册见 [docs/README.md](docs/README.md)，本地文档预览：`npm run docs:dev`。

<br>

## 💬 交流与联系

欢迎加入社区交流部署经验、反馈需求，或咨询 Pro 商业版授权与私有化定制交付：

<table>
  <tr>
    <td align="center" width="240">
      <img src="docs/readme/wechat-qr.png" width="180" alt="微信联系方式" /><br />
      <b>作者微信</b><br />
      <sub>扫码添加微信（Pro 商业版 / 企业定制咨询）</sub>
    </td>
    <td align="center" width="240">
      <img src="docs/readme/qq-group-qr.png" width="180" alt="旭日云课堂交流群 QQ 群二维码" /><br />
      <b>旭日云课堂交流群（QQ 群）</b><br />
      <sub>群号：<code>1132931823</code></sub>
    </td>
  </tr>
</table>

- Bug 反馈与功能建议：[GitHub Issues](https://github.com/Hermannmayer/xuri-classroom/issues)

<br>

## 📄 许可与致谢

- 自 `v2.9.5` 起采用 **AGPL-3.0** 协议（此前按 MIT 发布的版本不受追溯），详见 [LICENSE](LICENSE) 与 [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)。
- 部分后端基础代码源自优秀开源项目 [SurveyKing（卷王）](https://github.com/javahuang/SurveyKing)，特此向原作者致谢。

<br>

<p align="center">
  <a href="https://hermannmayer.github.io/xuri-classroom/">完整文档</a>　·　
  <a href="QUICKSTART.md">快速开始</a>　·　
  <a href="https://github.com/Hermannmayer/xuri-classroom/issues/new">报告问题</a>　·　
  <a href="https://github.com/Hermannmayer/xuri-classroom/issues">提出想法</a>
</p>
