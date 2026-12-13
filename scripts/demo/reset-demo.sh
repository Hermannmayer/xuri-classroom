#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
COMPOSE_FILE="${SCRIPT_DIR}/docker-compose.demo.yml"

DB_NAME="${DEMO_DB_NAME:-surveyking_demo}"
DB_ROOT_PASS="${DEMO_DB_ROOT_PASSWORD:-xuri_demo_root}"
APP_PORT="${DEMO_APP_PORT:-500}"

echo "[1/5] 停止演示应用容器..."
docker compose -f "${COMPOSE_FILE}" stop demo-app || true

echo "[2/5] 确保演示数据库容器运行..."
docker compose -f "${COMPOSE_FILE}" up -d demo-db
until docker exec xuri-demo-db mysqladmin ping -h localhost -u root -p"${DB_ROOT_PASS}" --silent; do
  sleep 2
done

echo "[3/5] 重建演示库并导入 init-mysql.sql + 迁移 + seed_demo.sql..."
docker exec -i xuri-demo-db mysql -u root -p"${DB_ROOT_PASS}" -e "DROP DATABASE IF EXISTS \`${DB_NAME}\`; CREATE DATABASE \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
docker exec -i xuri-demo-db mysql --default-character-set=utf8mb4 -u root -p"${DB_ROOT_PASS}" "${DB_NAME}" < "${REPO_ROOT}/server/rdbms/src/main/resources/scripts/init-mysql.sql"
for f in "${REPO_ROOT}"/server/rdbms/src/main/resources/db/migration/V*.sql; do
  [ -e "$f" ] || continue
  docker exec -i xuri-demo-db mysql --default-character-set=utf8mb4 -u root -p"${DB_ROOT_PASS}" "${DB_NAME}" < "$f"
done
docker exec -i xuri-demo-db mysql --default-character-set=utf8mb4 -u root -p"${DB_ROOT_PASS}" "${DB_NAME}" < "${SCRIPT_DIR}/seed_demo.sql"

echo "[4/5] 清空演示附件目录并重启演示应用..."
docker compose -f "${COMPOSE_FILE}" run --rm --no-deps --entrypoint sh demo-app -c "rm -rf /app/files/*" || true
docker compose -f "${COMPOSE_FILE}" up -d demo-app

echo "[5/5] 轮询健康检查 (http://127.0.0.1:${APP_PORT}/api/system)..."
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${APP_PORT}/api/system" >/dev/null 2>&1; then
    echo "演示站重置完成，服务已就绪: http://127.0.0.1:${APP_PORT}"
    exit 0
  fi
  sleep 2
done

echo "健康检查超时，请检查容器日志: docker logs xuri-demo-app"
exit 1
