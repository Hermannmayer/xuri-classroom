#!/usr/bin/env bash
# 在 WSL 里一条命令发布到 NAS：等价于 scripts/nas/Deploy-Nas.ps1 的核心步骤。
# 本机 Windows 侧没有 git，用这个脚本可以在 WSL 内完成 push / reset / 重载 / 冒烟。
#
# 用法：
#   bash scripts/nas/deploy-wsl.sh              # 工作区必须干净（先自己 git commit）
#   bash scripts/nas/deploy-wsl.sh -m "说明"    # 先把未提交改动提交再发布
#   bash scripts/nas/deploy-wsl.sh --skip-smoke # 跳过冒烟（不推荐）
#   bash scripts/nas/deploy-wsl.sh --discard    # NAS 工作副本有改动时强行丢弃（危险）
#
# 环境变量：NAS_HOST / NAS_USER / REMOTE_REPO / BASE_URL / SMOKE_USER / SMOKE_PASSWORD
set -euo pipefail

NAS_HOST="${NAS_HOST:-192.168.0.2}"
NAS_USER="${NAS_USER:-Home}"
REMOTE_REPO="${REMOTE_REPO:-/vol2/1000/xuri/src/work}"
BASE_URL="${BASE_URL:-http://192.168.0.2:201}"
SMOKE_USER="${SMOKE_USER:-admin}"
SMOKE_PASSWORD="${SMOKE_PASSWORD:-123456}"
COMPOSE_DIR="deploy/nas/live"

MESSAGE=""
SKIP_SMOKE=0
DISCARD=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    -m|--message) MESSAGE="${2:-}"; shift 2 ;;
    --skip-smoke) SKIP_SMOKE=1; shift ;;
    --discard) DISCARD=1; shift ;;
    -h|--help) sed -n '2,14p' "$0"; exit 0 ;;
    *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

say()  { printf '\n──── %s ────\n' "$1"; }
ok()   { printf '  ✅ %s\n' "$1"; }
die()  { printf '\n❌ %s\n' "$1" >&2; exit 1; }

ssh_nas() { ssh -o BatchMode=yes -o ConnectTimeout=10 "$NAS_USER@$NAS_HOST" "$@"; }

# ---------- 0. 本地检查 ----------
say "0/6 本地工作区检查"
if [[ -n "$MESSAGE" ]]; then
  if [[ -z "$(git status --porcelain)" ]]; then
    ok "工作区干净，无需提交"
  else
    git add -A
    git commit -q -m "$MESSAGE"
    ok "已本地提交 $(git rev-parse --short HEAD)"
  fi
fi
if [[ -n "$(git status --porcelain)" ]]; then
  die "工作区还有未提交改动，先 git commit 或加 -m \"说明\" 自动提交"
fi
ok "工作区干净 @ $(git rev-parse --short HEAD)"

# ---------- 1. 推送 ----------
say "1/6 推送到 NAS 裸仓库"
LOCAL_SHA="$(git rev-parse HEAD)"
git push -q nas main || die "git push nas main 失败"
# 推送后必须核对远端真的到了本地这个提交：曾出现过 push 被跳过、
# 后面 reset 到旧提交、线上一直跑旧代码却全程「成功」的情况。
REMOTE_SHA="$(git ls-remote nas main 2>/dev/null | awk '{print $1}' | head -1)"
if [[ "$REMOTE_SHA" != "$LOCAL_SHA" ]]; then
  die "推送后远端 ${REMOTE_SHA:0:8} 与本地 ${LOCAL_SHA:0:8} 不一致，先 git push nas main 再重试"
fi
ok "已推送 ${LOCAL_SHA:0:8}"

# ---------- 2. NAS 同步 + 变更清单 ----------
say "2/6 NAS 工作副本同步"
if ! ssh_nas 'test -d'" $REMOTE_REPO"; then
  die "NAS 上找不到 $REMOTE_REPO"
fi
DIRTY="$(ssh_nas "cd $REMOTE_REPO && git status --porcelain | head -20" || true)"
if [[ -n "$DIRTY" ]]; then
  if [[ $DISCARD -eq 1 ]]; then
    printf '  ⚠️  NAS 工作副本有改动，按 --discard 丢弃：\n%s\n' "$DIRTY"
  else
    printf '  NAS 工作副本有未提交改动，reset 会冲掉它们：\n%s\n' "$DIRTY"
    die "确认要丢弃请加 --discard，或先上 NAS 提交"
  fi
