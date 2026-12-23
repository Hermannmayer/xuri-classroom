# 本地开发启动后端（自动探测 JDK 25，按需增量编译 bootJar，等待 /api/system/version 就绪）
param(
  [int]$Port = 7007,
  [switch]$Build,
  [switch]$NoBuild
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

function Resolve-JavaHome {
  $candidates = @()
  if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }
  foreach ($name in @('jdk25', 'jdk21', 'jdk17')) {
    $base = Join-Path $env:LOCALAPPDATA $name
    if (Test-Path $base) {
      $candidates += (Get-ChildItem $base -Directory -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName)
    }
  }
  foreach ($homeDir in $candidates) {
    $exe = Join-Path $homeDir 'bin\java.exe'
    if (-not (Test-Path $exe)) { continue }
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
      $first = (& $exe -version 2>&1 | Select-Object -First 1)
    } finally {
      $ErrorActionPreference = $prevPref
    }
    if ("$first" -match '"(\d+)' -and [int]$Matches[1] -ge 25) { return $homeDir }
  }
  return $null
}

function Test-BackendNeedsBuild([string]$JarPath) {
  if (-not $JarPath -or -not (Test-Path $JarPath)) { return $true }
  $jarTime = (Get-Item $JarPath).LastWriteTimeUtc
  $watchRoots = @(
    (Join-Path $root 'VERSION'),
    (Join-Path $root 'server\build.gradle'),
    (Join-Path $root 'server\api\src'),
    (Join-Path $root 'server\rdbms\src'),
    (Join-Path $root 'server\shared\src'),
    (Join-Path $root 'server\ai\src')
  )
  foreach ($target in $watchRoots) {
    if (-not (Test-Path $target)) { continue }
    $item = Get-Item $target
    if (-not $item.PSIsContainer) {
      if ($item.LastWriteTimeUtc -gt $jarTime) { return $true }
      continue
    }
    $newer = Get-ChildItem $target -Recurse -File -ErrorAction SilentlyContinue |
      Where-Object { $_.LastWriteTimeUtc -gt $jarTime } |
      Select-Object -First 1
    if ($newer) { return $true }
  }
  return $false
}

$javaHome = Resolve-JavaHome
if (-not $javaHome) { throw '找不到 JDK 25，请安装 JDK 25 或配置 JAVA_HOME' }
$java = Join-Path $javaHome 'bin\java.exe'

$jarDir = Join-Path $root 'server\api\build\libs'
$jar = Get-ChildItem "$jarDir\xuri-classroom-*.jar" -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1 -ExpandProperty FullName

$shouldBuild = $Build.IsPresent -or ((-not $NoBuild.IsPresent) -and (Test-BackendNeedsBuild $jar))
if ($shouldBuild) {
  Write-Host '[后端] 检测到源码变更或缺少 jar，正在构建 :api:bootJar ...'
  $env:JAVA_HOME = $javaHome
  $env:PATH = "$javaHome\bin;$env:PATH"
  Push-Location (Join-Path $root 'server')
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & .\gradlew.bat :api:bootJar -x test --console=plain
    $gradleExit = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevPref
    Pop-Location
  }
  if ($gradleExit -ne 0) { throw "后端构建失败（退出码 $gradleExit）" }
  $jar = Get-ChildItem "$jarDir\xuri-classroom-*.jar" -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1 -ExpandProperty FullName
}

if (-not $jar) { throw '找不到后端 jar，请先运行 server\gradlew.bat :api:bootJar -x test' }

$busy = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue
if ($busy) {
  $oldPid = $busy[0].OwningProcess
  Write-Host "[后端] 停止占用 $Port 端口的旧进程 PID=$oldPid"
  Stop-Process -Id $oldPid -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
}

$logDir = Join-Path $root 'server'
$outLog = Join-Path $logDir 'backend.log'
$errLog = Join-Path $logDir 'backend.err.log'

Write-Host "[后端] 启动 http://127.0.0.1:$Port （日志：$outLog）"
Start-Process -FilePath $java `
  -ArgumentList @('-jar', "`"$jar`"", "--server.port=$Port") `
  -WorkingDirectory $logDir `
  -WindowStyle Hidden `
  -RedirectStandardOutput $outLog `
  -RedirectStandardError $errLog | Out-Null

for ($i = 0; $i -lt 90; $i++) {
  Start-Sleep -Seconds 1
  try {
    $resp = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/system/version" -TimeoutSec 2 -ErrorAction Stop
    $payload = if ($resp.PSObject.Properties['data'] -and $resp.data) { $resp.data } else { $resp }
    if ($payload.version -and $payload.schemaStatus) {
      Write-Host "[后端] 已就绪：version=$($payload.version) schemaStatus=$($payload.schemaStatus)"
      return
    }
  } catch {
  }
}

throw "后端在 90 秒内未就绪，请检查日志：$errLog 与 $outLog"
