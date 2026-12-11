#!/bin/sh
# เปลี่ยน LINE_DISPATCH_SECRET ใน .env.local เป็นค่าสุ่มใหม่ โดยไม่แสดงค่าเก่า/ใหม่
# ใช้: sh scripts/rotate-dispatch-secret.sh   (แล้วรีสตาร์ต dev server และอัปเดตค่าใน host/ตัวตั้งเวลา ถ้ามี)
set -eu
cd "$(dirname "$0")/.."
[ -f .env.local ] || { echo ".env.local not found"; exit 1; }
grep -q '^LINE_DISPATCH_SECRET=' .env.local || { echo "LINE_DISPATCH_SECRET line not found"; exit 1; }
NEW=$(openssl rand -hex 32)
TMP=$(mktemp .env.local.XXXXXX)
chmod 600 "$TMP"
awk -v v="$NEW" '/^LINE_DISPATCH_SECRET=/{print "LINE_DISPATCH_SECRET=" v; next} {print}' .env.local > "$TMP"
mv "$TMP" .env.local
unset NEW
echo "LINE_DISPATCH_SECRET rotated (value not shown). Restart the dev server to load it."
