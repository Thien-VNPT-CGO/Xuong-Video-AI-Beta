#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Mr. Thiên - Xưởng Video AI · Cài máy chủ bản quyền trên Ubuntu/Debian
#
# Cách dùng (trên VPS, quyền root):
#   sudo bash install.sh xuong-video-ai-beta.duckdns.org
#
# Yêu cầu: file xuongvideo-vps.tar.gz đã upload lên /tmp
# Kết quả: https://<domain> chạy 24/7 (systemd), tự gia hạn chứng chỉ HTTPS.
#
# Script tự nhận biết web server đang dùng:
#   - VPS đã có nginx  → cấu hình nginx + Certbot (Let's Encrypt)
#   - VPS trống        → cài Caddy (tự lấy chứng chỉ HTTPS)
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

DOMAIN="${1:-}"
TARBALL="${2:-/tmp/xuongvideo-vps.tar.gz}"
APP_DIR="/opt/xuongvideo"
APP_USER="xuongvideo"
ADMIN_FILE="/root/xuongvideo-admin.txt"

if [ -z "$DOMAIN" ]; then
  echo "❌ Thiếu domain."
  echo "   Cách dùng: sudo bash install.sh xuong-video-ai-beta.duckdns.org"
  exit 1
fi
if [ ! -f "$TARBALL" ]; then
  echo "❌ Không thấy $TARBALL"
  echo "   Upload từ máy Windows: scp release/xuongvideo-vps.tar.gz root@<IP_VPS>:/tmp/"
  exit 1
fi
if [ "$(id -u)" -ne 0 ]; then
  echo "❌ Cần chạy bằng root: sudo bash install.sh $DOMAIN"
  exit 1
fi

# ── Nhận diện web server ─────────────────────────────────────────────────────
WEB="caddy"
if systemctl is-active --quiet nginx 2>/dev/null || command -v nginx >/dev/null 2>&1; then
  WEB="nginx"
fi
echo "ℹ️  Web server: $WEB"

echo "▶ 1/9 Cài gói hệ thống..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl ca-certificates gnupg tar gzip sqlite3 openssl apt-transport-https

echo "▶ 2/9 Cài Node.js 22..."
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node -v
npm -v

echo "▶ 3/9 Chuẩn bị HTTPS ($WEB)..."
if [ "$WEB" = "nginx" ]; then
  apt-get install -y nginx certbot python3-certbot-nginx
  systemctl enable nginx
  systemctl start nginx
else
  if ! command -v caddy >/dev/null 2>&1; then
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
      | gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
      > /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -y
    apt-get install -y caddy
  fi
fi

echo "▶ 4/9 Tạo user và giải nén ứng dụng..."
if ! id -u "$APP_USER" >/dev/null 2>&1; then
  useradd --system --create-home --shell /usr/sbin/nologin "$APP_USER"
fi
mkdir -p "$APP_DIR"
# Gỡ bản cũ (trừ dữ liệu/env) trước khi giải nén bản mới
if [ -f "$APP_DIR/server/dist/index.js" ]; then
  rm -rf "$APP_DIR/server/dist" "$APP_DIR/client/dist" "$APP_DIR/deploy"
fi
tar -xzf "$TARBALL" -C "$APP_DIR"
chown -R "$APP_USER:$APP_USER" "$APP_DIR"

echo "▶ 5/9 Cài thư viện và tạo Prisma client..."
cd "$APP_DIR"
sudo -H -u "$APP_USER" npm ci --omit=dev --no-audit --no-fund
sudo -H -u "$APP_USER" npx prisma generate --schema server/prisma/schema.prisma

echo "▶ 6/9 Tạo cấu hình production..."
if [ ! -f server/.env.production ]; then
  sudo -H -u "$APP_USER" node server/scripts/generate-prod-env.mjs > "$ADMIN_FILE"
  chmod 600 "$ADMIN_FILE"
  echo "   Đã tạo secret mới. Mã Admin lưu tại $ADMIN_FILE"
fi
sed -i "s|^PUBLIC_BASE_URL=.*|PUBLIC_BASE_URL=https://$DOMAIN|" server/.env.production
sed -i "s|^HOST=.*|HOST=127.0.0.1|" server/.env.production
sed -i "s|^NODE_ENV=.*|NODE_ENV=production|" server/.env.production
chown "$APP_USER:$APP_USER" server/.env.production
chmod 600 server/.env.production

