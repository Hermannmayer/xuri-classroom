# 旭日云课堂 · 本地/NAS 演示站部署与自动重置指南

## 1. 首次启动

在仓库根目录执行：

```bash
docker compose -f scripts/demo/docker-compose.demo.yml up -d
bash scripts/demo/reset-demo.sh
```

默认对外访问端口为 `500`（可通过 `DEMO_APP_PORT` 环境变量覆盖），且已默认启用：
- `XURI_DEMO_MODE=true`（演示站保护模式）
- `XURI_UPDATE_CHECK_ENABLED=false`（关闭在线更新检查）

内置体验账号（密码均为 `123456`）：
- 管理员：`demo_admin`
- 讲师：`demo_teacher`
- 学员：`demo_student`

## 2. 手动一键重置

```bash
bash scripts/demo/reset-demo.sh
```

Windows PowerShell：

```powershell
.\scripts\demo\reset-demo.ps1
```

## 3. 每日凌晨 04:00 自动重置（Linux crontab）

执行 `crontab -e` 添加：

```cron
0 4 * * * cd /path/to/SurveyKing && bash scripts/demo/reset-demo.sh >> /var/log/xuri-demo-reset.log 2>&1
```
