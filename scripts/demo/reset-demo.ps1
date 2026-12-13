$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
$ComposeFile = Join-Path $ScriptDir "docker-compose.demo.yml"

$DbName = if ($env:DEMO_DB_NAME) { $env:DEMO_DB_NAME } else { "surveyking_demo" }
$DbRootPass = if ($env:DEMO_DB_ROOT_PASSWORD) { $env:DEMO_DB_ROOT_PASSWORD } else { "xuri_demo_root" }
$AppPort = if ($env:DEMO_APP_PORT) { $env:DEMO_APP_PORT } else { "500" }

Write-Host "[1/5] 停止演示应用容器..."
docker compose -f $ComposeFile stop demo-app

Write-Host "[2/5] 确保演示数据库容器运行..."
docker compose -f $ComposeFile up -d demo-db
while ($true) {
    docker exec xuri-demo-db mysqladmin ping -h localhost -u root "-p$DbRootPass" --silent 2>$null
    if ($LASTEXITCODE -eq 0) { break }
    Start-Sleep -Seconds 2
}

Write-Host "[3/5] 重建演示库并导入 init-mysql.sql + 迁移 + seed_demo.sql..."
docker exec -i xuri-demo-db mysql -u root "-p$DbRootPass" -e "DROP DATABASE IF EXISTS ``$DbName``; CREATE DATABASE ``$DbName`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
Get-Content -Raw -Encoding UTF8 (Join-Path $RepoRoot "server\rdbms\src\main\resources\scripts\init-mysql.sql") | docker exec -i xuri-demo-db mysql -u root "-p$DbRootPass" $DbName
Get-ChildItem (Join-Path $RepoRoot "server\rdbms\src\main\resources\db\migration\V*.sql") | Sort-Object Name | ForEach-Object {
    Get-Content -Raw -Encoding UTF8 $_.FullName | docker exec -i xuri-demo-db mysql -u root "-p$DbRootPass" $DbName
}
Get-Content -Raw -Encoding UTF8 (Join-Path $ScriptDir "seed_demo.sql") | docker exec -i xuri-demo-db mysql -u root "-p$DbRootPass" $DbName

Write-Host "[4/5] 清空演示附件目录并重启演示应用..."
docker compose -f $ComposeFile run --rm --no-deps --entrypoint sh demo-app -c "rm -rf /app/files/*"
docker compose -f $ComposeFile up -d demo-app

Write-Host "[5/5] 轮询健康检查 (http://127.0.0.1:$AppPort/api/system)..."
for ($i = 0; $i -lt 30; $i++) {
    try {
        $resp = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$AppPort/api/system" -TimeoutSec 2
        if ($resp.StatusCode -eq 200) {
            Write-Host "演示站重置完成，服务已就绪: http://127.0.0.1:$AppPort"
            exit 0
        }
    } catch {}
    Start-Sleep -Seconds 2
}
Write-Error "健康检查超时，请检查容器日志: docker logs xuri-demo-app"
exit 1
