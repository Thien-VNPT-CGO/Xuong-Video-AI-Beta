# Mr. Thiên — Xưởng Video AI

Nền tảng web thương mại để sản xuất video hàng loạt: khóa License theo máy (HWID), xưởng viết kịch bản AI đa luồng, kho tài khoản Muse gộp thành API Gateway, proxy xoay 24/7 và bảng chạy render/ghép video tự động bằng FFmpeg.

Giao diện 100% tiếng Việt, theme **Modern Orange Studio** (cam `#FF6A00` → `#FFF5EB`), glassmorphism, responsive desktop → mobile.

---

## 1. Tính năng chính

### License & HWID
- Mỗi Key khóa cứng **1 máy** theo HWID; kích hoạt lần đầu sẽ gắn vĩnh viễn vào máy đó.
- Đếm ngược hạn dùng realtime + tổng thời gian hoạt động (uptime) trên thanh topbar.
- Admin phát hành key theo gói, reset HWID, gia hạn, thu hồi/mở khóa, ghi chú, xóa key.
- 5 gói: Trial 3 ngày (liên hệ Zalo **0941 615 312** để nhận Key), Starter 1 tháng, Pro 3 tháng, Studio 1 năm, VIP Lifetime.

### Xưởng kịch bản Muse AI (Script Studio)
- **Nguồn duy nhất: Muse AI.** Không tích hợp Gemini, OpenAI, Claude, DeepSeek, Grok hay bất kỳ AI bên ngoài nào.
- **Cần Muse API.** Muse hiện chưa mở API công khai, nên khi chưa cấu hình endpoint, màn hình hiển thị hướng dẫn dùng **Muse Copilot** — không sinh kịch bản giả, không gọi AI khác. Khi admin cấu hình `MUSE_SCRIPT_ENDPOINT`, công cụ tự bật lại đầy đủ.
- Kịch bản được sinh bằng tài khoản Muse trong pool, đi qua proxy đã gán cho tài khoản đó.
- Chế độ **Video** hoặc **Bộ ảnh**; N sản phẩm = N luồng kịch bản độc lập.
- 2 / 3 / 5 / 8 / 10 cảnh mỗi luồng; mỗi cảnh có mô tả tiếng Việt, lời thoại và **prompt điện ảnh tiếng Anh** có thể sửa trực tiếp.
- Viết lại cảnh bằng Muse AI, thêm/xóa cảnh, copy prompt.
- Tỷ lệ 9:16, 16:9, 4:3, 3:4, 1:1; độ phân giải 1080p / 1440p / 4K.
- Thời lượng đơn cảnh 5/8/10/15 giây **hoặc** tự ghép 20–60 giây (auto-merge).
- Xuất **JSON / CSV / TXT**; đẩy thẳng sang bảng chạy hàng loạt.
- Theo dõi token vào/ra và tổng token (chi phí token = 0 vì dùng gói Muse).

### Muse Copilot (thủ công, có kiểm soát)
- Mở **cửa sổ Chrome/Edge hiển thị** với profile riêng của tool; bạn tự đăng nhập Muse, không lưu mật khẩu Muse.
- Tool **không chạy ẩn, không stealth, không tự bấm tạo video, không dùng proxy để đổi vùng tài khoản Muse**.
- Soạn **khung prompt** tiếng Anh từ mô tả tiếng Việt (số cảnh, tỷ lệ, thời lượng, phong cách); bạn sửa và dán vào Muse.
- Theo dõi thư mục tải xuống, tự nhập video Muse vừa tải về; hỗ trợ nhập theo đường dẫn và tải video lên.
- Kho clip có **xem trước trong tool**, chọn nhiều clip và ghép thành video hoàn chỉnh bằng FFmpeg, sau đó tải về.
- Video lạ (MOV/WEBM/MKV/AVI) được chuyển sang MP4 H.264/AAC để phát trực tiếp trên trình duyệt.

### Proxy 24/7
- Nhập hàng loạt: `ip:port`, `ip:port:user:pass`, `http(s)://user:pass@ip:port`, `socks5://ip:port`.
- Gắn nhãn vùng: US, SG, UK, JP, DE, CA, AU, FR, NL, TH, ID, PH, IN, KR, HK, TW, VN.
- Health-check định kỳ, tự cách ly proxy die, failover sang proxy sạch.
- **Proxy sống luôn xếp trên proxy lỗi**; giao diện chia tab Tất cả / Hoạt động / Live / Chậm / Lỗi với số lượng từng nhóm.
- Nút **Thử lại proxy lỗi**: proxy hồi phục tự trở về nhóm hoạt động và được đẩy lên đầu danh sách.
- Xoay theo **chu kỳ phút** và/hoặc **sau N job**; cooldown ngẫu nhiên; giới hạn ping.
- Cân bằng tài khoản: `ROUND_ROBIN`, `LEAST_LOADED`, `STICKY_REGION`.
- Nhật ký xoay/gán/failover realtime; đếm ngược lần xoay kế tiếp.

