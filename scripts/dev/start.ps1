# 本地开发环境一键启停脚本：MySQL(3306) + 后端(默认 7007，支持自动增量编译) + 前端 Vite dev
param(
  [int]$Port = 7007,
  [int]$WebPort = 0,
  [switch]$Build,
  [switch]$NoBuild,
  [switch]$NoBrowser,
  [switch]$Stop,
  [switch]$StopMysql
)

$ErrorActionPreference = 'Stop'
$dev = $PSScriptRoot
$root = Split-Path -Parent (Split-Path -Parent $dev)

function Stop-ListeningPort([int]$TargetPort, [string]$Label) {
  $conns = Get-NetTCPConnection -State Listen -LocalPort $TargetPort -ErrorAction SilentlyContinue
  if (-not $conns) { return }
  $pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique
  foreach ($procId in $pids) {
    if ($procId -le 4) { continue }
    Write-Host "[停止] $Label（端口 $TargetPort，PID=$procId）"
    Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
  }
}

if ($Stop -or $StopMysql) {
  Stop-ListeningPort $Port '后端'
  if ($WebPort -gt 0) {
    Stop-ListeningPort $WebPort '前端'
  } else {
    Stop-ListeningPort 80 '前端'
    Stop-ListeningPort 5173 '前端'
  }
  if ($StopMysql) {
    Stop-ListeningPort 3306 'MySQL'
  }
  Write-Host '[完成] 本地开发服务已停止'
  return
}

& "$dev\start-mysql.ps1"

$backendArgs = @{ Port = $Port }
if ($Build) { $backendArgs.Build = $true }
if ($NoBuild) { $backendArgs.NoBuild = $true }
& "$dev\start-backend.ps1" @backendArgs

$client = Join-Path $root 'client'
if (-not (Test-Path $client)) { return }
if (-not (Test-Path (Join-Path $client 'node_modules'))) {
  Write-Host '[前端] 首次启动，安装依赖 npm install ...'
  Push-Location $client
  try {
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw '前端依赖安装失败' }
  } finally {
    Pop-Location
  }
}

$targetWebPort = $WebPort
if ($targetWebPort -le 0) {
  $port80 = Get-NetTCPConnection -State Listen -LocalPort 80 -ErrorAction SilentlyContinue
  if ($port80) {
    $owner = Get-Process -Id $port80[0].OwningProcess -ErrorAction SilentlyContinue
    if ($owner -and $owner.ProcessName -eq 'node') {
      Stop-ListeningPort 80 '旧前端 dev'
      Start-Sleep -Seconds 1
      $targetWebPort = 80
    } else {
      $targetWebPort = 5173
    }
  } else {
    $targetWebPort = 80
  }
} else {
  Stop-ListeningPort $targetWebPort '旧前端 dev'
  Start-Sleep -Seconds 1
}

if ($targetWebPort -ne 80) {
  Stop-ListeningPort $targetWebPort '旧前端 dev'
  Start-Sleep -Seconds 1
}

$viteLog = Join-Path $client 'vite-dev.log'
$viteErr = Join-Path $client 'vite-dev.err.log'
$env:VITE_API_TARGET = "http://127.0.0.1:$Port"

$npmInfo = Get-Command npm.cmd -ErrorAction SilentlyContinue
$npmCmd = if ($npmInfo) { $npmInfo.Source } else { 'npm.cmd' }
$viteArgs = @('run', 'dev', '--', '--port', "$targetWebPort", '--strictPort')

$url = if ($targetWebPort -eq 80) { 'http://localhost' } else { "http://localhost:$targetWebPort" }
Write-Host "[前端] 启动 Vite dev：$url（代理后端 http://127.0.0.1:$Port）"
Start-Process -FilePath $npmCmd `
  -ArgumentList $viteArgs `
  -WorkingDirectory $client `
  -WindowStyle Hidden `
  -RedirectStandardOutput $viteLog `
  -RedirectStandardError $viteErr | Out-Null

$webReady = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Milliseconds 500
  if (Get-NetTCPConnection -State Listen -LocalPort $targetWebPort -ErrorAction SilentlyContinue) {
    $webReady = $true
    break
  }
}

if (-not $webReady) {
  throw "前端在 15 秒内未就绪，请检查日志：$viteErr 与 $viteLog"
}

Write-Host ''
Write-Host '================ 本地开发环境已就绪 ================'
Write-Host "  前端入口 : $url"
Write-Host "  后端接口 : http://127.0.0.1:$Port/api/system/version"
Write-Host "  后端日志 : $root\server\backend.log"
Write-Host "  前端日志 : $viteLog"
Write-Host "  一键停止 : .\scripts\dev\start.ps1 -Stop"
Write-Host '===================================================='

if (-not $NoBrowser) {
  Start-Process $url
}
