#Requires -RunAsAdministrator
# Windows 卸载脚本：停止并删除 xuri-classroom Windows 服务。
[CmdletBinding()]
param(
    [string]$InstallDir = 'C:\xuri-classroom',
    [string]$ServiceName = 'xuri-classroom',
    [switch]$Purge
)

$ErrorActionPreference = 'Stop'

function Assert-Admin {
    $principal = New-Object Security.Principal.WindowsPrincipal(
        [Security.Principal.WindowsIdentity]::GetCurrent()
    )
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw '请以管理员身份运行 PowerShell。'
    }
}

function Assert-SafePurgeDir {
    param([Parameter(Mandatory = $true)][string]$Path)

    if ([string]::IsNullOrWhiteSpace($Path)) {
        throw '拒绝删除：InstallDir 不能为空。'
    }

    $fullPath = [System.IO.Path]::GetFullPath($Path)
    if (-not [System.IO.Path]::IsPathRooted($fullPath)) {
        throw "拒绝删除非绝对路径：$fullPath"
    }

    $root = [System.IO.Path]::GetPathRoot($fullPath)
    $trimmed = $fullPath.TrimEnd('\', '/')
    $rootTrimmed = $root.TrimEnd('\', '/')
    if ([string]::IsNullOrWhiteSpace($trimmed) -or $trimmed.Equals($rootTrimmed, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "拒绝删除驱动器根目录或网络共享根路径：$fullPath"
    }

    $blocked = New-Object System.Collections.Generic.List[string]
    foreach ($candidate in @(
        $env:SystemRoot,
        $env:ProgramFiles,
        ${env:ProgramFiles(x86)},
        $env:ProgramData,
        $env:USERPROFILE,
        $env:TEMP,
        $env:TMP,
        'C:\Windows',
        'C:\Windows\System32',
        'C:\Program Files',
        'C:\Program Files (x86)',
        'C:\ProgramData',
        'C:\Users',
        'C:\PerfLogs',
        'C:\Recovery',
        'C:\System Volume Information',
        'C:\$Recycle.Bin'
    )) {
        if (-not [string]::IsNullOrWhiteSpace($candidate)) {
            $blocked.Add(([System.IO.Path]::GetFullPath($candidate)).TrimEnd('\', '/'))
        }
    }

    foreach ($dir in $blocked) {
        if ($trimmed.Equals($dir, [System.StringComparison]::OrdinalIgnoreCase)) {
            throw "拒绝删除系统关键目录：$fullPath"
        }
    }

    $sysRoot = if (-not [string]::IsNullOrWhiteSpace($env:SystemRoot)) {
        ([System.IO.Path]::GetFullPath($env:SystemRoot)).TrimEnd('\', '/')
    } else {
        'C:\Windows'
    }
    if ($trimmed.StartsWith("$sysRoot\", [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "拒绝删除 Windows 系统目录内路径：$fullPath"
    }
}

Assert-Admin
if ([string]::IsNullOrWhiteSpace($InstallDir)) {
    throw 'InstallDir 不能为空。'
}
$InstallDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($InstallDir)
if ([string]::IsNullOrWhiteSpace($InstallDir)) {
    throw '无法解析有效的安装目录。'
}

$svc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if ($svc) {
    Write-Host "[INFO] 停止服务：$ServiceName"
    if ($svc.Status -ne 'Stopped') {
        Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue
        try {
            (Get-Service -Name $ServiceName).WaitForStatus('Stopped', [TimeSpan]::FromSeconds(20))
        }
        catch {
            Write-Warning "等待服务停止超时：$ServiceName"
        }
    }

    Write-Host "[INFO] 删除服务：$ServiceName"
    & sc.exe delete $ServiceName | Out-Null
    Start-Sleep -Seconds 1
}
else {
    Write-Host "[INFO] 服务不存在，跳过：$ServiceName"
}


Get-NetFirewallRule -DisplayName "$ServiceName HTTP *" -ErrorAction SilentlyContinue |
    Remove-NetFirewallRule -ErrorAction SilentlyContinue

if ($Purge) {
    Assert-SafePurgeDir -Path $InstallDir
    if (Test-Path -LiteralPath $InstallDir) {
        Write-Host "[INFO] 删除安装目录：$InstallDir"
        Remove-Item -LiteralPath $InstallDir -Recurse -Force
    }
}
else {
    Write-Host "[INFO] 已保留数据目录：$InstallDir"
    Write-Host "[INFO] 如需彻底删除：.\uninstall.ps1 -Purge"
}

Write-Host '[INFO] 卸载完成（数据库数据未删除）'