### Tài khoản Muse & API Gateway
- Kho tài khoản Muse với trạng thái online/offline/cooldown, gán proxy riêng, bật/tắt pool, kiểm tra tài khoản, xoay proxy.
- **Đăng nhập Muse bằng email + mật khẩu hoặc OTP email.** Hệ thống gọi endpoint Muse qua proxy của tài khoản, nhận session token, mã hóa AES-256-GCM và tự dùng lại cho các job sau.
- Session hết hạn sẽ được tự đăng nhập lại bằng mật khẩu đã lưu; tài khoản OTP được đánh dấu “Chưa đăng nhập” cho tới khi nhập mã.
- Gộp toàn bộ kho tài khoản thành **một API sản xuất duy nhất**.
- Gateway Key có rate limit, bật/khóa/tạo lại/xóa; xác thực `Authorization: Bearer gwk_...`.
- Endpoint: `/video/create`, `/video/batch`, `/jobs/:jobId`, `/accounts/status`.
- Playground gửi request thật và poll trạng thái job; nhật ký request (endpoint, latency, tài khoản, mã lỗi).

### Bảng chạy hàng loạt (Batch Runner)
- **Cần Muse API** (chưa mở công khai). Khi thiếu cấu hình, màn hình hướng dẫn ghép video qua **Muse Copilot** thay vì tạo job giả.
- Hàng đợi job realtime (WebSocket), giới hạn job song song.
- Mỗi job được điều phối tới 1 tài khoản Muse + proxy riêng.
- Render từng cảnh, tự retry, tự ghép 20–60 giây bằng FFmpeg, lấp khoảng lặng nếu thiếu tiếng.
- Tạm dừng / tiếp tục / chạy lại / hủy / xóa job; retry toàn bộ job lỗi.
- Xem timeline từng cảnh, xem/tải video kết quả.

### Admin Panel
- Thống kê key, doanh thu ước tính, tài khoản Muse, job, token & chi phí.
- Phát hành key theo gói (tối đa 200 key/lần), copy/tải danh sách.
- Bảng key có lọc trạng thái/gói, tìm kiếm, phân trang, reset HWID, gia hạn, thu hồi, ghi chú.

---

## 2. Công nghệ

| Thành phần | Công nghệ |
| --- | --- |
| Frontend | React 18, Vite 6, TypeScript, lucide-react |
| Backend | Node.js, Fastify 5, TypeScript, Prisma 6 + SQLite |
| Realtime | WebSocket (`@fastify/websocket`) |
| Hàng đợi | `p-queue`, `node-cron` |
| Bảo mật | JWT, AES-256-GCM |
| Render | FFmpeg / FFprobe |

---

## 3. Yêu cầu hệ thống

- **Node.js 20+** (khuyến nghị 22 hoặc 24 LTS) và npm 10+.
- **FFmpeg + FFprobe** có trong `PATH` (hoặc cấu hình `FFMPEG_PATH`, `FFPROBE_PATH`).
- Windows, macOS hoặc Linux.

Kiểm tra nhanh:

```bash
node -v
npm -v
ffmpeg -version
ffprobe -version
```

---

## 4. Cài đặt & chạy

```bash
# 1. Cài dependency cho cả server và client (npm workspaces)
npm install

# 2. Tạo database SQLite + bảng
npm run db:push

# 3. Tạo cấu hình mặc định (chưa có key/proxy/tài khoản nào)
npm run db:seed

# 4. Chạy dev: API 8787 + web 5173
npm run dev
```

Mở **http://localhost:5173**.

Hoặc chạy gộp 3 bước đầu:

```bash
npm run setup
npm run dev
```

### Dữ liệu ban đầu

Sau `npm run setup` và `npm run db:seed`, database chỉ có cấu hình xoay proxy mặc định — **không có sẵn key, proxy, tài khoản Muse hay Gateway Key giả**.

1. Đăng nhập trang **Quản Trị** bằng `ADMIN_SECRET` trong `server/.env` (mặc định khi phát triển: `MRTHIEN-ADMIN-2027`; production bắt buộc đổi).
2. Tạo **License Key** thật cho khách.
3. Nhập **Proxy thật** ở trang Proxy (health-check chạy thật ngay sau khi nhập).
4. Thêm **tài khoản Muse thật** và đăng nhập bằng email/mật khẩu hoặc OTP.

### Bật xác thực 2 lớp (2FA) cho Admin

Vào **Quản Trị → Cấu hình hệ thống → Xác thực 2 lớp (2FA)**:

1. Bấm **Bật 2FA**, quét mã QR bằng Google Authenticator / Authy / Microsoft Authenticator.
2. Nhập mã 6 số ứng dụng hiển thị để xác nhận.
3. Lưu **8 mã khôi phục** hiện ra (mỗi mã dùng 1 lần) — dùng khi mất điện thoại.
4. Lần đăng nhập Admin sau cần thêm mã 2FA; mã TOTP cũ không dùng lại được.

Tắt 2FA cũng tại khối này, cần nhập mã 2FA hiện tại hoặc một mã khôi phục. Bí mật 2FA được mã hóa AES-256-GCM trong database, không ghi ra file `.env` hay trả về trình duyệt.

Nếu mất cả điện thoại và mã khôi phục, chạy trên máy chủ để gỡ 2FA (cần quyền truy cập database):

```powershell
cd server
node --env-file=.env.production scripts/reset-admin-2fa.mjs
```


> Production không tạo bất kỳ dữ liệu mẫu nào; nếu thiếu cấu hình Muse, hệ thống trả lỗi rõ ràng thay vì sinh dữ liệu giả.

### Cấu hình `.env`

