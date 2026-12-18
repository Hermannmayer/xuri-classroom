#!/usr/bin/env bash
# 旭日云课堂 · Docker 一键升级
set -euo pipefail

REPO="${XURI_GITHUB_REPO:-Hermannmayer/xuri-classroom}"
VERSION="${VERSION:-latest}"
INSTALL_DIR="${XURI_HOME:-/opt/xuri-classroom}"
API_BASE="${XURI_GITHUB_API_BASE:-https://api.github.com}"
DOWNLOAD_BASE="${XURI_DOWNLOAD_BASE:-https://github.com/${REPO}/releases/download}"

die() { printf '[错误] %s\n' "$*" >&2; exit 1; }
info() { printf '[信息] %s\n' "$*"; }

sha256_file() {
  local target="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$target" | awk '{print tolower($1)}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$target" | awk '{print tolower($1)}'
  else
    die "需要 sha256sum 或 shasum 校验发布包完整性"
  fi
}

[[ ${EUID:-$(id -u)} -eq 0 ]] || die "请用 root 或 sudo 执行"
command -v curl >/dev/null 2>&1 || die "需要 curl，请先安装（apt install curl / dnf install curl）"
command -v tar >/dev/null 2>&1 || die "需要 tar"
command -v sha256sum >/dev/null 2>&1 || command -v shasum >/dev/null 2>&1 || die "需要 sha256sum 或 shasum"
command -v docker >/dev/null 2>&1 || die "未检测到 docker"
docker info >/dev/null 2>&1 || die "docker 守护进程不可用，请先启动 docker"
docker compose version >/dev/null 2>&1 || die "需要 Docker Compose v2（docker compose 子命令）"

if [[ "$VERSION" == "latest" ]]; then
  info "读取最新版本..."
  VERSION="$(curl -fsSL --retry 3 --connect-timeout 15 "$API_BASE/repos/$REPO/releases/latest" \
    | sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"v\{0,1\}\([^"]*\)".*/\1/p' | head -n1)"
  [[ -n "$VERSION" ]] || die "无法读取最新版本；请显式指定 VERSION=<版本号>"
fi

VERSION="${VERSION#v}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+([.-][A-Za-z0-9.]+)?$ ]] || die "VERSION 不合法（需符合 SemVer，如 2.1.0）：$VERSION"
ASSET="xuri-classroom-${VERSION}-docker.tar.gz"
URL="${DOWNLOAD_BASE}/v${VERSION}/${ASSET}"
SUMS_URL="${DOWNLOAD_BASE}/v${VERSION}/SHA256SUMS"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf -- "$TMP_DIR"' EXIT

info "下载：$URL"
curl -fL --retry 3 --connect-timeout 15 --max-time 600 -o "$TMP_DIR/$ASSET" "$URL" \
  || die "下载失败。请确认该版本存在 Docker 发布包：$URL"

info "下载并校验 SHA256SUMS..."
curl -fsSL --retry 3 --connect-timeout 15 --max-time 30 -o "$TMP_DIR/SHA256SUMS" "$SUMS_URL" \
  || die "下载 SHA256SUMS 失败，拒绝执行未校验的升级包：$SUMS_URL"

EXPECTED_SHA="$(awk -v pkg="$ASSET" '{
  fname = $2
  sub(/^\*/, "", fname)
  if (fname == pkg) { print tolower($1); exit }
}' "$TMP_DIR/SHA256SUMS")"
[[ "$EXPECTED_SHA" =~ ^[0-9a-f]{64}$ ]] || die "SHA256SUMS 中未找到 $ASSET 的有效校验和，中止升级。"

ACTUAL_SHA="$(sha256_file "$TMP_DIR/$ASSET")"
[[ "$EXPECTED_SHA" == "$ACTUAL_SHA" ]] \
  || die "SHA256 校验失败（期望 $EXPECTED_SHA，实际 $ACTUAL_SHA），拒绝执行升级包。"
info "SHA256 校验通过"

info "解压发布包..."
tar -xzf "$TMP_DIR/$ASSET" -C "$TMP_DIR"
UPGRADE_SH="$(find "$TMP_DIR" -maxdepth 3 -type f -name upgrade.sh | head -n1)"
[[ -n "$UPGRADE_SH" ]] || die "发布包里找不到 upgrade.sh"
PKG_DIR="$(dirname "$UPGRADE_SH")"

info "安装目录：$INSTALL_DIR"
info "目标版本：$VERSION"
info "开始升级（会先备份数据库、附件和 .env）..."
cd "$PKG_DIR"
bash "$UPGRADE_SH" --dir "$INSTALL_DIR" --yes
