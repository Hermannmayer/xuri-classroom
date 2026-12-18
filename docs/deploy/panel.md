---
title: "1Panel / 宝塔面板部署"
description: "通过 1Panel 应用商店 / 本地应用包或宝塔面板 Docker 编排一键部署旭日云课堂"
---

# 1Panel / 宝塔面板部署

- **适用角色**：学校网管、培训机构运维、使用可视化服务器面板的管理员
- **预计耗时**：5 分钟
- **前置条件**：服务器已安装 1Panel 或宝塔面板（启用 Docker），可用内存 ≥ 2 GB（建议 4 GB）

---

## 方式一：1Panel 面板（推荐）

### 1. 通过应用商店安装
打开 1Panel → **应用商店** → 搜索「旭日云课堂」（或 `xuri-classroom`），填写访问端口与管理员/数据库密码，点击安装即可。

> 如果官方商店尚未同步最新版本，可直接通过第三方社区库 `okxlin/appstore` 或下方的「本地应用包」安装。

### 2. 通过本地应用包安装
1. 从 GitHub Release 下载 `xuri-classroom` 1Panel 应用包并解压到服务器：
   ```bash
   /opt/1panel/resource/apps/local/xuri-classroom/
   ```
2. 进入 1Panel → **应用商店** → 点击右上角 **更新应用列表 / 同步本地应用** → 切换到 **本地应用** 分类。
3. 找到「旭日云课堂」点击安装：
   - 应用包已内置独立 `mysql:8.0` 容器与 `init-mysql.sql` 自动建表脚本，无需手工导入 SQL。
   - `scripts/init.sh` 会自动处理上传目录 `./data/files` 的 `10001:10001` 权限。
4. 等待约 30–60 秒启动完成，浏览器打开 `http://<服务器IP>:<端口>`，使用默认账号 `admin / 123456` 登录并**立即修改密码**。

---

## 方式二：宝塔面板（Docker 编排）

1. 在宝塔面板左侧进入 **Docker → Compose → 添加 Compose 项目**。
2. 将仓库根目录的 `docker-compose.yml` 粘贴到编排模板中，并在同目录放入 `.env`（参考仓库 `.env.example`，设置 `DB_PASSWORD` 和 `JWT_SECRET`）及 `init-mysql.sql`。
3. 点击创建并启动，等待 `xuri-classroom` 容器健康检查通过。
4. 如需绑定域名和 HTTPS，在宝塔 **网站 → 反向代理** 将域名反代至 `http://127.0.0.1:8080`。

## 国内服务器拉取镜像加速

若服务器访问 `ghcr.io` 较慢，可将编排中的镜像地址：
```text
ghcr.io/hermannmayer/xuri-classroom:2.12.8
```
替换为国内镜像源（例如 `ghcr.nju.edu.cn/hermannmayer/xuri-classroom:2.12.8`）。