File mẫu: `server/.env.example`. Các biến chính:

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `PORT` | `8787` | Cổng API |
| `HOST` | `0.0.0.0` | Địa chỉ bind |
| `NODE_ENV` | `development` | Môi trường |
| `DATABASE_URL` | `file:./dev.db` | SQLite, file nằm tại `server/prisma/dev.db` |
| `JWT_SECRET` | tự sinh | Khóa ký JWT |
| `MASTER_ENCRYPTION_KEY` | tự sinh | Khóa AES-256-GCM |
| `ADMIN_SECRET` | `MRTHIEN-ADMIN-2027` (dev) | Mã đăng nhập Admin. Production bắt buộc đổi, ≥ 16 ký tự |
| `MUSE_SCRIPT_ENDPOINT` | *(trống)* | Endpoint Muse AI dùng để sinh kịch bản (bắt buộc cho Script Studio) |
| `MUSE_SCRIPT_API_KEY` | *(trống)* | Khóa gọi Muse API (nếu có). Trống = dùng token của tài khoản Muse trong pool |
| `MUSE_SCRIPT_MODEL` | `muse-ai` | Tên model Muse dùng cho kịch bản |
| `MUSE_SCRIPT_TIMEOUT_MS` | `90000` | Timeout gọi Muse API |
| `MUSE_LOGIN_ENDPOINT` | *(trống)* | Endpoint đăng nhập Muse bằng email + mật khẩu (bắt buộc nếu dùng mật khẩu) |
| `MUSE_OTP_REQUEST_ENDPOINT` | *(trống)* | Endpoint yêu cầu Muse gửi OTP về email |
| `MUSE_OTP_VERIFY_ENDPOINT` | *(trống)* | Endpoint xác thực mã OTP và trả session token |
| `MUSE_LOGIN_API_KEY` | *(trống)* | Khóa phụ (nếu endpoint đăng nhập yêu cầu) |
| `MUSE_SESSION_TTL_MINUTES` | `720` | Thời hạn phiên Muse khi endpoint không trả `expires_in` |
| `MUSE_VIDEO_ENDPOINT` | *(trống)* | Endpoint tạo video Muse (bắt buộc để chạy Batch) |
| `MUSE_VIDEO_STATUS_ENDPOINT` | *(trống)* | Endpoint theo dõi job video Muse; hỗ trợ `{jobId}` trong URL |
| `MUSE_VIDEO_API_KEY` | *(trống)* | Khóa gọi Muse Video API. Trống = dùng session tài khoản trong pool |
| `MUSE_VIDEO_MODEL` | `muse-video` | Tên model video Muse |
| `MUSE_VIDEO_TIMEOUT_MS` | `120000` | Timeout mỗi request tạo/tải video |
| `MUSE_VIDEO_POLL_INTERVAL_MS` | `4000` | Chu kỳ poll trạng thái job video |
| `MUSE_VIDEO_MAX_WAIT_MS` | `900000` | Thời gian chờ tối đa cho một cảnh video |
| `CORS_ORIGINS` | *(trống)* | Danh sách domain được gọi API khác gốc, phân tách dấu phẩy. Trống = chỉ cùng domain |
| `TRUST_PROXY` | `true` ở production | Tin header `X-Forwarded-*` khi chạy sau Nginx/Caddy/Tunnel |
| `FFMPEG_PATH` | `ffmpeg` | Đường dẫn FFmpeg |
| `FFPROBE_PATH` | `ffprobe` | Đường dẫn FFprobe |
| `COPILOT_BROWSER_PATH` | tự dò | Đường dẫn Chrome/Edge cho Muse Copilot; trống = tự tìm bản đã cài |
| `COPILOT_URL` | `https://muse.ai/` | Trang Muse mở khi bấm “Mở Muse” |
| `COPILOT_DOWNLOAD_DIR` | `~/Downloads` | Thư mục tool theo dõi video tải về |
| `COPILOT_PROFILE_DIR` | `server/data/copilot-profile` | Profile trình duyệt riêng, giữ phiên đăng nhập Muse |
| `COPILOT_WATCH` | `true` | Tự bật theo dõi thư mục tải xuống khi server khởi động |
| `PUBLIC_BASE_URL` | `http://localhost:8787` | Base URL tuyệt đối cho media trong API Gateway |

Nếu để trống `JWT_SECRET` / `MASTER_ENCRYPTION_KEY`, server tự sinh và lưu tại `server/.secrets.json` (không commit file này khi triển khai thật).

---

## 5. Muse AI (nguồn AI duy nhất)

Toàn bộ kịch bản và video chỉ chạy qua Muse AI; không có nhà cung cấp AI nào khác trong mã nguồn. Không có chế độ mô phỏng: thiếu cấu hình Muse thì hệ thống trả lỗi `MUSE_*_NOT_CONFIGURED` thay vì sinh dữ liệu giả.

### Đăng nhập tài khoản Muse
Mỗi tài khoản Muse chọn một trong ba giao thức:

| Giao thức | Dữ liệu lưu | Luồng |
| --- | --- | --- |
| **Email + mật khẩu** | Mật khẩu mã hóa AES-256-GCM | Gọi `MUSE_LOGIN_ENDPOINT` qua proxy → nhận token → tự đăng nhập lại khi hết hạn |
| **OTP email** | Không lưu OTP | Gọi `MUSE_OTP_REQUEST_ENDPOINT` → nhập mã trong UI → gọi `MUSE_OTP_VERIFY_ENDPOINT` → nhận token |
| **Session** | Token/cookie mã hóa | Dán session có sẵn; hệ thống dùng lại tới khi hết hạn |