fi
SYNC="$(ssh_nas "cd $REMOTE_REPO && OLD=\$(git rev-parse HEAD) && git fetch -q origin && git reset --hard -q origin/main && NEW=\$(git rev-parse HEAD) && echo \"OLD=\$OLD\" && echo \"NEW=\$NEW\" && git diff --name-only \$OLD \$NEW")" || die "NAS 同步失败"
OLD_SHA="$(printf '%s\n' "$SYNC" | sed -n 's/^OLD=//p')"
NEW_SHA="$(printf '%s\n' "$SYNC" | sed -n 's/^NEW=//p')"
CHANGED="$(printf '%s\n' "$SYNC" | grep -v '^OLD=\|^NEW=' || true)"
ok "NAS 现在 @ ${NEW_SHA:0:8}（原 ${OLD_SHA:0:8}）"
if [[ -z "$CHANGED" ]]; then
  echo "  这次没有文件变化，只跑冒烟"
fi

has_change() { printf '%s\n' "$CHANGED" | grep -qE "$1"; }

# ---------- 3. compose 变更 ----------
say "3/6 compose 变更"
if has_change "^$COMPOSE_DIR/"; then
  ssh_nas "cd $REMOTE_REPO/$COMPOSE_DIR && docker compose config -q && docker compose up -d" \
    || die "compose 应用失败"
  ok "compose 已更新"
else
  echo "  无变化，跳过"
fi

# ---------- 4. 后端重载 ----------
say "4/6 后端重载"
if has_change "^(server/|build\\.gradle)"; then
  ssh_nas "cd $REMOTE_REPO && XURI_SRC=$REMOTE_REPO bash scripts/nas/live-reload.sh" \
    || die "后端重载失败（看上面 NAS 输出）"
  ok "后端已重载"
else
  echo "  无变化，跳过"
fi

# ---------- 5. 前端产物 ----------
say "5/6 前端产物"
if has_change "^client/"; then
  # 判据用「产物入口文件的指纹」而不是日志关键字：
  # vite 的 "built in Nms" 可能因日志滚动/截断抓不到，产物变化才是构建真正完成的证据。
  BEFORE_HASH="$(ssh_nas "docker exec xuri-live-web-watch sh -c 'cat /web/dist/index.html 2>/dev/null | md5sum'" | cut -d' ' -f1 || true)"
  echo "  构建前入口指纹: ${BEFORE_HASH:-未知}"
  DEADLINE=$(( $(date +%s) + 300 ))
  READY=0
  while [[ $(date +%s) -lt $DEADLINE ]]; do
    NOW_HASH="$(ssh_nas "docker exec xuri-live-web-watch sh -c 'cat /web/dist/index.html 2>/dev/null | md5sum'" | cut -d' ' -f1 || true)"
    if [[ -n "$NOW_HASH" && "$NOW_HASH" != "$BEFORE_HASH" ]]; then
      ok "产物指纹已更新: ${NOW_HASH:0:12}"
      READY=1
      break
    fi
    sleep 5
  done
  if [[ $READY -ne 1 ]]; then
    # 指纹没变可能是「内容恰好一致」（例如只改后端），给出日志佐证而不是直接失败
    TAIL="$(ssh_nas "docker logs --tail 60 xuri-live-web-watch 2>&1" || true)"
    if printf '%s' "$TAIL" | grep -qE 'built in [0-9.]+m?s'; then
      ok "构建已完成（$(printf '%s' "$TAIL" | grep -E 'built in [0-9.]+m?s' | tail -1)），产物无变化"
    else
      die "等待前端构建超时（5 分钟）；看 docker logs xuri-live-web-watch"
    fi
  fi
else
  echo "  无变化，跳过"
fi

# ---------- 6. 冒烟 ----------
say "6/6 冒烟测试"
if [[ $SKIP_SMOKE -eq 1 ]]; then
  echo "  已跳过（--skip-smoke）"
else
  command -v python3 >/dev/null 2>&1 || die "本机没有 python3，无法跑冒烟"
  python3 scripts/nas/smoke-test.py --base "$BASE_URL" \
    --user "$SMOKE_USER" --password "$SMOKE_PASSWORD" || die "冒烟失败"
  ok "冒烟通过"
fi

printf '\n──── 发布完成 ────\n'
echo "  本地 @ $(git rev-parse --short HEAD)"
echo "  NAS  @ ${NEW_SHA:0:8}"
