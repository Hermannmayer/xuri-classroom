#!/usr/bin/env bash
# 统一 Linux / CI 验证入口（与 scripts/verify.ps1 口径一致）。
set -euo pipefail

MODE="${1:-full}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

check_ps1_bom() {
  local bad=0
  if [[ -d scripts/release/windows ]]; then
    while IFS= read -r -d '' f; do
      local head_bytes
      head_bytes="$(od -An -tx1 -N3 "$f" | tr -d ' \n')"
      if [[ "$head_bytes" != "efbbbf" ]]; then
        echo "缺少 UTF-8 BOM: $f" >&2
        bad=1
      fi
    done < <(find scripts/release/windows -type f -name '*.ps1' -print0)
  fi
  [[ "$bad" -eq 0 ]]
}

python3 scripts/release/check_schema.py
check_ps1_bom
bash scripts/check-open-source-cleanliness.sh

(cd client && npm run check)

if [[ "$MODE" == "full" || "$MODE" == "release" ]]; then
  (cd server && ./gradlew :shared:test :rdbms:test :api:test :ai:test --no-daemon)
  npm run docs:check
fi

if [[ "$MODE" == "release" ]]; then
  python3 scripts/release/release.py check --tag
  (cd client && npm run build)
fi
