#!/bin/sh
# 03/12: Hàm máy chủ nhiều file (index.ts + logic.js/scope.js) → gộp 1 file để dán vào trang quản trị Supabase
# (trang quản trị chỉ có index.ts; dán bản gộp ở supabase/functions/_deploy/<tên>.ts). Chạy lại mỗi lần sửa hàm.
set -e
cd "$(dirname "$0")/.."
for fn in qws-proxy qws-meta-ads qws-health-remind qws-sepay qws-event-remind; do
  cs=ascii; case "$fn" in qws-meta-ads|qws-event-remind) cs=utf8;; esac # 25/12: ghi chữ Việt trực tiếp, chép qua cổng Supabase khỏi sai mã \u
  npx esbuild "supabase/functions/$fn/index.ts" --bundle --format=esm --platform=neutral --target=es2022 \
    --external:'npm:*' --external:'jsr:*' --charset=$cs --legal-comments=none --log-level=warning \
    --banner:js="// BẢN GỘP TỰ SINH từ supabase/functions/$fn (scripts/bundle-functions.sh) — đừng sửa tay" \
    --outfile="supabase/functions/_deploy/$fn.ts"
done
