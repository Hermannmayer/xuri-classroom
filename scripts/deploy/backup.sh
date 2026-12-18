#!/usr/bin/env bash
# Linux 备份脚本（自动识别 Docker Compose / systemd 部署形态）
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
COMPOSE_FILE=""
MODE="auto"
OUTPUT_DIR=""
RETENTION=7
DB_SERVICE="db"
APP_SERVICE="app"
ENV_FILE=""

usage() {
  sed -n '2,28p' "$0" | sed 's/^# \{0,1\}//'
}

die() {
  echo "[错误] $*" >&2
  exit 1
}

log() {
  echo "[信息] $*"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --compose-dir|--install-dir|--dir) [[ $# -ge 2 ]] || die "$1 需要目录参数"; COMPOSE_DIR="$2"; shift 2 ;;
    --compose-file|-f) [[ $# -ge 2 ]] || die "$1 需要文件路径"; COMPOSE_FILE="$2"; shift 2 ;;
    --mode) [[ $# -ge 2 ]] || die "$1 需要模式参数（auto|docker|systemd）"; MODE="$2"; shift 2 ;;
    --output|--output-dir) [[ $# -ge 2 ]] || die "$1 需要目录参数"; OUTPUT_DIR="$2"; shift 2 ;;
    --retention) [[ $# -ge 2 ]] || die "$1 需要数字"; RETENTION="$2"; shift 2 ;;
    --db-service) [[ $# -ge 2 ]] || die "$1 需要服务名"; DB_SERVICE="$2"; shift 2 ;;
    --app-service) [[ $# -ge 2 ]] || die "$1 需要服务名"; APP_SERVICE="$2"; shift 2 ;;
    --env-file) [[ $# -ge 2 ]] || die "$1 需要文件路径"; ENV_FILE="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    -*) die "未知参数：$1（用 --help 查看用法）" ;;
    *) die "未知位置参数：$1" ;;
  esac
done

[[ "$RETENTION" =~ ^[1-9][0-9]*$ ]] || die "保留份数必须是正整数：$RETENTION"
[[ "$MODE" =~ ^(auto|docker|systemd)$ ]] || die "不支持的 --mode：$MODE（可选 auto|docker|systemd）"

detect_compose_file() {
  local dir="$1"
  if [[ -n "$COMPOSE_FILE" ]]; then
    [[ -f "$COMPOSE_FILE" ]] || die "找不到指定的 compose 文件：$COMPOSE_FILE"
    printf '%s' "$COMPOSE_FILE"
    return 0
  fi
  if [[ -f "$dir/docker-compose.release.yml" ]]; then
    printf '%s' "$dir/docker-compose.release.yml"
    return 0
  fi
  if [[ -f "$dir/docker-compose.yml" ]]; then
    printf '%s' "$dir/docker-compose.yml"
    return 0
  fi
  return 1
}

# 不 source：.env / app.env 里的密码可能含 shell 特殊字符
env_value() {
  local file="$1" key="$2" line val
  line="$(grep -E "^[[:space:]]*${key}[[:space:]]*=" "$file" | tail -n 1 || true)"
  val="$(printf '%s' "${line#*=}" | tr -d '\r' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
  case "$val" in
    \'*\') val="${val#\'}"; val="${val%\'}" ;;
    \"*\") val="${val#\"}"; val="${val%\"}" ;;
  esac
  printf '%s' "$val"
}

if [[ "$MODE" == "auto" ]]; then
  if COMPOSE_FILE="$(detect_compose_file "$COMPOSE_DIR")"; then
    MODE="docker"
  elif [[ -f "${ENV_FILE:-$COMPOSE_DIR/app.env}" ]]; then
    MODE="systemd"
  else
    die "在 $COMPOSE_DIR 下找不到 docker-compose.release.yml / docker-compose.yml 或 app.env（可用 --dir / --compose-file / --mode 指定）"
  fi
elif [[ "$MODE" == "docker" ]]; then
  COMPOSE_FILE="$(detect_compose_file "$COMPOSE_DIR")" \
    || die "在 $COMPOSE_DIR 下找不到 docker-compose.release.yml 或 docker-compose.yml（可用 --compose-dir 或 --compose-file 指定）"
fi

OUTPUT_DIR="${OUTPUT_DIR:-$COMPOSE_DIR/backups}"
mkdir -p "$OUTPUT_DIR" || die "无法创建输出目录：$OUTPUT_DIR"

TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
ARCHIVE="$OUTPUT_DIR/backup_${TIMESTAMP}.tar.gz"
TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/xuri_backup.XXXXXX")"

cleanup() { rm -rf -- "$TMP_DIR"; }
trap cleanup EXIT

if [[ "$MODE" == "docker" ]]; then
  command -v docker >/dev/null 2>&1 || die "找不到 docker 命令，请先安装 Docker Engine / Docker Desktop"

  ENV_FILE="${ENV_FILE:-$COMPOSE_DIR/.env}"
  [[ -f "$ENV_FILE" ]] || die "找不到 env 文件：$ENV_FILE（从 .env.example 复制一份并填好 DB_PASSWORD / JWT_SECRET）"

  if docker compose version >/dev/null 2>&1; then
    DC=(docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE")
  elif command -v docker-compose >/dev/null 2>&1; then
    DC=(docker-compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE")
  else
    die "找不到 docker compose（v2）或 docker-compose（v1）"
  fi

  RUNNING="$("${DC[@]}" ps --services --filter status=running 2>/dev/null || true)"
  echo "$RUNNING" | grep -qx "$DB_SERVICE" \
    || die "服务 $DB_SERVICE 未运行。先在 $COMPOSE_DIR 执行：${DC[*]} up -d"

  DB_NAME="$(env_value "$ENV_FILE" DB_NAME)"; DB_NAME="${DB_NAME:-surveyking}"
  DB_USER="$(env_value "$ENV_FILE" DB_USER)"; DB_USER="${DB_USER:-root}"
  DB_PASSWORD="$(env_value "$ENV_FILE" DB_PASSWORD)"

  log "从容器 $DB_SERVICE 导出数据库 $DB_NAME（mysqldump 在容器内执行）"
  if ! "${DC[@]}" exec -T -e MYSQL_PWD="$DB_PASSWORD" "$DB_SERVICE" \
        mysqldump -u"$DB_USER" \
          --single-transaction --quick --routines --events --triggers \
          --no-tablespaces --default-character-set=utf8mb4 \
          --databases "$DB_NAME" \
        > "$TMP_DIR/db.sql"; then
    die "mysqldump 失败（检查 .env 里的 DB_PASSWORD 是否与容器实际密码一致）"
  fi
  [[ -s "$TMP_DIR/db.sql" ]] || die "db.sql 是空文件，备份中止"

  log "从容器 $APP_SERVICE 打包 /app/files 上传目录"
  if "${DC[@]}" exec -T "$APP_SERVICE" tar -czf - -C /app files > "$TMP_DIR/files.tar.gz" 2>/dev/null; then
    [[ -s "$TMP_DIR/files.tar.gz" ]] || { rm -f "$TMP_DIR/files.tar.gz"; printf 'files directory empty\n' > "$TMP_DIR/files.missing"; }
  else
    rm -f "$TMP_DIR/files.tar.gz" 2>/dev/null || true
    printf 'app container not running or /app/files missing\n' > "$TMP_DIR/files.missing"
    log "跳过附件打包（应用容器未运行或没有上传目录），归档内会记录 files.missing"
  fi

  log "生成脱敏 .env（所有密钥打码）"
  {
    echo "# .env 备份（密钥已打码，仅作参考；恢复时请用线上 .env）"
    sed -E 's/^([[:space:]]*(DB_PASSWORD|SK_CRYPTO_KEY|JWT_SECRET)[[:space:]]*=).*/\1***/' "$ENV_FILE"
  } > "$TMP_DIR/app.env"

  {
    echo "created=$TIMESTAMP"
    echo "mode=docker"
    echo "database=$DB_NAME"
    echo "compose_file=$COMPOSE_FILE"
    echo "db_service=$DB_SERVICE"
    echo "app_service=$APP_SERVICE"
    echo "content_mode=docker compose exec"
    echo "contents=db.sql, files.tar.gz (if exists), app.env (secrets masked), manifest.txt"
    echo "restore=sudo bash scripts/deploy/restore.sh --mode docker --dir \"$COMPOSE_DIR\" \"$ARCHIVE\""
  } > "$TMP_DIR/manifest.txt"
else
  ENV_FILE="${ENV_FILE:-$COMPOSE_DIR/app.env}"
  [[ -f "$ENV_FILE" ]] || die "找不到线上 app.env：$ENV_FILE"
  MYSQLDUMP_BIN="${MYSQLDUMP_BIN:-mysqldump}"
  command -v "$MYSQLDUMP_BIN" >/dev/null 2>&1 || die "找不到 mysqldump，请安装 MySQL 客户端或设置 MYSQLDUMP_BIN"

  DB_HOST="$(env_value "$ENV_FILE" DB_HOST)"; DB_HOST="${DB_HOST:-127.0.0.1}"
  DB_PORT="$(env_value "$ENV_FILE" DB_PORT)"; DB_PORT="${DB_PORT:-3306}"
  DB_NAME="$(env_value "$ENV_FILE" DB_NAME)"; DB_NAME="${DB_NAME:-surveyking}"
  DB_USER="$(env_value "$ENV_FILE" DB_USER)"; DB_USER="${DB_USER:-root}"
  DB_PASSWORD="$(env_value "$ENV_FILE" DB_PASSWORD)"

  log "导出数据库 $DB_NAME（systemd 模式：$DB_HOST:$DB_PORT）"
  if ! MYSQL_PWD="$DB_PASSWORD" "$MYSQLDUMP_BIN" \
        -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" \
        --single-transaction --quick --routines --events --triggers \
        --no-tablespaces --default-character-set=utf8mb4 \
        --databases "$DB_NAME" \
        > "$TMP_DIR/db.sql"; then
    die "mysqldump 失败（检查 $ENV_FILE 里的数据库连接配置）"
  fi
  [[ -s "$TMP_DIR/db.sql" ]] || die "db.sql 是空文件，备份中止"

  if [[ -d "$COMPOSE_DIR/files" ]]; then
    log "打包上传目录 $COMPOSE_DIR/files"
    tar -czf "$TMP_DIR/files.tar.gz" -C "$COMPOSE_DIR" files
  else
    printf 'files directory missing\n' > "$TMP_DIR/files.missing"
    log "未找到 $COMPOSE_DIR/files，跳过附件打包"
  fi

  log "生成脱敏 app.env（所有密钥打码）"
  {
    echo "# app.env 备份（密钥已打码，仅作参考；恢复时请用线上 app.env）"
    sed -E 's/^([[:space:]]*(DB_PASSWORD|SK_CRYPTO_KEY|JWT_SECRET)[[:space:]]*=).*/\1***/' "$ENV_FILE"
  } > "$TMP_DIR/app.env"

  {
    echo "created=$TIMESTAMP"
    echo "mode=systemd"
    echo "database=$DB_NAME"
    echo "install_dir=$COMPOSE_DIR"
    echo "content_mode=systemd host mysqldump"
    echo "contents=db.sql, files.tar.gz (if exists), app.env (secrets masked), manifest.txt"
    echo "restore=sudo bash scripts/deploy/restore.sh --mode systemd --dir \"$COMPOSE_DIR\" \"$ARCHIVE\""
  } > "$TMP_DIR/manifest.txt"
fi

log "生成归档 $ARCHIVE"
tar -czf "$ARCHIVE" -C "$TMP_DIR" .


mapfile -t OLD_BACKUPS < <(ls -1t "$OUTPUT_DIR"/backup_*.tar.gz 2>/dev/null | tail -n +$((RETENTION + 1)))
if ((${#OLD_BACKUPS[@]} > 0)); then
  for old in "${OLD_BACKUPS[@]}"; do
    [[ -n "$old" ]] || continue
    log "清理旧备份：$(basename "$old")"
    rm -f -- "$old"
  done
fi

SIZE="$(du -h "$ARCHIVE" | cut -f1)"
log "备份完成：$ARCHIVE（$SIZE），保留 $RETENTION 份"
