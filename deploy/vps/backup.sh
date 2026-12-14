#!/usr/bin/env bash
# Sao lưu database bản quyền (SQLite) an toàn khi server đang chạy.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DB="$APP_DIR/server/prisma/prod.db"
DEST="$APP_DIR/backups"
KEEP_DAYS=30
STAMP="$(date +%Y%m%d-%H%M)"

mkdir -p "$DEST"
if [ ! -f "$DB" ]; then
  echo "Không thấy database: $DB"
  exit 1
fi

sqlite3 "$DB" "VACUUM INTO '$DEST/xuongvideo-$STAMP.db'"
cp "$APP_DIR/server/.env.production" "$DEST/xuongvideo-env-$STAMP.bak" 2>/dev/null || true
chmod 600 "$DEST/xuongvideo-$STAMP.db" "$DEST"/xuongvideo-env-*.bak 2>/dev/null || true
find "$DEST" -type f -mtime +$KEEP_DAYS -delete

echo "$(date '+%Y-%m-%d %H:%M:%S') đã sao lưu $DEST/xuongvideo-$STAMP.db"
