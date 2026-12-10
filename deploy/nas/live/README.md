# live 环境（学校正在用的那一套）

> 现状：**已上线**。201 端口是它，Lucky 反代在 200 上转发过来。
> 旧的 `surveyking` 容器已删除，H2 数据保留在 `<legacy-data-root>` 用于回滚。

## 结构

运行目录 `<data-root>/live`：`build/app.jar`、`mysql/`、`files/`、`logs/`、`conf/`（nginx.conf、backup-live.sh）、`.env`。

| 容器 | 作用 | 端口 |
|---|---|---|
| `xuri-live-db` | MySQL 8，数据在 `<data-root>/live/mysql` | 内网 3306 |
| `xuri-live-app` | Spring Boot 后端，跑 bind mount 进来的 `app.jar` | 内网 7007 |
| `xuri-live-web` | nginx，托管前端产物 + 反代 `/api` | **201**（+1201 调试） |
| `xuri-live-backup` | 每 6 小时备份数据库与附件 | — |

**NAS 上没有源码、没有 git 仓库、没有 gradle/node**。代码只在本机仓库；发布 = 本机构建 → `scripts/nas/publish.ps1` 上传 → 重启容器。

## 本机（Windows 开发机）需要什么

| 需要 | 说明 |
|---|---|
| PowerShell | 跑 `publish.ps1` |
| SSH 免密 | `ssh Home@<NAS>` 能直接进（脚本所有远端操作都靠它） |
| **JDK 25** | 本机构建后端用（`%LOCALAPPDATA%\jdk25`） |
| Node 20+ | 本机构建前端用 |
| Python 3 + cryptography | 跑冒烟测试用；缺了会拒绝（`pip install cryptography`） |
| Docker | **本机不需要** |

## 发布

```powershell
# 在 Windows 仓库根目录
.\scripts\nas\publish.ps1
.\scripts\nas\publish.ps1 -FrontendOnly
.\scripts\nas\publish.ps1 -BackendOnly
.\scripts\nas\publish.ps1 -SkipBuild
```

脚本流程：本机构建 → NAS 上备份旧 jar → scp 上传 jar 与前端 tar → 替换 `xuri-live-web-dist` 卷内容 → `docker restart xuri-live-app` → 健康检查；失败自动回滚旧 jar。

## 运行时镜像（验证码依赖，改了才需要重建）

`xuri-runtime:25` 是 `Dockerfile.runtime` 构建的 JRE 底座。2026-11 起它必须带
`libgcc`（以及 fontconfig/freetype/ttf-dejavu）：anji-captcha 的滑块图用 Java AWT 绘制，
Alpine 的 temurin JRE 缺 `libgcc_s.so.1` 时 `/captcha/get` 会返回 500。

重建镜像需要在本机或 NAS 上一次性 `docker build -f Dockerfile.runtime -t xuri-runtime:25 .`，
然后 `docker rm -f xuri-live-app` 并用新镜像重新 `docker run`。只改 `app.jar` 不需要重建镜像。

## 回滚

- 后端：`cp -a <data-root>/live/build/app.jar.bak-<时间戳> <data-root>/live/build/app.jar && docker restart xuri-live-app`
- 前端：重新发布旧版本前端
- 整体退回旧系统：H2 数据在 `<legacy-data-root>`，用 `surveyking/surveyking:latest` 镜像重新跑

## 已知约束

- **JAVA_TOOL_OPTIONS 是 `-Xmx768m`**：这台机器只有 6.8GB 可用内存，别再往上调。
- **DB 连接串带 `useSSL=false`**：这是 JDK 8 时代定下的默认，现在跑在 Java 25 + connector 9.x 上，要开加密需另配证书。
- 容器全部由 `docker run` 直管，NAS 上没有 compose 文件；改配置改 `<data-root>/live/conf/` 后重启对应容器。
