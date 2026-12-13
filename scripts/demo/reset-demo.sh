#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
COMPOSE_FILE="${SCRIPT_DIR}/docker-compose.demo.yml"

DB_NAME="${DEMO_DB_NAME:-surveyking_demo}"
DB_ROOT_PASS="${DEMO_DB_ROOT_PASSWORD:-xuri_demo_root}"
APP_PORT="${DEMO_APP_PORT:-8088}"
WITH_MIGRATIONS="false"

for arg in "$@"; do
  case "${arg}" in
    --with-migrations)
      WITH_MIGRATIONS="true"
      ;;
  esac
done

on_error() {
  local exit_code=$?
  local line_no=$1
  echo "[ERROR] reset-demo.sh 在第 ${line_no} 行失败（exit=${exit_code}），正在尝试拉起 demo-app 兜底..." >&2
  docker compose -f "${COMPOSE_FILE}" up -d demo-app >/dev/null 2>&1 || true
  exit "${exit_code}"
}
trap 'on_error ${LINENO}' ERR

echo "[1/5] 停止演示应用容器..."
docker compose -f "${COMPOSE_FILE}" stop demo-app || true

echo "[2/5] 确保演示数据库容器运行..."
docker compose -f "${COMPOSE_FILE}" up -d demo-db
until docker exec xuri-demo-db mysqladmin ping -h localhost -u root -p"${DB_ROOT_PASS}" --silent; do
  sleep 2
done

echo "[3/5] 重建演示库并导入 init-mysql.sql + seed_demo.sql（with-migrations=${WITH_MIGRATIONS}）..."
docker exec -i xuri-demo-db mysql -u root -p"${DB_ROOT_PASS}" -e "DROP DATABASE IF EXISTS \`${DB_NAME}\`; CREATE DATABASE \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
docker exec -i xuri-demo-db mysql --default-character-set=utf8mb4 -u root -p"${DB_ROOT_PASS}" "${DB_NAME}" < "${REPO_ROOT}/server/rdbms/src/main/resources/scripts/init-mysql.sql"

if [ "${WITH_MIGRATIONS}" = "true" ]; then
  echo "      追加执行增量迁移脚本 V*.sql..."
  for f in "${REPO_ROOT}"/server/rdbms/src/main/resources/db/migration/V*.sql; do
    [ -e "$f" ] || continue
    docker exec -i xuri-demo-db mysql --default-character-set=utf8mb4 -u root -p"${DB_ROOT_PASS}" "${DB_NAME}" < "$f"
  done
fi

docker exec -i xuri-demo-db mysql --default-character-set=utf8mb4 -u root -p"${DB_ROOT_PASS}" "${DB_NAME}" < "${SCRIPT_DIR}/seed_demo.sql"

RESET_TS="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
echo "[4/5] 清空演示附件目录、写入重置时间戳 (${RESET_TS}) 并重启演示应用..."
docker compose -f "${COMPOSE_FILE}" run --rm --no-deps --entrypoint sh demo-app -c "rm -rf /app/files/* && printf '%s\n' '${RESET_TS}' > /app/files/.demo_last_reset"
docker compose -f "${COMPOSE_FILE}" up -d demo-app

echo "[5/5] 轮询健康检查 (http://127.0.0.1:${APP_PORT}/api/system)..."
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${APP_PORT}/api/system" >/dev/null 2>&1; then
    echo "演示站重置完成，服务已就绪: http://127.0.0.1:${APP_PORT}"
    exit 0
  fi
  sleep 2
done

echo "[ERROR] 健康检查超时，请检查容器日志: docker logs xuri-demo-app" >&2
exit 1
