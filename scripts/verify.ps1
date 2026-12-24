# 统一本地验证入口（与 GitHub Actions CI/Release 口径完全一致）。
param(
    [ValidateSet('fast', 'full', 'release')]
    [string]$Mode = 'full'
)

$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $Root

function Ensure-Jdk25 {
    $candidates = @(
        $env:JAVA_HOME,
        (Join-Path $env:LOCALAPPDATA 'jdk25\jdk-25.0.5+8')
    ) | Where-Object { $_ -and (Test-Path (Join-Path $_ 'bin\java.exe')) }

    if ($candidates.Count -gt 0) {
        $jdk = $candidates[0]
        $env:JAVA_HOME = $jdk
        $env:PATH = "$jdk\bin;$env:PATH"
    }
    $ver = & java -version 2>&1 | Select-Object -First 1
    Write-Host "[verify] JDK: $ver" -ForegroundColor Cyan
}

function Run-Step([string]$Name, [scriptblock]$Action) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    Write-Host "`n==> $Name" -ForegroundColor Yellow
    & $Action
    if ($LASTEXITCODE -ne 0) {
        $sw.Stop()
        throw "步骤失败：$Name（耗时 $($sw.Elapsed.TotalSeconds.ToString('F2'))s，exit=$LASTEXITCODE）"
    }
    $sw.Stop()
    Write-Host "<== 通过：$Name（$($sw.Elapsed.TotalSeconds.ToString('F2'))s）" -ForegroundColor Green
}

function Check-Ps1Bom {
    $files = Get-ChildItem -Path (Join-Path $Root 'scripts\release\windows') -Filter '*.ps1' -Recurse -ErrorAction SilentlyContinue
    $bad = @()
    foreach ($f in $files) {
        $bytes = [System.IO.File]::ReadAllBytes($f.FullName)
        if ($bytes.Length -lt 3 -or $bytes[0] -ne 0xEF -or $bytes[1] -ne 0xBB -or $bytes[2] -ne 0xBF) {
            $bad += $f.FullName.Substring($Root.Length + 1)
        }
    }
    if ($bad.Count -gt 0) {
        throw "以下 Windows PowerShell 脚本缺少 UTF-8 BOM：$($bad -join ', ')"
    }
    Write-Host "Windows .ps1 UTF-8 BOM 检查通过（$($files.Count) 个文件）"
}

Ensure-Jdk25

$total = [Diagnostics.Stopwatch]::StartNew()

Run-Step '数据库结构契约检查 (check_schema.py)' { python scripts/release/check_schema.py }
Run-Step 'Windows PowerShell UTF-8 BOM 检查' { Check-Ps1Bom }
$gitBash = 'C:\Program Files\Git\bin\bash.exe'
if (Test-Path $gitBash) {
    Run-Step '开源仓库洁净度检查 (check-open-source-cleanliness.sh)' { & $gitBash scripts/check-open-source-cleanliness.sh }
}

Run-Step '前端统一门禁 (tsc + check:arch + check:i18n + test)' {
    Push-Location (Join-Path $Root 'client')
    try { npm run check } finally { Pop-Location }
}

if ($Mode -in @('full', 'release')) {
    Run-Step '后端全模块测试 (shared/rdbms/api/ai + ArchUnit)' {
        Push-Location (Join-Path $Root 'server')
        try { .\gradlew.bat :shared:test :rdbms:test :api:test :ai:test --no-daemon } finally { Pop-Location }
    }
    Run-Step '文档一致性检查 (docs:check)' { npm run docs:check }
}

if ($Mode -eq 'release') {
    Run-Step '版本一致性检查 (release.py check --tag)' { python scripts/release/release.py check --tag }
    Run-Step '前端生产构建 (client build)' {
        Push-Location (Join-Path $Root 'client')
        try { npm run build } finally { Pop-Location }
    }
}

$total.Stop()
Write-Host "`n[verify] Mode=$Mode 全部通过，总耗时 $($total.Elapsed.TotalSeconds.ToString('F2'))s" -ForegroundColor Green
