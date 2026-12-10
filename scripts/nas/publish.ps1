# 旭日云课堂 · 构建产物发布
# NAS 只作为运行环境：本机构建前端与后端，上传产物并重启服务。
# 用法：
#   .\scripts\nas\publish.ps1                 构建并发布前后端
#   .\scripts\nas\publish.ps1 -SkipBuild      直接发布已有产物
#   .\scripts\nas\publish.ps1 -FrontendOnly   只发布前端
#   .\scripts\nas\publish.ps1 -BackendOnly    只发布后端
#   .\scripts\nas\publish.ps1 -DryRun         只打印将要执行的步骤

[CmdletBinding()]
param(
  [switch]$SkipBuild,
  [switch]$FrontendOnly,
  [switch]$BackendOnly,
  [switch]$DryRun,
  [string]$NasHost = 'Home@192.168.0.2',
  [int]$HealthTimeoutSec = 90
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

if ($FrontendOnly -and $BackendOnly) { throw '-FrontendOnly 与 -BackendOnly 不能同时使用' }
$DoFrontend = -not $BackendOnly
$DoBackend  = -not $FrontendOnly

$RepoRoot      = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Version       = (Get-Content (Join-Path $RepoRoot 'VERSION') -Raw).Trim()
$NasLive       = '/vol2/1000/xuri/live'
$RemoteJar     = "$NasLive/build/app.jar"
$WebDistVolume = 'xuri-live-web-dist'
$AppContainer  = 'xuri-live-app'
$HealthUrl     = 'http://192.168.0.2:201/api/system'
$Stamp         = Get-Date -Format 'yyyyMMdd-HHmmss'

$script:RemoteBak = $null

function Step([string]$Text) { Write-Host ""; Write-Host "==> $Text" -ForegroundColor Cyan }

function Invoke-Nas([string]$Command) {
  if ($DryRun) { Write-Host "DRY ssh $NasHost $Command"; return '' }
  $out = & ssh -o BatchMode=yes -o ConnectTimeout=10 $NasHost $Command 2>&1
  if ($LASTEXITCODE -ne 0) { throw "NAS 命令失败: $Command -- $out" }
  return ($out -join [Environment]::NewLine)
}

function Copy-ToNas([string]$Local, [string]$Remote) {
  if ($DryRun) { Write-Host "DRY scp $Local -> $($NasHost):$Remote"; return }
  & scp -B -o ConnectTimeout=10 $Local ("{0}:{1}" -f $NasHost, $Remote)
  if ($LASTEXITCODE -ne 0) { throw "scp 失败: $Local -> $Remote" }
}

Write-Host "旭日云课堂 发布 v$Version（$NasHost）"
if ($DryRun) { Write-Host 'DRY-RUN：只打印步骤，不执行' }

# ---------- 构建 ----------
if (-not $SkipBuild) {
  if ($DoFrontend) {
    Step '构建前端（vite build）'
    Push-Location (Join-Path $RepoRoot 'client')
    try {
      if (-not (Test-Path 'node_modules')) {
        & npm ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'npm ci 失败' }
      }
      & npm run build
      if ($LASTEXITCODE -ne 0) { throw '前端构建失败' }
    } finally { Pop-Location }
  }
  if ($DoBackend) {
    Step '构建后端（gradlew :api:bootJar）'
    $jdk = Join-Path $env:LOCALAPPDATA 'jdk25\jdk-25.0.5+8'
    if (Test-Path $jdk) {
      $env:JAVA_HOME = $jdk
      $env:PATH = "$jdk\bin;$env:PATH"
    }
    Push-Location (Join-Path $RepoRoot 'server')
    try {
      & .\gradlew.bat :api:bootJar -x test --no-daemon --console=plain
      if ($LASTEXITCODE -ne 0) { throw '后端构建失败' }
    } finally { Pop-Location }
  }
}

# ---------- 产物定位 ----------
$Jar = $null
if ($DoBackend) {
  Step '定位后端产物'
  $libs = Join-Path $RepoRoot 'server\api\build\libs'
  $Jar = Get-ChildItem $libs -Filter '*.jar' -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -notmatch '-plain' } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if (-not $Jar) { throw "找不到 $libs\*.jar（先去掉 -SkipBuild 构建一次）" }
  Write-Host "  jar: $($Jar.FullName)"
}

$Dist = Join-Path $RepoRoot 'client\dist'
if ($DoFrontend) {
  if (-not (Test-Path (Join-Path $Dist 'index.html'))) { throw '找不到 client\dist\index.html（先构建前端）' }
  Write-Host "  dist: $Dist"
}

# ---------- 发布后端 ----------
if ($DoBackend) {
  Step '备份旧 jar'
  $script:RemoteBak = "$RemoteJar.bak-$Stamp"
  Invoke-Nas "cp -a $RemoteJar $script:RemoteBak" | Out-Null
  Write-Host "  备份: $($script:RemoteBak)"

  Step '上传后端 jar'
  Copy-ToNas $Jar.FullName $RemoteJar
  Write-Host "  已上传 $([math]::Round($Jar.Length / 1MB, 1)) MB"

  Step '重启后端容器'
  Invoke-Nas "docker restart $AppContainer" | Out-Null
}

# ---------- 发布前端 ----------
if ($DoFrontend) {
  Step '打包并上传前端'
  $Tgz = Join-Path $env:TEMP "xuri-dist-$Stamp.tgz"
  & tar -czf $Tgz -C $Dist .
  if ($LASTEXITCODE -ne 0) { throw '前端打包失败' }
  Copy-ToNas $Tgz '/tmp/xuri-dist.tgz'
  Remove-Item $Tgz -Force -ErrorAction SilentlyContinue

  Step '替换 nginx 静态资源'
  Invoke-Nas "docker run --rm -v $($WebDistVolume):/www -v /tmp:/src:ro nginx:1.27-alpine sh -c 'rm -rf /www/* && tar xzf /src/xuri-dist.tgz -C /www' && rm -f /tmp/xuri-dist.tgz" | Out-Null
}

# ---------- 健康检查 ----------
Step '健康检查'
if ($DryRun) { Write-Host '  DRY-RUN：跳过健康检查'; exit 0 }
$deadline = (Get-Date).AddSeconds($HealthTimeoutSec)
$ok = $false
while ((Get-Date) -lt $deadline) {
  try {
    $resp = Invoke-WebRequest -Uri $HealthUrl -UseBasicParsing -TimeoutSec 5
    if ($resp.StatusCode -eq 200) { $ok = $true; break }
  } catch {
    Start-Sleep -Seconds 2
  }
}

if ($ok) {
  Write-Host "  线上已就绪" -ForegroundColor Green
  Write-Host "  内网入口：http://192.168.0.2:201"
  Write-Host "  发布完成 v$Version（$Stamp）"
} else {
  if ($DoBackend -and $script:RemoteBak) {
    Write-Host "健康检查未通过，回滚后端 jar：$($script:RemoteBak)" -ForegroundColor Yellow
    Invoke-Nas "cp -a $script:RemoteBak $RemoteJar && docker restart $AppContainer" | Out-Null
  }
  throw "健康检查未通过（$HealthUrl）"
}