API nội bộ:
- `POST /api/v1/muse/accounts/:id/login` — `{ "password": "..." }` (bỏ trống để dùng mật khẩu đã lưu)
- `POST /api/v1/muse/accounts/:id/otp/request`
- `POST /api/v1/muse/accounts/:id/otp/verify` — `{ "code": "123456" }`
- `POST /api/v1/muse/accounts/:id/logout`

Nhập hàng loạt hỗ trợ `email | mật khẩu`, `email | OTP`, `email:mật-khẩu` và JSON `{ "email": "...", "password": "..." }`.

> **Quan trọng:** muse.ai không có API đăng nhập công khai. Khi `MUSE_LOGIN_ENDPOINT` chưa cấu hình, nút đăng nhập mật khẩu/OTP trong tool sẽ **không gọi được** — giao diện tự chuyển sang khối **đăng nhập thủ công qua Muse Copilot** (mở Chrome hiển thị, bạn tự đăng nhập Muse). Muốn dùng đăng nhập tự động thì cần một endpoint Muse thật do bạn kiểm soát.

### Cấu hình endpoint Muse
Điền các biến sau trong `server/.env` (hoặc `.env.production`) rồi khởi động lại server:

```env
# Sinh kịch bản
MUSE_SCRIPT_ENDPOINT=https://<muse-api>/<duong-dan-sinh-kich-ban>
MUSE_SCRIPT_API_KEY=<khoa-neu-co>
MUSE_SCRIPT_MODEL=muse-ai
# Đăng nhập tài khoản
MUSE_LOGIN_ENDPOINT=https://<muse-api>/<duong-dan-dang-nhap>
MUSE_OTP_REQUEST_ENDPOINT=https://<muse-api>/<duong-dan-gui-otp>
MUSE_OTP_VERIFY_ENDPOINT=https://<muse-api>/<duong-dan-xac-thuc-otp>
# Tạo video
MUSE_VIDEO_ENDPOINT=https://<muse-api>/<duong-dan-tao-video>
MUSE_VIDEO_STATUS_ENDPOINT=https://<muse-api>/<duong-dan-trang-thai>/{jobId}
MUSE_VIDEO_API_KEY=<khoa-neu-co>
```

- Kịch bản được gửi tới Muse API kèm tài khoản Muse trong pool và proxy đã gán.
- Adapter kịch bản: `server/src/modules/scripts/muse.engine.ts` (`callMuseScript`).
- Adapter video: `server/src/modules/muse/muse.video.ts` (`renderSceneViaMuse`) — nhận `videoUrl` trực tiếp hoặc `jobId` + poll `MUSE_VIDEO_STATUS_ENDPOINT`.
- Khi tài liệu Muse có định dạng request/response khác, chỉ cần chỉnh mapping trong hai file trên.

### Muse Copilot (khi Muse không có API công khai)
Muse Copilot là luồng **người dùng chủ động**, dành cho trường hợp tài khoản Muse không có API chính thức:

1. Bấm **Mở Muse** → tool mở Chrome/Edge **có cửa sổ hiển thị** với profile riêng (`server/data/copilot-profile`).
2. Bạn tự đăng nhập Muse và tự bấm tạo video/ảnh trong giao diện Muse.
3. Ở tool, nhập chủ đề → **Soạn prompt** → sửa prompt → copy và dán vào Muse.
4. Tải video Muse về thư mục Downloads; tool tự nhập clip mới (hoặc dùng **Nhập video mới nhất**, **Nhập theo đường dẫn**, **Tải video lên**).
5. Xem trước clip trong tool, tick chọn nhiều clip → **Ghép clip** → xem video hoàn chỉnh và tải về.

Nguyên tắc cố định:
- Không headless, không stealth, không giả lập hành vi người dùng, không tự động bấm tạo video.
- Không dùng proxy để đổi vùng/địa lý tài khoản Muse hay lách giới hạn của Muse.
- Tool chỉ chuẩn bị prompt và xử lý video **bạn đã tải về**; nội dung sáng tạo do Muse tạo.
- Cửa sổ Muse mở trên **máy đang chạy server**. Muốn thấy cửa sổ, hãy chạy tool trên chính máy bạn; máy đó cần phiên Windows đang đăng nhập và mở khóa. Truy cập qua domain/tunnel từ máy khác chỉ điều khiển được tool, không nhìn thấy cửa sổ Chrome trên máy chủ.

API nội bộ (yêu cầu License token):
- `GET /api/v1/copilot/status` — trạng thái trình duyệt, thư mục tải xuống, theo dõi.
- `POST /api/v1/copilot/launch` / `POST /api/v1/copilot/close`
- `POST /api/v1/copilot/watch/start` / `POST /api/v1/copilot/watch/stop`
- `POST /api/v1/copilot/prompts` — ghép khung prompt theo mô tả.
- `GET /api/v1/copilot/clips`, `POST /api/v1/copilot/clips/import`, `POST /api/v1/copilot/clips/upload`, `POST /api/v1/copilot/clips/stitch`, `DELETE /api/v1/copilot/clips/:id`

