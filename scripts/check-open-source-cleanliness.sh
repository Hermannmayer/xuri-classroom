#!/usr/bin/env bash
set -euo pipefail

# 扫描开源仓源码与文档中是否误残留商业化字眼或常见私有内网 IP。
TARGETS=("client/src" "server" "docs")
PATTERN='商业版|白标解锁|桌面端售卖|付费解锁|3\.0\s*商业|192\.168\.[0-9]+\.[0-9]+|10\.[0-9]+\.[0-9]+\.[0-9]+|172\.(1[6-9]|2[0-9]|3[0-1])\.[0-9]+\.[0-9]+'

echo "Checking open-source cleanliness..."
if grep -rnE \
  --exclude-dir=node_modules \
  --exclude-dir=dist \
  --exclude-dir=build \
  --exclude-dir=.gradle \
  --exclude-dir=archive \
  --exclude-dir=ops \
  --exclude="LICENSE" \
  --exclude="THIRD_PARTY_LICENSES.md" \
  --exclude="check-open-source-cleanliness.sh" \
  "$PATTERN" "${TARGETS[@]}"; then
  echo "FAILED: found disallowed commercial or private-network references."
  exit 1
fi

echo "OK: open-source cleanliness check passed."
