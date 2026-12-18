# Windows 备份脚本：备份 MySQL 全库、files 上传目录和脱敏后的 app.env。
[CmdletBinding()]
param(
    [string]$InstallDir = 'C:\xuri-classroom',
    [string]$OutputDir = '.\backups',
    [ValidateRange(1, 3650)]
    [int]$Retention = 7,
    [string]$MysqlDumpPath = 'mysqldump.exe',
    [string]$MysqlPath = 'mysql.exe'
)

$ErrorActionPreference = 'Stop'

function Write-Utf8NoBom {
    param([string]$Path, [string]$Text)
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, $Text, $utf8)
}

function Read-EnvMap {
    param([string]$Path)
    $map = @{}
    foreach ($line in Get-Content -LiteralPath $Path) {
        if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
            $map[$matches[1]] = $matches[2].Trim()
        }
    }
    return $map
}

function Resolve-Exe {
    param([string]$PathOrName, [string]$DisplayName)
    if ($PathOrName -match '[\\/]') {
        if (-not (Test-Path -LiteralPath $PathOrName -PathType Leaf)) {
            throw "$DisplayName 不存在：$PathOrName"
        }
        return (Resolve-Path -LiteralPath $PathOrName).Path
    }
    $cmd = Get-Command $PathOrName -ErrorAction SilentlyContinue
    if (-not $cmd) {
        throw "找不到 $DisplayName（$PathOrName），请安装 MySQL 客户端或传入完整路径。"
    }
    return $cmd.Source
}

$InstallDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($InstallDir)
$OutputDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDir)
$EnvFile = Join-Path $InstallDir 'app.env'
$FilesDir = Join-Path $InstallDir 'files'

if (-not (Test-Path -LiteralPath $EnvFile -PathType Leaf)) {
    throw "找不到配置文件：$EnvFile"
}
$cfg = Read-EnvMap -Path $EnvFile
foreach ($key in @('DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER')) {
    if (-not $cfg[$key]) {
        throw "app.env 缺少 $key"
    }
}

New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
$Timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$ArchivePath = Join-Path $OutputDir "backup_$Timestamp.zip"
$TempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("xuri_backup_" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $TempDir -Force | Out-Null

$dumpExe = Resolve-Exe -PathOrName $MysqlDumpPath -DisplayName 'mysqldump'

try {
    Write-Host "[INFO] 导出数据库 $($cfg['DB_NAME']) ..."
    $dumpFile = Join-Path $TempDir 'db.sql'
    $mysqlCfg = Join-Path ([System.IO.Path]::GetTempPath()) ("xuri_mycnf_" + [Guid]::NewGuid().ToString('N') + '.cnf')
    Write-Utf8NoBom -Path $mysqlCfg -Text "[client]`r`nhost=$($cfg['DB_HOST'])`r`nport=$($cfg['DB_PORT'])`r`nuser=$($cfg['DB_USER'])`r`npassword=$($cfg['DB_PASSWORD'])`r`n"
    $dumpArgs = @(
        "--defaults-extra-file=$mysqlCfg",
        '--single-transaction',
        '--routines',
        '--events',
        '--triggers',
        '--databases', $cfg['DB_NAME'],
        "--result-file=$dumpFile"
    )
    & $dumpExe @dumpArgs
    if ($LASTEXITCODE -ne 0) {
        throw "mysqldump 失败，exit=$LASTEXITCODE"
    }

    Write-Host '[INFO] 打包 files 上传目录 ...'
    $filesZip = Join-Path $TempDir 'files.zip'
    if (Test-Path -LiteralPath $FilesDir -PathType Container) {
        Compress-Archive -Path $FilesDir -DestinationPath $filesZip -CompressionLevel Optimal -Force
    }
    else {
        Write-Utf8NoBom -Path (Join-Path $TempDir 'files.missing') -Text "files directory not found: $FilesDir`r`n"
    }

    Write-Host '[INFO] 生成脱敏 app.env ...'
    $maskedLines = Get-Content -LiteralPath $EnvFile | ForEach-Object {
        $_ -replace '^(\s*(?:DB_PASSWORD|MYSQL_ROOT_PASSWORD|REDIS_PASSWORD|JWT_SECRET|SK_JWT_SECRET|SK_CRYPTO_KEY|CRYPTO_KEY|AI_API_KEY|API_KEY)\s*=).*$', '$1***'
    }
    $maskedText = @(
        '# app.env backup (DB_PASSWORD masked; do not restore this file directly)'
        '# 恢复数据库/文件时使用线上 app.env 的连接信息。'
    ) + $maskedLines
    Write-Utf8NoBom -Path (Join-Path $TempDir 'app.env') -Text (($maskedText -join [Environment]::NewLine) + [Environment]::NewLine)

    $manifest = @(
        "created=$Timestamp",
        "database=$($cfg['DB_NAME'])",
        "db_host=$($cfg['DB_HOST'])",
        'contents=db.sql, files.zip (if exists), app.env (password masked), manifest.txt',
        'restore=restore.ps1 / restore.sh（恢复前先停服务）'
    )
    Write-Utf8NoBom -Path (Join-Path $TempDir 'manifest.txt') -Text (($manifest -join [Environment]::NewLine) + [Environment]::NewLine)

    Compress-Archive -Path (Join-Path $TempDir '*') -DestinationPath $ArchivePath -CompressionLevel Optimal -Force
    if (-not (Test-Path -LiteralPath $ArchivePath)) {
        throw "备份归档创建失败：$ArchivePath"
    }

    $old = Get-ChildItem -LiteralPath $OutputDir -Filter 'backup_*.zip' -File |
        Sort-Object LastWriteTime -Descending |
        Select-Object -Skip $Retention
    foreach ($item in $old) {
        Remove-Item -LiteralPath $item.FullName -Force
        Write-Host "[INFO] 清理旧备份：$($item.Name)"
    }

    $sizeMb = [Math]::Round((Get-Item -LiteralPath $ArchivePath).Length / 1MB, 2)
    Write-Host "[INFO] 备份完成：$ArchivePath（$sizeMb MB），保留 $Retention 份"
}
finally {
    if ($mysqlCfg) { Remove-Item -LiteralPath $mysqlCfg -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $TempDir -Recurse -Force -ErrorAction SilentlyContinue
}