### Hành vi khi thiếu cấu hình
- Script Studio: `503 MUSE_SCRIPT_NOT_CONFIGURED` nếu chưa có `MUSE_SCRIPT_ENDPOINT`.
- Batch: `503 MUSE_VIDEO_NOT_CONFIGURED` nếu chưa có `MUSE_VIDEO_ENDPOINT`; job không được tạo.
- Đăng nhập/OTP: `503 MUSE_LOGIN_NOT_CONFIGURED` / `MUSE_OTP_NOT_CONFIGURED` nếu thiếu endpoint tương ứng.
- Proxy: health-check luôn gọi thật qua proxy, không sinh dữ liệu ngẫu nhiên.

---

## 6. Triển khai production

Production là chế độ nghiêm ngặt:

- Bắt buộc `NODE_ENV=production`.
- Bắt buộc `ADMIN_SECRET` riêng (≥ 16 ký tự), không dùng mã mặc định.
- Bắt buộc `PUBLIC_BASE_URL` là domain công khai (không phải localhost).
- Database production trống — Admin tự tạo key, nhập proxy và tài khoản Muse thật.
- Không có video giả: khi chưa cấu hình Muse Video API, job batch báo lỗi rõ ràng.

### Bước 1 — Tạo cấu hình production

```bash
npm run env:prod
```

Lệnh tạo `server/.env.production` với `JWT_SECRET`, `MASTER_ENCRYPTION_KEY`, `ADMIN_SECRET` ngẫu nhiên (lưu mã Admin in ra ở nơi an toàn), database riêng `server/prisma/prod.db`.

Sau đó sửa trong `server/.env.production`:

- `PUBLIC_BASE_URL=http://xuong-video-ai-beta.duckdns.org`
- Các `MUSE_SCRIPT_ENDPOINT`, `MUSE_LOGIN_ENDPOINT`, `MUSE_OTP_REQUEST_ENDPOINT`, `MUSE_OTP_VERIFY_ENDPOINT`, `MUSE_VIDEO_ENDPOINT`, `MUSE_VIDEO_STATUS_ENDPOINT` theo tài liệu Muse thật.
- `HOST=127.0.0.1` nếu chạy sau reverse proxy/tunnel (khuyến nghị).

### Bước 2 — Tạo database production & build

```bash
npm run db:push:prod
npm run build
npm run start:prod
```

Mở `http://127.0.0.1:8787` (trong máy chủ) và đăng nhập Admin bằng `ADMIN_SECRET`.

### Bước 3 — Chạy 24/7 trên Windows (máy hiện tại)

```powershell
# PowerShell Administrator
powershell -ExecutionPolicy Bypass -File deploy\windows\install-pm2-startup.ps1
```

