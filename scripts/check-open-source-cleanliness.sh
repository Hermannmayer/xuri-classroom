#!/usr/bin/env bash
set -euo pipefail

# 扫描开源仓源码、脚本与文档中是否误残留商业化付费/解锁字眼、私钥/演示标记或硬编码私有内网 IP。
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

CONTENT_TARGETS=("client/src" "server" "docs" "scripts" "deploy" "docker")
IP_TARGETS=("client/src" "server" "scripts/deploy" "deploy" "docker")

# 商业化付费/解锁/私有演示/私钥标记（避免误伤 SPI 扩展点注释中的中性"商业版可覆盖"说明）
COMM_PATTERN='白标解锁|桌面端售卖|付费解锁|3\.0[[:space:]]*商业|购买商业版|升级商业版|商业授权码|商业版激活|BEGIN [A-Z0-9 ]*PRIVATE KEY|demo-branding\.json|partner_a|xuri\.demo\.enabled'

# 硬编码 RFC1918 私有主机 IP（带边界并排除 /mask CIDR 网段与版本号误报）
IP_PATTERN='(^|[^0-9.])((192\.168\.[0-9]{1,3}\.[0-9]{1,3})|(10\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3})|(172\.(1[6-9]|2[0-9]|3[0-1])\.[0-9]{1,3}\.[0-9]{1,3}))([^0-9./]|$)'

for dir in "${CONTENT_TARGETS[@]}"; do
  [[ -d "$dir" ]] || { echo "ERROR: expected target directory not found: $dir" >&2; exit 2; }
done

failed=0
echo "Checking open-source cleanliness..."

rc=0
grep -rnE \
  --exclude-dir=node_modules \
  --exclude-dir=dist \
  --exclude-dir=build \
  --exclude-dir=.gradle \
  --exclude-dir=archive \
  --exclude-dir=ops \
  --exclude="LICENSE" \
  --exclude="THIRD_PARTY_LICENSES.md" \
  --exclude="check-open-source-cleanliness.sh" \
  --exclude="ArchitectureGuardTest.java" \
  "$COMM_PATTERN" "${CONTENT_TARGETS[@]}" || rc=$?

if [[ $rc -eq 0 ]]; then
  echo "FAILED: found disallowed commercial, private-module, or secret references." >&2
  failed=1
elif [[ $rc -gt 1 ]]; then
  echo "ERROR: grep failed while scanning commercial/secret patterns (exit $rc)." >&2
  exit "$rc"
fi

rc=0
grep -rnE \
  --exclude-dir=node_modules \
  --exclude-dir=dist \
  --exclude-dir=build \
  --exclude-dir=.gradle \
  --exclude-dir=archive \
  --exclude-dir=ops \
  --exclude-dir=test \
  --exclude="*.md" \
  --exclude="LICENSE" \
  --exclude="THIRD_PARTY_LICENSES.md" \
  --exclude="check-open-source-cleanliness.sh" \
  "$IP_PATTERN" "${IP_TARGETS[@]}" || rc=$?

if [[ $rc -eq 0 ]]; then
  echo "FAILED: found hardcoded private-network IP addresses in source/deploy files." >&2
  failed=1
elif [[ $rc -gt 1 ]]; then
  echo "ERROR: grep failed while scanning private-network IP patterns (exit $rc)." >&2
  exit "$rc"
fi

if [[ $failed -ne 0 ]]; then
  exit 1
fi

echo "OK: open-source cleanliness check passed."
