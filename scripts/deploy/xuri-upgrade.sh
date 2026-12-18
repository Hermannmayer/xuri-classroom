#!/usr/bin/env bash
# 旭日云课堂 · Docker 一条命令升级（引导器）


# 4. 校验 SHA256（下载 SHA256SUMS 比对）
set -uo pipefail

INSTALL_DIR="${XURI_HOME:-/opt/xuri-classroom}"
REPO="${XURI_REPO:-Hermannmayer/xuri-classroom}"
API_BASE="${XURI_GITHUB_API:-https://api.github.com}"
DOWNLOAD_BASE="${XURI_DOWNLOAD_BASE:-https://github.com}"
TARGET_VERSION=""
PKG_PATH=""
ROLLBACK_DIR=""
BACKUP_KEEP="${XURI_BACKUP_KEEP:-5}"
DRY_RUN=0
ASSUME_YES=0
WORKDIR=""


if [[ ! -t 0 ]]; then ASSUME_YES=1; fi

c_red=$'\033[31m'; c_grn=$'\033[32m'; c_ylw=$'\033[33m'; c_cya=$'\033[36m'; c_rst=$'\033[0m'
say()  { printf '%s[升级]%s %s\n' "$c_cya" "$c_rst" "$*"; }
ok()   { printf '%s[完成]%s %s\n' "$c_grn" "$c_rst" "$*"; }
warn() { printf '%s[警告]%s %s\n' "$c_ylw" "$c_rst" "$*" >&2; }
die()  { printf '%s[中止]%s %s\n' "$c_red" "$c_rst" "$*" >&2; exit "${2:-1}"; }

usage() { sed -n '2,34p' "$0" | sed 's/^# \{0,1\}//'; }

cleanup() {
  if [[ -n "$WORKDIR" && -d "$WORKDIR" ]]; then rm -rf -- "$WORKDIR"; fi
}
trap cleanup EXIT

env_get() {
  local file="$1" key="$2" value
  value=$(KEY="$key" awk -F= 'BEGIN{k=ENVIRON["KEY"]} $1==k{sub(/^[^=]*=/,"");print;exit}' "$file" 2>/dev/null || true)
  value=${value%$'\r'}
  case "$value" in \'*\') value=${value#\'}; value=${value%\'} ;; \"*\") value=${value#\"}; value=${value%\"} ;; esac
  printf '%s' "$value"
}

sha256_file() {
  local target="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$target" | awk '{print tolower($1)}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$target" | awk '{print tolower($1)}'
  else
    die "缺少 sha256sum 或 shasum 命令，无法校验发布包完整性"
  fi
}

prune_old_backups() {
  local bdir="$1"
  [[ -d "$bdir" ]] || return 0
  [[ "$BACKUP_KEEP" =~ ^[0-9]+$ ]] || return 0
  local -a old_dirs=()
  local idx=0 line path
  while IFS= read -r -d '' line; do
    path="${line#* }"
    idx=$((idx + 1))
    if (( idx > BACKUP_KEEP )); then
      old_dirs+=("$path")
    fi
  done < <(find "$bdir" -maxdepth 1 -mindepth 1 -type d -name 'upgrade-*' -printf '%T@ %p\0' 2>/dev/null | sort -z -rn)
  for path in "${old_dirs[@]}"; do
    [[ -n "$path" ]] && rm -rf -- "$path" || true
  done
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dir) INSTALL_DIR="$2"; shift 2 ;;
    --version) TARGET_VERSION="${2#v}"; shift 2 ;;
    --from) PKG_PATH="$2"; shift 2 ;;
    --rollback) ROLLBACK_DIR="$2"; shift 2 ;;
    --whatif|--dry-run) DRY_RUN=1; shift ;;
    --yes|-y) ASSUME_YES=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "未知参数：$1（用 --help 查看用法）" ;;
  esac
done

# ---------- 前置检查
need() { command -v "$1" >/dev/null 2>&1 || die "缺少命令：$1（请先安装）"; }
need tar
if [[ -z "$PKG_PATH" && -z "$ROLLBACK_DIR" ]]; then
  need curl
  if ! command -v sha256sum >/dev/null 2>&1 && ! command -v shasum >/dev/null 2>&1; then
    die "缺少命令：sha256sum（或 shasum），无法校验安装包 SHA256"
  fi