Script cài PM2, chạy app nền, tự khởi động cùng Windows và ghi log vào `logs\`.

- `pm2 status` — trạng thái
- `pm2 logs mrthien-xuong-video-ai` — log realtime
- `pm2 restart mrthien-xuong-video-ai` — sau khi build lại

### Bước 4 — Đưa ra Internet

Chọn một trong hai mô hình:

| Mô hình | Phù hợp | Tệp mẫu |
| --- | --- | --- |
| **Cloudflare Tunnel** (máy Windows nội bộ + domain HTTPS) | Máy chạy 24/7 tại nhà/công ty, không mở cổng router | `deploy/cloudflared/config.yml.example` |
| **VPS làm reverse proxy** (Nginx/Caddy → máy chạy app) | Có VPS Linux/Windows riêng | `deploy/reverse-proxy/Caddyfile.example`, `deploy/reverse-proxy/nginx.conf.example` |

Nếu chạy app trực tiếp trên VPS: đặt `HOST=0.0.0.0`, mở firewall đúng cổng, dùng Caddy/Nginx để có HTTPS. Nếu app chạy trên máy Windows và VPS chỉ trung chuyển, giữ `HOST=127.0.0.1` và dùng tunnel/VPN nội bộ.

> `PUBLIC_BASE_URL` phải đúng domain khách truy cập, vì API Gateway dùng nó để trả URL video tuyệt đối.

### Bước 5 — Sao lưu & vận hành

```powershell
powershell -ExecutionPolicy Bypass -File deploy\windows\backup.ps1
powershell -ExecutionPolicy Bypass -File deploy\windows\register-backup-task.ps1 -Time 03:00
```

- Sao lưu an toàn khi server đang chạy (SQLite `VACUUM INTO`) vào `backups\`, kèm `.env.production` và `.secrets.json`; giữ 30 ngày.
- Không sao lưu `prod.db` bằng cách copy thủ công khi server đang ghi.
- Nâng cấp: `npm run build` → `pm2 restart mrthien-xuong-video-ai`.

### Kiểm tra production nhanh

```bash
curl http://127.0.0.1:8787/api/health
```

Kết quả phải có `"museScriptConfigured"` và `"museVideoConfigured"`. Nếu server báo lỗi khởi động về `ADMIN_SECRET` hoặc `PUBLIC_BASE_URL`, sửa đúng như thông báo rồi chạy lại.

---

## 6B. Bản cài Desktop (Electron) — gửi khách hàng

Ngoài bản web, dự án đóng gói được **app Windows (.exe)** để gửi khách. Mỗi máy khách chạy server nội bộ riêng, mở cửa sổ ứng dụng, xử lý video bằng FFmpeg đi kèm và giữ dữ liệu tại `%APPDATA%\mr-thien-xuong-video-ai\runtime`.

### Cách bản quyền hoạt động trên app desktop

| Chế độ | Khi nào | Hành vi |
| --- | --- | --- |
| **AUTHORITY** (máy chủ bán hàng) | Không có `LICENSE_SERVER_URL` | Đầy đủ Admin Panel, tự phát hành Key, DB bản quyền nằm trên máy bạn |
| **CLIENT** (máy khách) | Có `LICENSE_SERVER_URL` | Không có Admin Panel; Key được xác thực tại máy chủ trung tâm của bạn, HWID lấy từ phần cứng Windows |

- Máy khách chỉ lưu **bản sao** license để hiển thị; mọi quyết định kích hoạt/gia hạn/khóa do máy chủ trung tâm quyết định.
- Mất mạng: app vẫn chạy tối đa **72 giờ** kể từ lần đồng bộ cuối, sau đó bắt buộc kết nối lại.
- Admin khóa Key hoặc reset HWID trên máy chủ → máy khách nhận hiệu lực ở lần heartbeat kế tiếp (60 giây).

### Chính sách theo gói: tài khoản Muse & proxy

| Gói | Tài khoản Muse | Proxy |
| --- | --- | --- |
| **Vĩnh Viễn (LIFETIME)** | Admin tạo & quản lý trên Admin Panel, đồng bộ về máy khách (ẩn mật khẩu, chỉ đọc) | Admin cấp theo Key, bảo hành vĩnh viễn |
| **Trial / 1 tháng / 3 tháng / 1 năm** | Khách tự tạo trong app | Admin cấp theo hạn mức gói; khách gắn vào từng tài khoản |

- Hạn mức proxy mặc định: Trial **1** · 1 tháng **5** · 3 tháng **15** · 1 năm **30** · Vĩnh Viễn **100**.
  Admin sửa được theo từng gói ở tab **Proxy & Hạn mức**, và ghi đè riêng từng Key.
- Cấp proxy: bảng Key → nút **Cấp proxy** → chọn proxy trống; thu hồi từng proxy trong cùng hộp thoại.
- Đồng bộ: proxy/tài khoản admin cấp nằm trong `entitlements` của `/license/activate` và `/license/heartbeat`.
  Máy khách upsert vào SQLite với `source=ADMIN`; proxy Admin được ưu tiên khi gán cho tài khoản.
- Thu hồi: admin gỡ proxy hoặc khóa Key → heartbeat kế tiếp máy khách xóa dữ liệu `source=ADMIN`;
  dữ liệu khách tự tạo (`source=LOCAL`) giữ nguyên.
- API admin: `GET/PUT /api/v1/license/admin/proxy-quotas`,
  `GET/POST /api/v1/license/admin/keys/:id/proxies`, `DELETE /api/v1/license/admin/keys/:id/proxies/:proxyId`.

### Chuẩn bị máy chủ bản quyền

**Máy chủ bản quyền hiện chạy trên VPS Ubuntu** — xem `deploy/vps/README.md`.

| Hạng mục | Giá trị |
| --- | --- |
| Domain | `https://xuong-video-ai-beta.duckdns.org` |
| VPS | `103.167.89.125` (Ubuntu 24.04, nginx + Certbot) |
| SSH | alias `ubm-vps` (`~/.ssh/config`), user `root` |
| App | `/opt/xuongvideo`, systemd `xuongvideo`, cổng nội bộ `8787` |
| HTTPS | Let's Encrypt, tự gia hạn (Certbot timer) |
| Sao lưu | `/opt/xuongvideo/backups/`, 03:00 hằng ngày, giữ 30 bản |
| Cập nhật | `powershell -File deploy\vps\deploy.ps1` |

VPS này còn chạy website khác (`umbomilk-nhansu-diemdanh.duckdns.org`); nginx tách site riêng theo `server_name` nên không ảnh hưởng nhau.

Nếu chạy tại máy nhà (phương án dự phòng):

1. Chạy bản server (web) trên máy của bạn ở chế độ production như mục 6, trỏ domain về máy chủ (DuckDNS + mở cổng router, hoặc Cloudflare Tunnel nếu domain nằm trên Cloudflare).
2. Sửa `desktop/license-server.txt` thành domain đó. Giá trị hiện tại:
   ```
   https://xuong-video-ai-beta.duckdns.org
   ```
   Không kèm dấu `/` cuối. File này được đóng gói vào bản cài.

#### DuckDNS + mở cổng router (nếu chạy tại nhà)

- `server/.env.production`: `HOST=0.0.0.0`, `PORT=8787`, `PUBLIC_BASE_URL=https://xuong-video-ai-beta.duckdns.org`.
- Router: chuyển tiếp **TCP 80 → 192.168.50.110:8787** (IP máy đang chạy app).
- Windows Firewall: mở inbound TCP 8787.
- Kiểm tra: `https://xuong-video-ai-beta.duckdns.org/api/health` phải trả `{"ok":true,...}`.


### Build bộ cài

```bash
# 1. Tạo database mẫu sạch (chỉ cần chạy lại khi đổi schema)
$env:DATABASE_URL='file:./template.db'; npx prisma db push --schema prisma/schema.prisma --skip-generate

# 2. Build web + đóng gói
npm run desktop:build
```

