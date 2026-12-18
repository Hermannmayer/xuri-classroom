#!/usr/bin/env bash
# Linux 恢复脚本（自动识别 Docker Compose / systemd 部署形态）
set -euo pipefail

BACKUP_PATH=""
INSTALL_DIR="/opt/xuri-classroom"
COMPOSE_FILE=""
MODE="auto"
SERVICE_NAME="xuri-classroom"
DB_SERVICE="db"
APP_SERVICE="app"
ENV_FILE=""
ASSUME_YES=0

usage() {
  sed -n '2,23p' "$0" | sed 's/^# \{0,1\}//'
}

die() {
  echo "[ERROR] $*" >&2
  exit 1
}

log() {
  echo "[INFO] $*"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --install-dir|--compose-dir|--dir)
      [[ $# -ge 2 ]] || die "$1 需要目录参数"
      INSTALL_DIR="$2"
      shift 2
      ;;
    --compose-file|-f)
      [[ $# -ge 2 ]] || die "$1 需要文件路径"
      COMPOSE_FILE="$2"
      shift 2
      ;;
    --mode)
      [[ $# -ge 2 ]] || die "$1 需要模式参数（auto|docker|systemd）"
      MODE="$2"
      shift 2
      ;;
    --service-name)
      [[ $# -ge 2 ]] || die "$1 需要服务名"
      SERVICE_NAME="$2"
      shift 2
      ;;
    --db-service)
      [[ $# -ge 2 ]] || die "$1 需要服务名"
      DB_SERVICE="$2"
      shift 2
      ;;
    --app-service)
      [[ $# -ge 2 ]] || die "$1 需要服务名"
      APP_SERVICE="$2"
      shift 2
      ;;
    --env-file)
      [[ $# -ge 2 ]] || die "$1 需要文件路径"
      ENV_FILE="$2"
      shift 2
      ;;
    --yes|-y)
      ASSUME_YES=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      die "未知参数：$1（用 --help 查看用法）"
      ;;
    *)
      [[ -z "$BACKUP_PATH" ]] || die "只能指定一个备份路径"
      BACKUP_PATH="$1"
      shift
      ;;
  esac
done

[[ -n "$BACKUP_PATH" ]] || { usage; die "缺少备份路径"; }
[[ "$EUID" -eq 0 ]] || die "请用 root 或 sudo 执行"
[[ "$INSTALL_DIR" = /* ]] || die "安装目录必须是绝对路径：$INSTALL_DIR"
[[ "$SERVICE_NAME" =~ ^[A-Za-z0-9_.@-]+$ ]] || die "服务名不合法：$SERVICE_NAME"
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

# 不用 source：.env / app.env 里的密码可能包含 shell 特殊字符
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
  if COMPOSE_FILE="$(detect_compose_file "$INSTALL_DIR")"; then
    MODE="docker"
  elif [[ -f "${ENV_FILE:-$INSTALL_DIR/app.env}" ]]; then
    MODE="systemd"
  else
    die "在 $INSTALL_DIR 下找不到 docker-compose.release.yml / docker-compose.yml 或 app.env（可用 --dir / --compose-file / --mode 指定）"
  fi
elif [[ "$MODE" == "docker" ]]; then
  COMPOSE_FILE="$(detect_compose_file "$INSTALL_DIR")" \
    || die "在 $INSTALL_DIR 下找不到 docker-compose.release.yml 或 docker-compose.yml（可用 --dir 或 --compose-file 指定）"
fi

TMP_DIR=""
SOURCE_DIR=""
cleanup() {
  if [[ -n "$TMP_DIR" ]]; then
    rm -rf -- "$TMP_DIR"
  fi
}
trap cleanup EXIT

if [[ -d "$BACKUP_PATH" ]]; then
  SOURCE_DIR="$(readlink -f "$BACKUP_PATH")"
elif [[ -f "$BACKUP_PATH" && "$BACKUP_PATH" == *.tar.gz ]]; then
  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/xuri_restore.XXXXXX")"
  tar -xzf "$BACKUP_PATH" -C "$TMP_DIR"
  SOURCE_DIR="$TMP_DIR"
else
  die "不支持的备份：$BACKUP_PATH（请传 backup_*.tar.gz 或已解压目录）"
fi

DB_DUMP=""
if [[ -f "$SOURCE_DIR/db.sql" ]]; then
  DB_DUMP="$SOURCE_DIR/db.sql"
elif [[ -f "$SOURCE_DIR/db.sql.gz" ]]; then
  DB_DUMP="$SOURCE_DIR/db.sql.gz"
else
  die "备份中缺少 db.sql 或 db.sql.gz：$SOURCE_DIR"
fi

if [[ "$MODE" == "docker" ]]; then
  command -v docker >/dev/null 2>&1 || die "找不到 docker 命令"
  ENV_FILE="${ENV_FILE:-$INSTALL_DIR/.env}"
  [[ -f "$ENV_FILE" ]] || die "找不到线上 .env：$ENV_FILE"

  if docker compose version >/dev/null 2>&1; then
    DC=(docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE")
  elif command -v docker-compose >/dev/null 2>&1; then
    DC=(docker-compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE")
  else
    die "找不到 docker compose（v2）或 docker-compose（v1）"
  fi

  DB_NAME="$(env_value "$ENV_FILE" DB_NAME)"; DB_NAME="${DB_NAME:-surveyking}"
  DB_USER="$(env_value "$ENV_FILE" DB_USER)"; DB_USER="${DB_USER:-root}"
  DB_PASSWORD="$(env_value "$ENV_FILE" DB_PASSWORD)"

  if [[ "$ASSUME_YES" -ne 1 ]]; then
    echo "即将停止容器 $APP_SERVICE，并用以下备份覆盖数据库 $DB_NAME（Docker 模式）："
    echo "  $BACKUP_PATH"
    read -r -p "确认继续？输入 yes 继续: " answer
    [[ "$answer" =~ ^(y|yes)$ ]] || die "用户取消恢复"
  fi

  log "停止应用容器 $APP_SERVICE（保持数据库容器运行）"
  "${DC[@]}" stop "$APP_SERVICE" >/dev/null 2>&1 || true
  "${DC[@]}" up -d "$DB_SERVICE"

  log "恢复数据库 $DB_NAME（容器 $DB_SERVICE）"
  if [[ "$DB_DUMP" == *.gz ]]; then
    gzip -dc "$DB_DUMP" \
      | "${DC[@]}" exec -T -e MYSQL_PWD="${DB_PASSWORD:-}" "$DB_SERVICE" mysql -u"$DB_USER" "$DB_NAME"
  else
    "${DC[@]}" exec -T -e MYSQL_PWD="${DB_PASSWORD:-}" "$DB_SERVICE" mysql -u"$DB_USER" < "$DB_DUMP"
  fi

  if [[ -f "$SOURCE_DIR/files.tar.gz" ]]; then
    log "恢复 files 上传目录到容器卷（$APP_SERVICE:/app）"
    "${DC[@]}" run --rm --no-deps -T --user 0 --entrypoint sh "$APP_SERVICE" \
      -c 'mkdir -p /app/files && tar -xzf - -C /app && chown -R 1000:1000 /app/files' < "$SOURCE_DIR/files.tar.gz"
  elif [[ -f "$SOURCE_DIR/files.missing" ]]; then
    log "备份中没有 files 上传目录（files.missing），跳过"
  else
    log "备份中没有 files.tar.gz，跳过文件恢复"
  fi

  log "备份中的 app.env 是脱敏副本，未覆盖线上 .env；如连接信息有误请手动修改"
  log "启动服务栈"
  "${DC[@]}" up -d
  log "恢复完成（Docker 模式）"
  exit 0
fi

# ---------- systemd 模式 ----------
ENV_FILE="${ENV_FILE:-$INSTALL_DIR/app.env}"
[[ -f "$ENV_FILE" ]] || die "找不到线上 app.env：$ENV_FILE"
MYSQL_BIN="${MYSQL_BIN:-mysql}"
command -v "$MYSQL_BIN" >/dev/null 2>&1 || die "找不到 mysql，请安装 MySQL 客户端或设置 MYSQL_BIN"

DB_HOST="$(env_value "$ENV_FILE" DB_HOST)"
DB_PORT="$(env_value "$ENV_FILE" DB_PORT)"
DB_NAME="$(env_value "$ENV_FILE" DB_NAME)"
DB_USER="$(env_value "$ENV_FILE" DB_USER)"
DB_PASSWORD="$(env_value "$ENV_FILE" DB_PASSWORD)"
: "${DB_HOST:?app.env 缺少 DB_HOST}"
: "${DB_PORT:?app.env 缺少 DB_PORT}"
: "${DB_NAME:?app.env 缺少 DB_NAME}"
: "${DB_USER:?app.env 缺少 DB_USER}"

if [[ "$ASSUME_YES" -ne 1 ]]; then
  echo "即将停止服务 $SERVICE_NAME，并用以下备份覆盖数据库 $DB_NAME："
  echo "  $BACKUP_PATH"
  read -r -p "确认继续？输入 yes 继续: " answer
  [[ "$answer" =~ ^(y|yes)$ ]] || die "用户取消恢复"
fi

UNIT_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
SERVICE_EXISTS=0
if [[ -f "$UNIT_FILE" ]]; then
  SERVICE_EXISTS=1
fi

resolve_service_owner() {
  local svc_user="" svc_group=""
  if [[ "$SERVICE_EXISTS" -eq 1 ]]; then
    svc_user="$(sed -n 's/^[[:space:]]*User[[:space:]]*=[[:space:]]*//p' "$UNIT_FILE" | tr -d '\r' | tail -n1)"
    svc_group="$(sed -n 's/^[[:space:]]*Group[[:space:]]*=[[:space:]]*//p' "$UNIT_FILE" | tr -d '\r' | tail -n1)"
  fi
  if [[ -z "$svc_user" && -f "$ENV_FILE" ]]; then
    svc_user="$(stat -c '%U' "$ENV_FILE" 2>/dev/null || true)"
    svc_group="$(stat -c '%G' "$ENV_FILE" 2>/dev/null || true)"
  fi
  if [[ -n "$svc_user" && "$svc_user" != "UNKNOWN" ]]; then
    svc_group="${svc_group:-$svc_user}"
    printf '%s:%s' "$svc_user" "$svc_group"
  fi
}

if [[ "$SERVICE_EXISTS" -eq 1 ]]; then
  log "停止服务 $SERVICE_NAME"
  systemctl stop "$SERVICE_NAME.service" 2>/dev/null || true
fi

log "恢复数据库 $DB_NAME"
if [[ "$DB_DUMP" == *.gz ]]; then
  gzip -dc "$DB_DUMP" | MYSQL_PWD="${DB_PASSWORD:-}" "$MYSQL_BIN" \
    -h "$DB_HOST" \
    -P "$DB_PORT" \
    -u "$DB_USER" \
    "$DB_NAME"
else
  MYSQL_PWD="${DB_PASSWORD:-}" "$MYSQL_BIN" \
    -h "$DB_HOST" \
    -P "$DB_PORT" \
    -u "$DB_USER" \
    < "$DB_DUMP"
fi

if [[ -f "$SOURCE_DIR/files.tar.gz" ]]; then
  log "恢复 files 上传目录"
  tar -xzf "$SOURCE_DIR/files.tar.gz" -C "$INSTALL_DIR"
  SERVICE_OWNER="$(resolve_service_owner)"
  if [[ -n "$SERVICE_OWNER" && -d "$INSTALL_DIR/files" ]]; then
    log "修正附件目录属主为 $SERVICE_OWNER"
    chown -R "$SERVICE_OWNER" "$INSTALL_DIR/files"
  fi
elif [[ -f "$SOURCE_DIR/files.missing" ]]; then
  log "备份中没有 files 上传目录（files.missing），跳过"
else
  log "备份中没有 files.tar.gz，跳过文件恢复"
fi

log "备份中的 app.env 是脱敏副本，未覆盖线上 app.env；如连接信息有误请手动修改"

if [[ "$SERVICE_EXISTS" -eq 1 ]]; then
  log "启动服务 $SERVICE_NAME"
  systemctl start "$SERVICE_NAME.service"
  systemctl is-active --quiet "$SERVICE_NAME.service" && log "恢复完成，服务运行中" || log "恢复完成，但服务未运行，请检查 journalctl -u $SERVICE_NAME"
else
  log "恢复完成（未找到 $UNIT_FILE，未自动启动服务）"
fi