fi

[[ $EUID -eq 0 ]] || die "请用 root 或 sudo 执行"
[[ -d "$INSTALL_DIR" ]] || die "找不到安装目录：$INSTALL_DIR（用 --dir 指定；全新部署请按 README 用 docker compose）"
[[ -f "$INSTALL_DIR/docker-compose.release.yml" && -f "$INSTALL_DIR/.env" ]] || {
  cat >&2 <<EOF
${c_ylw}$INSTALL_DIR 看起来不是 Docker 部署目录。${c_rst}
  全新部署请按发布包 README 的步骤：docker compose --env-file .env -f docker-compose.release.yml up -d
  已安装在别处请加：--dir <安装目录>
EOF
  exit 2
}
command -v docker >/dev/null 2>&1 || die "找不到 docker 命令"
docker info >/dev/null 2>&1 || die "docker 守护进程不可用（用 sudo）"

CURRENT_VERSION="$(env_get "$INSTALL_DIR/.env" VERSION)"
say "安装目录：$INSTALL_DIR"

if [[ -n "$ROLLBACK_DIR" ]]; then
  [[ -d "$ROLLBACK_DIR" ]] || die "找不到回滚备份目录：$ROLLBACK_DIR"
  if [[ ! -f "$ROLLBACK_DIR/.env" && ! -f "$ROLLBACK_DIR/app.env" \
     && ! -f "$ROLLBACK_DIR/docker-compose.release.yml" \
     && ! -f "$ROLLBACK_DIR/init-mysql.sql" && ! -f "$ROLLBACK_DIR/VERSION" \
     && ! -f "$ROLLBACK_DIR/db.sql.gz" && ! -f "$ROLLBACK_DIR/db.sql" \
     && ! -f "$ROLLBACK_DIR/files.tar.gz" ]]; then
    die "回滚目录缺少可恢复的备份文件：$ROLLBACK_DIR"
  fi

  say "执行回滚：$ROLLBACK_DIR → $INSTALL_DIR"
  (cd "$INSTALL_DIR" && docker compose --env-file .env -f docker-compose.release.yml stop app) >/dev/null 2>&1 || true

  if [[ -f "$ROLLBACK_DIR/.env" ]]; then
    cp -p "$ROLLBACK_DIR/.env" "$INSTALL_DIR/.env"
    chmod 600 "$INSTALL_DIR/.env"
  elif [[ -f "$ROLLBACK_DIR/app.env" ]]; then
    cp -p "$ROLLBACK_DIR/app.env" "$INSTALL_DIR/.env"
    chmod 600 "$INSTALL_DIR/.env"
  fi
  if [[ -f "$ROLLBACK_DIR/docker-compose.release.yml" ]]; then
    cp -p "$ROLLBACK_DIR/docker-compose.release.yml" "$INSTALL_DIR/docker-compose.release.yml"
  fi
  if [[ -f "$ROLLBACK_DIR/init-mysql.sql" ]]; then
    cp -p "$ROLLBACK_DIR/init-mysql.sql" "$INSTALL_DIR/init-mysql.sql"
  fi
  if [[ -f "$ROLLBACK_DIR/VERSION" ]]; then
    cp -p "$ROLLBACK_DIR/VERSION" "$INSTALL_DIR/VERSION"
  fi

  if [[ -f "$ROLLBACK_DIR/db.sql.gz" || -f "$ROLLBACK_DIR/db.sql" ]]; then
    say "恢复数据库备份…"
    (cd "$INSTALL_DIR" && docker compose --env-file .env -f docker-compose.release.yml up -d db) || die "启动数据库容器失败"
    if [[ -f "$ROLLBACK_DIR/db.sql.gz" ]]; then
      gzip -dc "$ROLLBACK_DIR/db.sql.gz" \
        | (cd "$INSTALL_DIR" && docker compose --env-file .env -f docker-compose.release.yml exec -T db sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE"') \
        || die "恢复数据库（db.sql.gz）失败"
    else
      (cd "$INSTALL_DIR" && docker compose --env-file .env -f docker-compose.release.yml exec -T db sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE"') \
        < "$ROLLBACK_DIR/db.sql" \
        || die "恢复数据库（db.sql）失败"
    fi
  fi

  if [[ -f "$ROLLBACK_DIR/files.tar.gz" ]]; then
    if docker volume inspect xuri-classroom-app-files >/dev/null 2>&1; then
      say "恢复附件卷（xuri-classroom-app-files）…"
      docker run --rm -v xuri-classroom-app-files:/files -v "$ROLLBACK_DIR":/backup:ro mysql:8.0 \
        sh -c 'find /files -mindepth 1 -delete && tar xzf /backup/files.tar.gz -C /files && chown -R 1000:1000 /files' \
        || die "恢复附件卷失败"
    else
      warn "未找到附件卷 xuri-classroom-app-files，跳过附件恢复"
    fi
  fi

  rolled_version="$(env_get "$INSTALL_DIR/.env" VERSION)"
  app_repo="$(env_get "$INSTALL_DIR/.env" XURI_IMAGE)"
  app_repo="${app_repo:-ghcr.io/hermannmayer/xuri-classroom}"
  if [[ -n "$rolled_version" ]] && ! docker image inspect "$app_repo:$rolled_version" >/dev/null 2>&1; then
    if docker image inspect "$app_repo:previous" >/dev/null 2>&1; then
      docker tag "$app_repo:previous" "$app_repo:$rolled_version" || warn "恢复旧镜像标签失败"
    fi
  fi

  (cd "$INSTALL_DIR" && docker compose --env-file .env -f docker-compose.release.yml up -d) || die "回滚重启失败"
  ok "已从 $ROLLBACK_DIR 回滚并重启服务"
  exit 0
fi

say "当前版本：${CURRENT_VERSION:-未知（.env 里没有 VERSION）}"


if [[ -z "$TARGET_VERSION" && -n "$PKG_PATH" ]]; then

  base="$(basename "$PKG_PATH")"
  if [[ "$base" =~ xuri-classroom-([0-9]+\.[0-9]+\.[0-9]+([.-][A-Za-z0-9.]+)?)-docker\.tar\.gz ]]; then
    TARGET_VERSION="${BASH_REMATCH[1]}"
  else
    entry="$(tar -tzf "$PKG_PATH" 2>/dev/null | grep -E '/VERSION$' | head -n1 || true)"
    if [[ -n "$entry" ]]; then
      TARGET_VERSION="$(tar -xzOf "$PKG_PATH" "$entry" 2>/dev/null | tr -d ' \r\n' | head -n1 || true)"
    fi
  fi
  [[ -n "$TARGET_VERSION" ]] || die "无法从本地包确定版本：$PKG_PATH（包内缺 VERSION，且文件名不含版本号）"
fi
if [[ -z "$TARGET_VERSION" ]]; then
  say "查询 GitHub 最新 Release…"
  latest_json="$(curl -fsSL --max-time 10 -H 'Accept: application/vnd.github+json' -H 'User-Agent: xuri-upgrade' \
    "$API_BASE/repos/$REPO/releases/latest" 2>/dev/null || true)"
  if [[ -n "$latest_json" ]]; then
    TARGET_VERSION="$(printf '%s' "$latest_json" | grep -o '"tag_name"[[:space:]]*:[[:space:]]*"[^"]*"' | head -n1 | sed 's/.*"\([^"]*\)"$/\1/' | sed 's/^v//')"
  fi
fi
[[ -n "$TARGET_VERSION" ]] || die "无法确定目标版本：GitHub 连不上，且没给 --version / --from。
  离线升级：先下载 \`xuri-classroom-<版本>-docker.tar.gz\`，再运行
    sudo bash <本脚本> --from /path/to/xuri-classroom-<版本>-docker.tar.gz"

[[ "$TARGET_VERSION" =~ ^v?[0-9]+\.[0-9]+\.[0-9]+([.-][A-Za-z0-9.]+)?$ ]] \
  || die "目标版本号格式不合法（需符合 SemVer，如 2.1.0）：$TARGET_VERSION"
TARGET_VERSION="${TARGET_VERSION#v}"

say "目标版本：$TARGET_VERSION"


if [[ -n "$CURRENT_VERSION" && "$CURRENT_VERSION" == "$TARGET_VERSION" ]]; then
  warn "当前已经是 $CURRENT_VERSION。要重装请直接跑包内 upgrade.sh --force"
  exit 2
fi


if [[ -z "$PKG_PATH" ]]; then
  PKG_NAME="xuri-classroom-$TARGET_VERSION-docker.tar.gz"
  PKG_URL="$DOWNLOAD_BASE/$REPO/releases/download/v$TARGET_VERSION/$PKG_NAME"
  SUMS_URL="$DOWNLOAD_BASE/$REPO/releases/download/v$TARGET_VERSION/SHA256SUMS"
  WORKDIR="$(mktemp -d)"
  PKG_PATH="$WORKDIR/$PKG_NAME"

  say "下载：$PKG_URL"
  if ! curl -fL --retry 3 --connect-timeout 15 --max-time 600 -o "$PKG_PATH" "$PKG_URL"; then
    die "下载失败。国内网络常见，可换下载源或手动下载后重跑：
    sudo bash <本脚本> --from /path/to/$PKG_NAME
  （XURI_DOWNLOAD_BASE 可指向镜像站）"
  fi

  say "校验 SHA256…"
  if ! curl -fsSL --retry 3 --connect-timeout 15 --max-time 30 -o "$WORKDIR/SHA256SUMS" "$SUMS_URL"; then
    die "下载 SHA256SUMS 失败，拒绝继续升级（无法验证发布包完整性）：$SUMS_URL"
  fi
  expected="$(awk -v pkg="$PKG_NAME" '{
    fname = $2
    sub(/^\*/, "", fname)
    if (fname == pkg) { print tolower($1); exit }
  }' "$WORKDIR/SHA256SUMS")"
  [[ "$expected" =~ ^[0-9a-f]{64}$ ]] || die "SHA256SUMS 中未找到 $PKG_NAME 的有效校验和，中止升级。"
  actual="$(sha256_file "$PKG_PATH")"
  if [[ "$expected" != "$actual" ]]; then
    die "SHA256 校验失败（期望 $expected，实际 $actual），文件可能被篡改或下载不完整。"
  fi
  ok "SHA256 校验通过"
else
  [[ -f "$PKG_PATH" ]] || die "找不到发布包：$PKG_PATH"
  say "使用本地包：$PKG_PATH"
  WORKDIR="$(mktemp -d)"
fi


say "解压到临时目录…"
if ! tar -xzf "$PKG_PATH" -C "$WORKDIR"; then
  die "解压失败：$PKG_PATH（文件可能不完整）"
fi
PKG_DIR="$(find "$WORKDIR" -maxdepth 1 -type d -name 'xuri-classroom-*-docker' | head -n1)"
[[ -n "$PKG_DIR" && -f "$PKG_DIR/upgrade.sh" ]] || die "发布包里没有 upgrade.sh，包不完整：$PKG_PATH"

ARGS=(--dir "$INSTALL_DIR")
[[ $DRY_RUN -eq 1 ]] && ARGS+=(--whatif)
[[ $ASSUME_YES -eq 1 ]] && ARGS+=(--yes)

say "交给包内 upgrade.sh 执行（备份 → 构建 → 切换 → 校验 → 回滚）"
if bash "$PKG_DIR/upgrade.sh" "${ARGS[@]}"; then
  prune_old_backups "$INSTALL_DIR/backups"
  prune_old_backups "$INSTALL_DIR/backup"
  ok "升级完成：$CURRENT_VERSION → $TARGET_VERSION"
  say "开源仓库：GitHub https://github.com/Hermannmayer/xuri-classroom | Gitee https://gitee.com/MayerHerman/xuri-classroom"
  exit 0
else
  code=$?
  die "升级未成功（退出码 $code）。备份与回滚信息见上面输出；日志在 $INSTALL_DIR/logs/ 下。" "$code"
fi