Kết quả: `release\MrThien-XuongVideoAI-Setup-1.1.1.exe`.

Tài liệu kèm theo:

- `docs\HUONG_DAN_KHACH_HANG.md` — hướng dẫn gửi khách (cài đặt, kích hoạt, dùng Copilot).
- `docs\HUONG_DAN_PHAT_HANH_VA_CAP_PHOI.md` — quy trình nội bộ: phát hành Key trên VPS, nạp/cấp proxy, tạo tài khoản Muse theo gói.

Phụ thuộc đóng gói:

- `vendor/ffmpeg/ffmpeg.exe`, `ffprobe.exe` (đi kèm app, không cần cài FFmpeg trên máy khách).
- `server/prisma/template.db` (database mẫu, tự copy sang `%APPDATA%` ở lần chạy đầu).
- `desktop/license-server.txt` (địa chỉ máy chủ bản quyền).
- `desktop/app-config.json` (endpoint + API key Muse đóng gói kèm; điền trước khi build, không commit file chứa key thật).

### Chạy thử trước khi gửi khách

```bash
npm run desktop:dev
```

- Không có `LICENSE_SERVER_URL` → chế độ AUTHORITY, menu **Ứng dụng → Sao chép mã quản trị Admin** để vào Admin Panel.
- Có `LICENSE_SERVER_URL` → chế độ CLIENT, không thấy nút Admin, Key phải được phát hành từ máy chủ bản quyền.

### Lưu ý khi phát hành

- Mỗi lần cập nhật code phải tăng `version` trong `package.json` và build lại — bản cài không tự cập nhật.
- Gỡ cài đặt **không** xóa dữ liệu trong `%APPDATA%` (giữ key, proxy, clip đã tải).
- Không đóng gói `server/.env.production` hay `.secrets.json` vào bản cài.
- Mã nguồn JS trong bản cài là dạng đọc được (không bật asar) — nếu cần che giấu thêm, bật `asar: true` và kiểm tra lại Prisma/FFmpeg.
- Copilot mở Chrome **trên máy khách** (đúng thiết kế), không headless.

---

## 7. Cấu trúc thư mục

```
.
├─ client/                    # React + Vite
│  ├─ src/
│  │  ├─ components/          # Layout, UI primitives
│  │  ├─ context/             # Auth, Toast, Confirm, Realtime
│  │  ├─ lib/                 # api, hwid, format, hooks
│  │  ├─ pages/               # Login, Studio, Copilot, Batch, Accounts, Proxies, Admin
│  │  ├─ styles/              # theme chia theo module
│  │  └─ types.ts
│  └─ dist/                   # build production
├─ server/
│  ├─ prisma/
│  │  ├─ schema.prisma
│  │  ├─ seed.ts              # chỉ tạo cấu hình mặc định, không dữ liệu mẫu
│  │  ├─ dev.db               # SQLite development
│  │  └─ prod.db              # SQLite production
│  ├─ scripts/
│  │  ├─ generate-prod-env.mjs
│  │  ├─ db-push-prod.mjs
│  │  ├─ backup-db.mjs
│  │  └─ reset-admin-2fa.mjs
│  ├─ prisma/template.db      # DB mẫu đóng gói vào app desktop
│  ├─ media/                  # video render
│  ├─ uploads/                # ảnh upload
│  ├─ data/                   # profile Copilot + tệp tạm
│  ├─ .env                    # cấu hình development
│  ├─ .env.production         # cấu hình production (tự sinh secret)
│  └─ src/
│     ├─ modules/
│     │  ├─ license/          # key, HWID, admin
│     │  ├─ script/           # Muse AI engine (sinh kịch bản)
│     │  ├─ proxy/            # import, health-check, rotation, retry-failed
│     │  ├─ copilot/          # mở Muse hiển thị, nhập clip, soạn prompt, ghép video
│     │  ├─ muse/             # accounts, gateway, playground
│     │  └─ batch/            # queue, worker, FFmpeg
│     ├─ lib/                 # auth, crypto, plans, realtime
│     ├─ config.ts
│     └─ index.ts
├─ deploy/
│  ├─ windows/                # PM2 startup, backup, Task Scheduler
│  ├─ vps/                    # Cài máy chủ bản quyền trên Ubuntu/Debian
│  ├─ duckdns/                # Kiểm tra domain + hướng dẫn mở cổng router
│  ├─ reverse-proxy/          # Caddy/Nginx mẫu
│  └─ cloudflared/            # Cloudflare Tunnel mẫu
├─ desktop/                   # Electron main + icon + license-server.txt
├─ vendor/ffmpeg/             # ffmpeg.exe, ffprobe.exe đi kèm bản cài
├─ backups/                   # bản sao lưu production
├─ release/                   # bộ cài .exe sau khi desktop:build
├─ ecosystem.config.cjs       # PM2
├─ package.json               # npm workspaces + scripts
└─ README.md
```

---

## 8. API Gateway

Base: `http://localhost:8787/api/v1/muse`
Xác thực: `Authorization: Bearer gwk_...`

| Method | Endpoint | Mô tả |
| --- | --- | --- |
| `POST` | `/video/create` | Tạo 1 job video (1 hoặc nhiều cảnh) |
| `POST` | `/video/batch` | Tạo nhiều job từ danh sách streams |
| `GET` | `/jobs/:jobId` | Theo dõi trạng thái job |
| `GET` | `/accounts/status` | Trạng thái pool tài khoản + proxy |

