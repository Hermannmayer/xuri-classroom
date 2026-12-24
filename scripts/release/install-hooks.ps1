# 启用仓库自带的持久化 Git Hooks（指向 .githooks 目录，随代码更新自动生效）。
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $Root

$HooksDir = Join-Path $Root '.githooks'
if (-not (Test-Path $HooksDir)) { throw "找不到 $HooksDir" }

git config core.hooksPath .githooks

$legacyHooks = @('commit-msg', 'pre-commit', 'pre-push')
foreach ($name in $legacyHooks) {
    $legacy = Join-Path $Root ".git\hooks\$name"
    if (Test-Path $legacy) {
        Remove-Item $legacy -Force
    }
}

Write-Host "已启用 core.hooksPath = .githooks" -ForegroundColor Green
Write-Host "  commit-msg : 校验 Conventional Commits 格式、去掉 AI 署名尾注"
Write-Host "  pre-commit : 开源泄露拦截 + Windows .ps1 BOM 校验 + VERSION 与 client/package.json 同步"
Write-Host "  pre-push   : 按变更路径智能运行前端门禁 / Schema 契约 / 文档检查 / 发版标签校验"
