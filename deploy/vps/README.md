# Triển khai máy chủ bản quyền trên VPS (Ubuntu/Debian)

Mô hình: **VPS chỉ làm máy chủ bản quyền + Admin**. Khách cài app desktop, video/Copilot/FFmpeg chạy trên máy khách. Domain trỏ về VPS, HTTPS tự động bằng Caddy (hoặc nginx + Certbot nếu VPS đã có nginx).

## VPS hiện tại (đã cài xong)

| Hạng mục | Giá trị |
| --- | --- |
| Domain | `https://xuong-video-ai-beta.duckdns.org` |
| IP | `103.167.89.125` |
| SSH | alias `ubm-vps`, user `root` |
| Web server | nginx 1.24 + Certbot (Let's Encrypt) |
| App | `/opt/xuongvideo` · systemd `xuongvideo` · cổng nội bộ `8787` |
| Mã Admin | `/root/xuongvideo-admin.txt` (quyền 600) |
| Sao lưu | `/opt/xuongvideo/backups/` · cron 03:00 · giữ 30 ngày |
| Cập nhật | `powershell -File deploy\vps\deploy.ps1` |

> VPS này còn chạy website `umbomilk-nhansu-diemdanh.duckdns.org`. nginx dùng `server_name` riêng nên hai site không ảnh hưởng nhau.

## 1. Chọn VPS

| Hạng mục | Tối thiểu | Khuyến nghị |
| --- | --- | --- |
| CPU | 1 vCPU | 1–2 vCPU |
| RAM | 1 GB | 2 GB |
| Ổ cứng | 10 GB SSD | 20 GB SSD |
| Hệ điều hành | Ubuntu 22.04 / 24.04 | Ubuntu 24.04 LTS |
| Băng thông | Không giới hạn | Không giới hạn |

Máy chủ bản quyền rất nhẹ (Node + SQLite), không render video nên không cần cấu hình cao.

## 2. Trỏ domain về VPS

Đăng nhập [duckdns.org](https://www.duckdns.org), cập nhật `current ip` của `xuong-video-ai-beta` thành **IP VPS**.

Hoặc dùng lệnh (thay `TOKEN`):

```
https://www.duckdns.org/update?domains=xuong-video-ai-beta&token=TOKEN&ip=IP_VPS
```

Kiểm tra từ máy Windows:

```powershell
Resolve-DnsName xuong-video-ai-beta.duckdns.org -Type A
```

Phải ra IP VPS. DNS DuckDNS thường cập nhật sau 1–2 phút.

## 3. Đóng gói và upload

Trên máy Windows:

```powershell
powershell -ExecutionPolicy Bypass -File deploy\vps\pack.ps1
```

Tạo `release\xuongvideo-vps.tar.gz`. Sau đó:

```powershell
scp release\xuongvideo-vps.tar.gz root@IP_VPS:/tmp/
scp deploy\vps\install.sh root@IP_VPS:/tmp/
ssh root@IP_VPS
```

**Cách nhanh (đóng gói + upload + cài + kiểm tra trong 1 lệnh):**

```powershell
powershell -ExecutionPolicy Bypass -File deploy\vps\deploy.ps1
```

Mặc định dùng SSH alias `ubm-vps` (`~/.ssh/config` → `root@103.167.89.125`) và domain `xuong-video-ai-beta.duckdns.org`. Đổi bằng tham số:

```powershell
powershell -ExecutionPolicy Bypass -File deploy\vps\deploy.ps1 -SshTarget root@103.167.89.125 -Domain xuong-video-ai-beta.duckdns.org
```

## 4. Cài trên VPS

```bash
bash /tmp/install.sh xuong-video-ai-beta.duckdns.org
```

Script tự động:

1. Cài Node.js 22, sqlite3.
2. Tự nhận diện web server: VPS trống → cài **Caddy**; VPS đã có **nginx** → cấu hình nginx + **Certbot** cho đúng domain.
3. Tạo user `xuongvideo`, giải nén vào `/opt/xuongvideo`.
4. `npm ci --omit=dev` + tạo Prisma client cho Linux.
5. Sinh `server/.env.production` với secret ngẫu nhiên, đặt `PUBLIC_BASE_URL=https://<domain>`.
6. Tạo database `server/prisma/prod.db` từ mẫu (nếu chưa có) và chạy `prisma db push` cập nhật cấu trúc — giữ nguyên dữ liệu khi nâng cấp.
7. Đăng ký systemd `xuongvideo` (tự chạy lại khi lỗi/reboot).
8. Cấu hình HTTPS cho domain (Let's Encrypt).
9. Đặt cron sao lưu 03:00 hằng ngày.

> **VPS đã chạy website khác (ví dụ `umbomilk-nhansu-diemdanh.duckdns.org`)**: script chỉ **thêm** file `/etc/nginx/sites-available/xuongvideo` và xin chứng chỉ riêng cho domain mới, không sửa/xóa site cũ. App của Xưởng Video AI chạy cổng nội bộ `8787` nên không xung đột.

Mã Admin in ra ở cuối và lưu tại `/root/xuongvideo-admin.txt` (quyền 600). **Lưu mã này ngay** — dùng để đăng nhập Admin Panel lần đầu, sau đó bật 2FA.

## 5. Kiểm tra

```bash
curl -s https://xuong-video-ai-beta.duckdns.org/api/health
systemctl status xuongvideo --no-pager
journalctl -u xuongvideo -n 50 --no-pager
```

Kết quả health phải có `"ok":true` và `"licenseMode":"AUTHORITY"`.

Nếu Caddy chưa lấy được chứng chỉ: kiểm tra cổng 80/443 đã mở ở firewall của nhà cung cấp VPS (Security Group / Firewall), và DNS đã đúng IP.

## 6. Trỏ bộ cài desktop về VPS

Sửa `desktop/license-server.txt`:

```
https://xuong-video-ai-beta.duckdns.org
```

Rồi build lại:

```powershell
npm run desktop:build
```

Gửi khách `release\MrThien-XuongVideoAI-Setup-1.0.0.exe`. Mỗi máy khách sẽ xác thực Key với VPS, HWID khóa theo phần cứng.

## 7. Phát hành Key cho khách

> ⚠️ Key phải phát hành trên **Admin Panel của VPS** (`https://xuong-video-ai-beta.duckdns.org`).
> Key tạo trên app chạy ở máy Windows chỉ nằm trong database máy đó — khách sẽ không kích hoạt được.

1. Mở `https://xuong-video-ai-beta.duckdns.org` → **Đăng nhập Admin** bằng mã trong `/opt/xuongvideo/server/.env.production` (hoặc `/root/xuongvideo-admin.txt` khi cài mới).
2. Nhập thêm **mã 6 số 2FA** (đã bật sẵn; QR lưu tại `.secrets/vps-admin-2fa-qr.png` trên máy Windows).
3. **Admin → License Keys** → phát hành Key theo gói, gửi khách.
4. Khách nhập Key trong app desktop → máy tự gắn HWID.

### Quản trị kho proxy & tài khoản Muse (gói Vĩnh Viễn)

Trang **Proxy 24/7** và **Tài khoản Muse** cần một phiên License. Dùng **Key nội bộ** (LIFETIME) đã tạo sẵn, lưu tại `.secrets/vps-internal-key.txt` trên máy Windows:

1. Mở web VPS → dán Key nội bộ → **Kích hoạt** (HWID gắn với trình duyệt đang dùng trên VPS — đừng xóa dữ liệu trình duyệt đó).
2. **Proxy 24/7** → **Nhập proxy** để tạo kho proxy của máy chủ.
3. **Tài khoản Muse** → **Thêm tài khoản** để tạo tài khoản admin cấp cho khách Vĩnh Viễn.
4. **Admin → Proxy & Hạn mức** → chọn Key khách → **Cấp proxy** (hạn mức mặc định: Trial 1 · 1 tháng 5 · 3 tháng 15 · 1 năm 30 · Vĩnh Viễn 100).
5. Khách Vĩnh Viễn nhận tài khoản Muse dạng **Admin** (ẩn mật khẩu, chỉ đọc); khách gói khác tự tạo tài khoản và gắn proxy admin cấp.

> Key nội bộ **không gửi khách**. Không kích hoạt nó trên máy khác (sẽ báo sai HWID).


## 8. Vận hành

| Việc | Lệnh |
| --- | --- |
| Xem log | `journalctl -u xuongvideo -f` |
| Khởi động lại | `systemctl restart xuongvideo` |
| Trạng thái | `systemctl status xuongvideo` |
| Sao lưu tay | `/opt/xuongvideo/deploy/vps/backup.sh` |
| Nơi sao lưu | `/opt/xuongvideo/backups/` (giữ 30 ngày) |
| Nâng cấp | upload tarball mới rồi chạy lại `install.sh` (giữ DB + env cũ) |
| Đổi domain | sửa `PUBLIC_BASE_URL` trong `server/.env.production`, sửa `/etc/nginx/sites-available/xuongvideo`, `systemctl restart xuongvideo nginx` |

## 9. Lưu ý bảo mật

- Chỉ mở cổng **22 (SSH), 80, 443**. Không mở 8787 ra ngoài (nginx proxy nội bộ).
- Nên đăng nhập SSH bằng key, tắt mật khẩu root.
- **2FA Admin đã bật** — sao lưu `.secrets/vps-admin-2fa.json` (secret + 8 mã khôi phục) ra nơi an toàn. Nếu mất điện thoại, chạy `node server/scripts/reset-admin-2fa.mjs` trên VPS rồi bật lại.
- Bản beta trước đây chạy HTTP ở nhà — sau khi lên VPS dùng HTTPS, License Key và 2FA được mã hóa trên đường truyền.
- Máy Windows ở nhà có thể tắt mở cổng 80/8787; PM2 chỉ cần cho việc phát triển.

## 10. Xử lý sự cố

| Hiện tượng | Nguyên nhân thường gặp |
| --- | --- |
| Certbot/nginx báo lỗi chứng chỉ | DNS chưa trỏ đúng IP VPS, hoặc cổng 80 bị firewall chặn |
| `502 Bad Gateway` | service `xuongvideo` chưa chạy: `journalctl -u xuongvideo -n 80` |
| `PrismaClientInitializationError` | chưa chạy `npx prisma generate` hoặc thiếu `openssl` |
| App desktop báo `LICENSE_SERVER_UNREACHABLE` | domain/HTTPS chưa đúng, hoặc `license-server.txt` còn `http://` cũ |
| Quên mã Admin | `grep ADMIN_SECRET /opt/xuongvideo/server/.env.production` |
| Mất mã 2FA | `node server/scripts/reset-admin-2fa.mjs` (chạy trong `/opt/xuongvideo`) |
| Quên HWID key nội bộ | Admin Panel → Key nội bộ → **Reset HWID**, rồi kích hoạt lại trên trình duyệt VPS |