Ví dụ tạo video 20 giây (auto-merge):

```bash
curl -X POST http://localhost:8787/api/v1/muse/video/create ^
  -H "Authorization: Bearer <GATEWAY_KEY>" ^
  -H "Content-Type: application/json" ^
  -d "{\"title\":\"TVC Son Kem 20s\",\"duration\":20,\"aspectRatio\":\"9:16\",\"resolution\":\"1080p\",\"scenes\":[{\"title\":\"Hook\",\"prompt\":\"cinematic close-up of red lipstick\"},{\"title\":\"Trải nghiệm\",\"prompt\":\"model applying lipstick, warm light\"},{\"title\":\"CTA\",\"prompt\":\"product hero shot with logo\"}]}"
```

Sau đó poll:

```bash
curl http://localhost:8787/api/v1/muse/jobs/<jobId> ^
  -H "Authorization: Bearer <GATEWAY_KEY>"
```

Trường `videoUrl` trong kết quả là đường dẫn tương đối `/media/...`; API Gateway tự ghép `PUBLIC_BASE_URL` thành URL tuyệt đối.

---

## 9. Bảo mật & vận hành

- **HWID lock**: 1 key = 1 máy; kiểm tra ở mỗi lần kích hoạt và heartbeat 60 giây.
- **JWT**: license token 365 ngày, admin token 12 giờ.
- **AES-256-GCM**: mã hóa mật khẩu proxy, mật khẩu Muse, session tài khoản Muse và API key Gateway trong DB. Mật khẩu/OTP không bao giờ trả lại qua API.
- **Không lưu API Key của nhà cung cấp AI nào.** Kịch bản dùng tài khoản Muse trong pool; token Muse (nếu có) nằm trong `MUSE_SCRIPT_API_KEY` phía server.
- **Production guards**: server từ chối khởi động nếu `ADMIN_SECRET` mặc định/ngắn hoặc `PUBLIC_BASE_URL` là localhost.
- **Header bảo mật**: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS khi production.
- **CORS**: mặc định tắt ở production; chỉ mở qua `CORS_ORIGINS` khi thật cần.
- Dữ liệu dev: `server/prisma/dev.db`; production: `server/prisma/prod.db` (tách riêng); video: `server/media`; ảnh: `server/uploads`.
- Backup production: `node server/scripts/backup-db.mjs` (hoặc Task Scheduler trong `deploy/windows/`), kèm `.env.production` + `.secrets.json`.

---

## 10. Xử lý sự cố

| Lỗi | Cách xử lý |
| --- | --- |
| `ffmpeg: not found` | Cài FFmpeg, thêm vào `PATH`, hoặc đặt `FFMPEG_PATH` tuyệt đối |
| Cổng 8787 đang dùng | Đổi `PORT` trong `server/.env` |
| Prisma Client chưa generate | `npm run db:generate` |
| DB lỗi / muốn reset sạch | Dừng server, xóa `server/prisma/dev.db`, chạy `npm run db:push && npm run db:seed` |
| Key báo `HWID_MISMATCH` | Admin → Reset HWID cho key đó, hoặc dùng key mới |
| Web build cũ | `npm run build -w client` rồi khởi động lại server |
| Video 0 byte | Kiểm tra FFmpeg và dung lượng video Muse tải về; xem log `MUSE_VIDEO_DOWNLOAD` |
| `ADMIN_SECRET chưa được đặt an toàn` | Đặt `ADMIN_SECRET` riêng ≥ 16 ký tự trong `server/.env.production` |
| `Thiếu PUBLIC_BASE_URL` | Điền domain công khai vào `server/.env.production` |
| Script Studio báo `MUSE_SCRIPT_NOT_CONFIGURED` | Điền `MUSE_SCRIPT_ENDPOINT` thật từ Muse |
| Batch báo `MUSE_VIDEO_NOT_CONFIGURED` | Điền `MUSE_VIDEO_ENDPOINT` (và `MUSE_VIDEO_STATUS_ENDPOINT` nếu Muse trả `jobId`) |
| Copilot báo `COPILOT_BROWSER_NOT_FOUND` | Cài Chrome/Edge hoặc đặt `COPILOT_BROWSER_PATH` tuyệt đối |
| Copilot không nhận video tải về | Kiểm tra `COPILOT_DOWNLOAD_DIR` đúng thư mục Downloads; bật theo dõi hoặc dùng “Nhập video mới nhất” |
| Clip không phát được trong tool | Video sẽ được FFmpeg chuyển sang MP4; kiểm tra FFmpeg và log server |
| Proxy lỗi vẫn nằm cuối danh sách | Bấm “Thử lại lỗi” hoặc Health-check; proxy hồi phục tự lên nhóm Hoạt động |

---

## 11. Ghi chú

- Dự án **không kèm** thư viện/tích hợp Muse API thật; endpoint được cấu hình qua biến môi trường và adapter trong mã nguồn.
- Không có chế độ mô phỏng: thiếu cấu hình Muse, hệ thống trả lỗi rõ ràng và không tạo dữ liệu/video giả.
- Khi tích hợp dịch vụ bên thứ ba, cần tuân thủ điều khoản sử dụng và quy định pháp luật hiện hành.