if [ ! -f server/prisma/prod.db ]; then
  cp server/prisma/template.db server/prisma/prod.db
  chown "$APP_USER:$APP_USER" server/prisma/prod.db
  echo "   Đã tạo database production từ mẫu."
fi

echo "   Cập nhật cấu trúc database (giữ nguyên dữ liệu)..."
sudo -H -u "$APP_USER" env DATABASE_URL="file:./prod.db" ./node_modules/.bin/prisma db push \
  --schema server/prisma/schema.prisma --skip-generate

mkdir -p server/uploads server/media server/data backups
chown -R "$APP_USER:$APP_USER" server/uploads server/media server/data backups

echo "▶ 7/9 Cấu hình systemd + web server + backup..."
cat > /etc/systemd/system/xuongvideo.service <<EOF
[Unit]
Description=Mr. Thien - Xuong Video AI (license server)
After=network.target

[Service]
Type=simple
User=$APP_USER
Group=$APP_USER
WorkingDirectory=$APP_DIR/server
ExecStart=/usr/bin/node --env-file=$APP_DIR/server/.env.production $APP_DIR/server/dist/index.js
Restart=always
RestartSec=3
LimitNOFILE=65535
Environment=TZ=Asia/Ho_Chi_Minh

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable xuongvideo
systemctl restart xuongvideo

if [ "$WEB" = "nginx" ]; then
  cat > /etc/nginx/sites-available/xuongvideo <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;

    client_max_body_size 1024m;

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }
}
EOF
  ln -sf /etc/nginx/sites-available/xuongvideo /etc/nginx/sites-enabled/xuongvideo
  # KHÔNG xóa site mặc định: VPS có thể đang chạy website khác.
  # server_name của block này sẽ được ưu tiên cho đúng domain.
  nginx -t
  systemctl reload nginx

  echo "   Đang xin chứng chỉ HTTPS cho $DOMAIN..."
  if ! certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos \
      --register-unsafely-without-email --redirect --keep-until-expiring; then
    echo "⚠️  Certbot chưa lấy được chứng chỉ. Kiểm tra DNS/cổng 80 rồi chạy lại:"
    echo "    certbot --nginx -d $DOMAIN --redirect"
  fi
  systemctl enable certbot.timer >/dev/null 2>&1 || true
else
  cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	encode zstd gzip
	header {
		Strict-Transport-Security "max-age=31536000; includeSubDomains"
		X-Content-Type-Options "nosniff"
		Referrer-Policy "no-referrer"
	}
	reverse_proxy 127.0.0.1:8787
}
EOF
  systemctl enable caddy
  systemctl restart caddy
fi

chmod +x "$APP_DIR/deploy/vps/backup.sh"
cat > /etc/cron.d/xuongvideo-backup <<EOF
0 3 * * * $APP_USER $APP_DIR/deploy/vps/backup.sh >> /var/log/xuongvideo-backup.log 2>&1
EOF
chmod 644 /etc/cron.d/xuongvideo-backup

if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw allow 22/tcp
fi

echo "▶ 8/9 Kiểm tra nội bộ..."
sleep 4
LOCAL_HEALTH="$(curl -fsS http://127.0.0.1:8787/api/health || true)"
if [ -z "$LOCAL_HEALTH" ]; then
  echo "⚠️  Server nội bộ chưa phản hồi. Xem log: journalctl -u xuongvideo -n 80 --no-pager"
else
  echo "   Nội bộ: $LOCAL_HEALTH"
fi

echo "▶ 9/9 Kiểm tra qua domain..."
PUBLIC_HEALTH="$(curl -fsS "https://$DOMAIN/api/health" || curl -fsS "http://$DOMAIN/api/health" || true)"
if [ -z "$PUBLIC_HEALTH" ]; then
  echo "⚠️  Chưa truy cập được https://$DOMAIN/api/health"
  echo "    Kiểm tra: DNS trỏ đúng IP VPS, cổng 80/443 đã mở ở firewall nhà cung cấp."
else
  echo "   Public: $PUBLIC_HEALTH"
fi

echo ""
echo "✅ Cài đặt xong."
echo "   Domain : https://$DOMAIN"
echo "   Admin  : grep ADMIN_SECRET $APP_DIR/server/.env.production"
echo "   Lệnh   : systemctl status xuongvideo | journalctl -u xuongvideo -f"
echo ""
echo "   Sau khi https://$DOMAIN/api/health trả \"ok\":true, cập nhật"
echo "   desktop/license-server.txt = https://$DOMAIN rồi build lại bộ cài desktop."
