# MASTER PROMPT — MR. THIÊN - XƯỞNG VIDEO AI

Tài liệu này chứa trọn bộ **Chiến lược gói Key kích hoạt** và **2 Master Prompt chuẩn kỹ sư (Frontend + Backend)** để bạn copy và gửi trực tiếp vào **Muse AI** (hoặc các nền tảng AI Code Tool) nhằm dựng hoàn chỉnh hệ thống **Mr. Thiên - Xưởng Video AI**.

---

## MỤC LỤC
1. [Đề xuất bảng gói Key kích hoạt (Vĩnh Viễn 3.000.000 VNĐ)](#1-đề-xuất-bảng-gói-key-kích-hoạt)
2. [Master Prompt Phần 1 — Giao diện & Toàn bộ tính năng (Frontend Full Pro)](#2-master-prompt-phần-1--giao-diện--toàn-bộ-tính-năng-frontend-full-pro)
3. [Master Prompt Phần 2 — Hệ thống Server (Backend HWID + Proxy 24/7 + API Gateway)](#3-master-prompt-phần-2--hệ-thống-server-backend-hwid--proxy-247--api-gateway)
4. [Hướng dẫn sử dụng & Lưu ý triển khai thương mại](#4-hướng-dẫn-sử-dụng--lưu-ý-triển-khai-thương-mại)

---

## 1. Đề xuất bảng gói Key kích hoạt

Cấu trúc giá được thiết kế theo nguyên lý **mỏ neo giá (Price Anchoring)** nhằm đẩy mạnh tỷ lệ chốt **Gói Vĩnh Viễn 3.000.000 VNĐ** (chỉ cao hơn gói 1 năm 810.000 VNĐ nhưng sở hữu trọn đời):

| Tên gói | Thời hạn | Giá đề xuất (VNĐ) | Quy đổi / ngày | Quyền lợi & Giới hạn | Vai trò kinh doanh |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **Trải Nghiệm (Trial)** | 3 ngày | **Miễn phí** *(hoặc 49.000đ)* | ~16k | • 1 máy cố định (HWID)<br>• Tối đa 1–2 tài khoản Muse<br>• Không mở xuất API ngoài | Phễu cho khách test độ mượt |
| **Gói Khởi Động (Starter)** | 1 tháng | **390.000đ** | 13.000đ | • 1 máy cố định (HWID)<br>• Full tạo kịch bản AI + đa luồng sản phẩm<br>• Tối đa 5 tài khoản Muse + Proxy xoay 24/7 | Khách mới muốn trải nghiệm ngắn hạn |
| **Gói Tăng Tốc (Pro)** | 3 tháng | **990.000đ** *(Tiết kiệm 15%)* | 11.000đ | • 1 máy cố định (HWID)<br>• Tối đa 15 tài khoản Muse + Proxy xoay 24/7<br>• Mở tính năng chuyển đổi thành API hàng loạt | Cá nhân xây hệ thống kênh Affiliate / TikTok |
| **Gói Xưởng Phim (Studio)** | 1 năm | **2.190.000đ** *(Tiết kiệm 53%)* | 6.000đ | • 1 máy cố định (HWID)<br>• Không giới hạn tài khoản Muse & Proxy<br>• Full API nội bộ + Chạy hàng loạt đa luồng | Gói mỏ neo làm nổi bật độ hời gói Vĩnh Viễn |
| **Gói Vĩnh Viễn (VIP Lifetime)** | **Trọn đời** | **3.000.000đ** | **Thanh toán 1 lần** | • **Full 100% tính năng không giới hạn**<br>• Không giới hạn tài khoản Muse, Proxy 24/7 & API<br>• Cập nhật miễn phí phiên bản mới<br>• Hỗ trợ đổi máy (Reset HWID) 2 lần/năm | **Gói chủ lực chốt sale** |

---

## 2. Master Prompt Phần 1 — Giao diện & Toàn bộ tính năng (Frontend Full Pro)

> **Cách dùng:** Copy toàn bộ nội dung trong khối mã bên dưới và gửi trực tiếp vào Muse AI.

```markdown
# VAI TRÒ & MỤC TIÊU
Bạn là Senior Full-Stack Architect, Chuyên gia hệ thống Automation/Proxy & UI/UX Designer. Hãy xây dựng hoàn chỉnh ứng dụng web thương mại chuyên nghiệp mang tên:

**"Mr. Thiên - Xưởng Video AI"**

Hệ thống bao gồm 5 phân hệ hoạt động liên kết chặt chẽ với nhau:
1. **Cổng Đăng nhập License Key (Khóa 1 máy duy nhất - HWID) & Quản trị Key (Admin).**
2. **Xưởng Tạo Kịch Bản Video / Bộ Ảnh bằng AI** (đa sản phẩm = đa luồng, chỉnh sửa prompt, đo token realtime).
3. **Hệ thống Quản lý Proxy & Tự động Xoay vòng Proxy 24/7** (gán riêng theo vùng hỗ trợ cho từng tài khoản Muse để tránh lỗi giới hạn khu vực và hạn chế bị quét).
4. **Hệ thống Quản lý Tài khoản Muse & Chuyển đổi thành API Gateway** phục vụ sản xuất video hàng loạt.
5. **Bảng Chạy Hàng Loạt (Batch Video Runner)** kết nối trực tiếp vào API Gateway để dựng video tự động và tự ghép cảnh.

---

# 1. GIAO DIỆN & THƯƠNG HIỆU (MODERN ORANGE STUDIO UI)
- **Tên ứng dụng:** `Mr. Thiên - Xưởng Video AI`
- **Phong cách giao diện:** **Nền cam hiện đại (Modern Orange Studio Theme)** — sử dụng dải nền gradient cam ấm sang trọng (`#FF6A00` → `#FF8C1A` → `#FFF5EB` hoặc kết hợp thẻ kính Glassmorphism sáng/tối tương phản cao với điểm nhấn `#FF6B00`, `#EA580C`). Chữ rõ nét, bố cục gọn gàng, chuyên nghiệp chuẩn phần mềm thương mại.
- **Thanh điều hướng chính (Sidebar hoặc Top Navigation):**
  1. `Xưởng Kịch Bản AI`
  2. `Bảng Chạy Hàng Loạt` (kèm badge đếm tiến trình đang chạy)
  3. `Tài Khoản Muse & API Gateway` (kèm đèn trạng thái số tài khoản Online)
  4. `Quản Lý Proxy 24/7` (kèm badge số Proxy Live / Đang xoay)
  5. `Quản Trị Admin` (chỉ hiển thị với tài khoản Admin: cấp Proxy, quản lý & phát hành Key)
- **Header luôn hiển thị cố định:**
  - Logo + Tên **Mr. Thiên - Xưởng Video AI**.
  - **Widget Trạng Thái Key:** Tên gói đang dùng + **Đồng hồ đếm ngược thời gian còn lại** + **Thời gian đã hoạt động (Uptime)** + Mã máy (HWID viết tắt).
  - **Widget Lượng Token:** Input / Output / Tổng Token + Chi phí ước tính ($).
  - **Đèn tín hiệu nhanh:** Số Proxy Live & Số tài khoản Muse Online.

---

# 2. HỆ THỐNG ĐĂNG NHẬP KEY & KHÓA 1 MÁY DUY NHẤT (LICENSE GATE)
- **Màn hình Đăng nhập Key (Bắt buộc trước khi vào phần mềm):**
  - Giao diện nền cam hiện đại, hiển thị Logo **"Mr. Thiên - Xưởng Video AI"**, ô nhập **License Key** (VD: `MRTHIEN-VIP-XXXX-XXXX`), nút **"Kích hoạt & Đăng nhập"**.
  - Tự động sinh và hiển thị **Mã thiết bị duy nhất (Machine ID / HWID Fingerprint)** từ thông số trình duyệt/phần cứng (kèm nút Copy Mã máy để gửi Admin).
  - Hiển thị khung **Bảng gói kích hoạt tham khảo** ngay bên cạnh/bên dưới:
    - Gói Dùng thử 3 ngày
    - Gói 1 Tháng: 390.000 VNĐ
    - Gói 3 Tháng: 990.000 VNĐ
    - Gói 1 Năm: 2.190.000 VNĐ
    - **Gói Vĩnh Viễn (VIP - Nổi bật nhất): 3.000.000 VNĐ**
  - Có nút **"Đăng nhập Admin"** (dùng mã quản trị riêng) để Admin vào cấp Key & cấp Proxy.
- **Cơ chế chống gian lận 1 Key = 1 Máy duy nhất:**
  - Khi kích hoạt lần đầu, hệ thống gắn chặt `license_key` với `machine_id` (HWID) hiện tại và lưu dấu thời gian `activated_at`, `expires_at`, `total_active_seconds`.
  - Nếu dùng Key đó đăng nhập trên một `machine_id` khác → Chặn truy cập hoàn toàn và hiển thị cảnh báo: *"Key này đã được kích hoạt trên thiết bị khác. Mỗi Key chỉ dùng cho 1 máy duy nhất. Liên hệ Admin để hỗ trợ reset máy."*
  - Nếu Key hết hạn → Tự động khóa tính năng và hiển thị thông báo gia hạn.
  - **Hiển thị thời gian hoạt động Key (Realtime):**
    - Đếm ngược thời gian còn lại theo từng giây (`Ngày : Giờ : Phút : Giây`) hoặc huy hiệu `VĨNH VIỄN (LIFETIME)`.
    - Đếm **Thời gian hoạt động phiên hiện tại** và **Tổng thời gian Key đã vận hành**.
- **Trang Quản Trị Key (Admin Panel):**
  - Tạo Key đơn lẻ hoặc tạo hàng loạt theo gói (`Trial 3 ngày`, `1 Tháng`, `3 Tháng`, `1 Năm`, `Vĩnh Viễn - 3.000.000đ`).
  - Bảng quản lý danh sách Key: Mã Key, Gói, Giá trị, Mã máy đã gắn (`HWID`), Trạng thái (`Chưa kích hoạt`, `Đang hoạt động`, `Hết hạn`, `Đã khóa`), Thời gian còn lại, Thời gian đã hoạt động.
  - Hành động nhanh: **Copy Key**, **Reset Mã máy (Unbind HWID)**, **Gia hạn**, **Khóa / Mở khóa Key**.
  - Cung cấp sẵn 1 **Key Demo Vĩnh Viễn** hiển thị hướng dẫn cho người test thử ngay lần đầu.

---

# 3. CẤU HÌNH PROXY & TỰ ĐỘNG ĐỔI PROXY LIÊN TỤC 24/7
- **Cấp & Nhập Proxy (Admin / Cấu hình hệ thống):**
  - Hỗ trợ nhập đơn lẻ hoặc nhập hàng loạt (Bulk Import) các định dạng: `ip:port`, `ip:port:user:pass`, `http://user:pass@ip:port`, `socks5://user:pass@ip:port`.
  - Gắn nhãn **Quốc gia / Khu vực hỗ trợ tạo video** (VD: `US - Hoa Kỳ`, `UK - Anh`, `SG - Singapore`, `JP - Nhật Bản`, `DE - Đức`) để đảm bảo vượt lỗi *"vùng bạn không được phép tạo video"*.
- **Cấp Proxy cho từng tài khoản Muse:**
  - Cho phép gán thủ công hoặc **Tự động phân bổ 1 Proxy sạch đúng vùng cho từng tài khoản Muse** (tránh trùng IP giữa các tài khoản đang chạy cùng lúc).
- **Cơ chế Tự động Đổi Proxy Liên Tục 24/7 (24/7 Auto-Rotation Engine):**
  - Công tắc bật/tắt **Tự động xoay Proxy 24/7** (mặc định BẬT khi Admin đã nạp bể Proxy).
  - Cấu hình quy tắc xoay vòng linh hoạt:
    - Xoay theo thời gian định kỳ (VD: mỗi `10 phút`, `15 phút`, `30 phút`, `60 phút`, hoặc tùy chỉnh giây/phút).
    - Xoay theo số lượng tác vụ (VD: sau mỗi `5` hoặc `10` video dựng xong).
    - **Tự động đổi khẩn cấp (Failover Auto-Switch):** Ngay khi phát hiện lỗi vùng địa lý, mất kết nối, ping quá cao (`>1500ms`) hoặc bị giới hạn tốc độ (Rate Limit), hệ thống lập tức rút Proxy sạch mới từ kho và chuyển đổi liền mạch không làm dừng hàng đợi render.
  - Tự động **Health Check 24/7** kiểm tra trạng thái sống/chết và độ trễ (ms) của toàn bộ kho Proxy, tự động cách ly Proxy chết.
- **Hiển thị Trạng thái Proxy trực quan:**
  - Thẻ tổng quan: Tổng Proxy, Đang Live, Đang gắn tài khoản, Đang dự phòng, Lỗi/Cách ly, Trạng thái bộ xoay 24/7 (`ĐANG CHẠY 24/7` kèm đồng hồ đếm ngược chu kỳ xoay tiếp theo).
  - Bảng danh sách chi tiết: Địa chỉ Proxy (có ẩn/hiện mật khẩu), Giao thức (`HTTP`/`SOCKS5`), Quốc gia/Vùng, Ping (ms), Tài khoản Muse đang sử dụng, Số lần xoay, Trạng thái (Xanh: Tốt / Vàng: Chậm / Đỏ: Die), Nút Test Ping & Đổi Proxy ngay.
  - Nhật ký xoay Proxy theo thời gian thực (Rotation Live Logs).

---

# 4. QUẢN LÝ TÀI KHOẢN MUSE & CHUYỂN ĐỔI THÀNH API SẢN XUẤT HÀNG LOẠT
- **Quản lý Tài khoản Muse (Account Pool):**
  - Thêm đơn lẻ hoặc nhập hàng loạt danh sách tài khoản Muse (Tên gợi nhớ, Email/ID, Session Token/Cookie, Ghi chú).
  - Gắn tự động Proxy theo vùng hỗ trợ cho từng tài khoản.
  - **Hiển thị trạng thái chi tiết từng tài khoản Muse:**
    - Đèn trạng thái: `Online - Sẵn sàng`, `Đang dựng video`, `Đang xoay Proxy`, `Tạm nghỉ (Cooldown)`, `Lỗi vùng / Hết phiên`.
    - Hiển thị Proxy hiện tại + Quốc gia IP + Ping.
    - Số video đã dựng / giới hạn, Tỷ lệ thành công (%), Thời gian hoạt động.
    - Nút thao tác: Kiểm tra tài khoản (Check Live), Đổi Proxy ngay cho tài khoản này, Bật/Tắt tham gia API Pool, Xóa.
- **Bộ Chuyển Đổi Tài Khoản Muse → API Sản Xuất Video Hàng Loạt (Muse-to-API Gateway):**
  - Tự động gộp toàn bộ các tài khoản Muse đang `Online` (kèm lớp Proxy xoay 24/7 của chúng) thành một **Hệ thống API Thống Nhất (Internal REST API Gateway)** để phục vụ sản xuất hàng loạt.
  - Cung cấp bảng điều khiển **API Gateway**:
    - Sinh và quản lý **Gateway API Key** riêng (kèm nút tạo lại Key & Copy).
    - Hiển thị các Endpoint chuẩn hóa:
      - `POST /api/v1/muse/video/create` (Tạo 1 hoặc nhiều video hàng loạt)
      - `POST /api/v1/muse/video/batch` (Đẩy nguyên kịch bản đa cảnh + cờ tự ghép)
      - `GET /api/v1/muse/jobs/:jobId` (Kiểm tra tiến độ & nhận link video)
      - `GET /api/v1/muse/accounts/status` (Lấy trạng thái kho tài khoản & proxy)
    - Cấu hình **Chiến lược điều phối (Load Balancing):** `Round-Robin` (luân phiên đều), `Least-Loaded` (ưu tiên tài khoản ít tải nhất), `Sticky-Region` (ưu tiên đúng vùng Proxy).
    - Cấu hình **Số luồng chạy song song tối đa**, **Tự động thử lại (Auto-Retry)** sang tài khoản + proxy khác khi gặp lỗi.
    - **API Playground & Live Monitor tích hợp:** Có sẵn mẫu JSON Payload / cURL, nút **"Gửi Request Test API"** chạy mô phỏng trực tiếp và bảng **API Request Logs** theo thời gian thực.

---

# 5. XƯỞNG TẠO KỊCH BẢN VIDEO / BỘ ẢNH BẰNG AI (ĐẦY ĐỦ THÔNG SỐ)
Giữ trọn vẹn toàn bộ quy trình và thông số chi tiết:
1. **Nguồn AI viết kịch bản:** Dropdown chọn Gemini (2.5 Pro / Flash), OpenAI (GPT-4o / 4.1), Claude (3.7 Sonnet), DeepSeek, Grok hoặc Custom Endpoint + nhập API Key (lưu `localStorage`, có nút kiểm tra kết nối và chế độ Demo mô phỏng thông minh khi chưa nhập Key).
2. **Chủ đề hoặc ý tưởng kịch bản Video / Bộ ảnh:**
   - Công tắc chuyển chế độ: **[Video]** | **[Bộ ảnh]**.
   - Ô nhập chủ đề/ý tưởng lớn + các mẫu gợi ý nhanh (Review sản phẩm, Viral TikTok/Reels, TVC sang trọng, Storytelling, Lookbook) + chọn phong cách.
3. **Ảnh tham chiếu đính kèm (Nhân vật mẫu & Chọn nhiều sản phẩm = Nhiều luồng):**
   - **Nhân vật mẫu:** Upload ảnh nhân vật cố định + mô tả đặc điểm nhận diện để giữ nhất quán nhân vật xuyên suốt tất cả các cảnh.
   - **Nhiều sản phẩm:** Upload nhiều ảnh sản phẩm cùng lúc (có tên/ghi chú từng sản phẩm). **Logic cốt lõi: Chọn N sản phẩm → Tự động sinh N luồng kịch bản độc lập** (hiển thị badge trực quan số luồng tương ứng).
4. **Số cảnh:** Chọn nhanh dạng nút pill: `2` | `3` | `5` | `8` | `10`.
5. **Chế độ tạo luồng (Tỷ lệ khung hình):** Chọn nhanh kèm icon tỷ lệ: `9:16` | `16:9` | `4:3` | `3:4` | `1:1`.
6. **Thời lượng:** Chia 2 nhóm rõ ràng:
   - **Đơn:** `5s` | `8s` | `10s` | `15s`
   - **Tự ghép:** `20s` | `30s` | `40s` | `50s` | `60s`
   - Khi chọn nhóm `(Tự ghép)`, tự động bật chế độ ghép nối đa cảnh và chia thời lượng hợp lý cho từng cảnh.
7. **Độ phân giải:** `1080p` | `1440p` | `4K Ultra`.
8. **Nút "Tạo kịch bản Video bằng AI":** Nút CTA cam rực nổi bật, chạy sinh kịch bản cho toàn bộ các luồng sản phẩm.
9. **Kết quả kịch bản Prompt Tạo Video (có thể chỉnh sửa):**
   - Chia Tab theo từng luồng sản phẩm (hiển thị thumbnail Nhân vật + Sản phẩm).
   - Mỗi cảnh là một thẻ cho phép **chỉnh sửa trực tiếp**: Tiêu đề/Mốc thời gian, Mô tả tiếng Việt & Lời thoại, **Prompt Tạo Video tiếng Anh chuẩn điện ảnh**, kèm nút Copy, Viết lại cảnh bằng AI, Thêm/Xóa cảnh, Xuất JSON/CSV/TXT.
10. **Nút "Đẩy sang bảng & Chạy hàng loạt ngay":**
    - Đẩy toàn bộ các luồng/cảnh đã chỉnh sửa sang **Bảng Chạy Hàng Loạt** và **gọi tự động vào hệ thống Muse API Gateway** (đã gắn tài khoản Muse + Proxy xoay 24/7).
    - Bảng Chạy Hàng Loạt hiển thị: Mã luồng, Ảnh Nhân vật & Sản phẩm, Thông số (`Số cảnh`, `Tỷ lệ`, `Thời lượng Đơn/Tự ghép`, `Độ phân giải`), **Tài khoản Muse & Proxy đang đảm nhận**, Thanh tiến độ từng cảnh + bước Tự ghép nối video (nếu ≥20s), Trạng thái, Nút Tạm dừng / Chạy lại / Xem trước / Tải xuống.
11. **Hiển thị lượng Token:**
    - Theo dõi trực tiếp Input Tokens, Output Tokens, Tổng Token phiên hiện tại, Tổng tích lũy, Chi phí ước tính ($ USD) theo từng nguồn AI, kèm lịch sử và nút Reset.

---

# 6. YÊU CẦU CHẤT LƯỢNG & VẬN HÀNH
- Giao diện 100% tiếng Việt mượt mà, trực quan, chuẩn phần mềm thương mại (chỉ giữ tiếng Anh cho phần Video Prompt đầu ra và các thuật ngữ API/Proxy quen thuộc).
- Dữ liệu cấu hình (Keys, HWID, Proxy Pool, Muse Accounts, Kịch bản, Bảng Hàng Loạt, Lịch sử Token) được lưu bền vững vào `localStorage` để không mất khi tải lại trang, đồng thời thiết kế kiến trúc Service/API rõ ràng (sẵn sàng cắm nối Backend thật Node.js/Python + Database).
- Mọi nút bấm, công tắc xoay Proxy 24/7, kiểm tra Ping, test API Gateway, tạo/khóa Key, sửa kịch bản và chạy hàng loạt đều phải **hoạt động thật ở mức ứng dụng hoàn chỉnh** (kèm thông báo Toast rõ ràng, không có nút chết).
- Hãy xây dựng ngay bản hoàn chỉnh đẹp mắt và mạnh mẽ nhất cho **"Mr. Thiên - Xưởng Video AI"**.
```

---

## 3. Master Prompt Phần 2 — Hệ thống Server (Backend HWID + Proxy 24/7 + API Gateway)

> **Cách dùng:** Copy khối mã này sau khi đã dựng xong Frontend (hoặc chạy song song) để tạo Backend chịu tải thật bằng Node.js + TypeScript + Prisma.

```markdown
# VAI TRÒ & MỤC TIÊU
Bạn là Senior Backend Systems Architect chuyên thiết kế hệ thống License SaaS, Proxy Orchestration 24/7 và Distributed Video Job Queue. Hãy xây dựng hoàn chỉnh **Backend Server (Node.js + TypeScript + Fastify/Express + SQLite/PostgreSQL với Prisma + WebSocket)** cho hệ thống:

**"Mr. Thiên - Xưởng Video AI"**

Backend này kết nối trực tiếp với Frontend của tool và đảm nhiệm 5 phân hệ lõi ở tầng server để đảm bảo bảo mật thương mại, chạy ổn định 24/7 và sản xuất video hàng loạt qua API.

---

# 1. KIẾN TRÚC TỔNG THỂ & BẢO MẬT
- **Tech Stack đề xuất:**
  - Runtime: Node.js 20+ (TypeScript strict)
  - Web Framework: Fastify (hoặc Express) + `@fastify/cors` + `@fastify/websocket` (hoặc Socket.IO) để đẩy trạng thái Proxy, Tài khoản Muse, Tiến độ Batch và Thời gian hoạt động Key realtime về Frontend.
  - Database: Prisma ORM (mặc định SQLite để chạy ngay không cần cài DB, cấu trúc sẵn sàng đổi sang PostgreSQL bằng 1 dòng `DATABASE_URL`).
  - HTTP/Proxy Client: `undici` / `axios` hỗ trợ đầy đủ `http-proxy-agent`, `https-proxy-agent`, `socks-proxy-agent`.
  - Job Queue & Scheduler: Hàng đợi đa luồng kiểm soát concurrency (`p-queue` hoặc BullMQ/Redis) + `node-cron` cho tác vụ chạy nền 24/7.
  - Media Stitching: Tích hợp wrapper `fluent-ffmpeg` cho chế độ **Tự ghép video (20s - 60s)**.
  - Mã hóa: Toàn bộ mật khẩu Proxy, Session/Token tài khoản Muse và AI API Key lưu DB phải mã hóa bằng **AES-256-GCM** (dùng `MASTER_ENCRYPTION_KEY` từ `.env`).

---

# 2. PHÂN HỆ 1: LICENSE SERVER & KHÓA CỨNG 1 MÁY (HWID LOCK)
Xây dựng cơ chế cấp phép chống gian lận hoàn toàn ở phía Server:
- **Database Schema (`LicenseKey`):**
  - `id`, `keyCode` (unique, định dạng `MRTHIEN-<PLAN>-XXXX-XXXX`), `planType` (`TRIAL_3D` | `MONTH_1` | `MONTH_3` | `YEAR_1` | `LIFETIME`), `priceVnd` (0 / 390000 / 990000 / 2190000 / 3000000), `durationDays` (3 / 30 / 90 / 365 / null cho Vĩnh Viễn), `boundHwid` (nullable), `status` (`UNUSED` | `ACTIVE` | `EXPIRED` | `REVOKED`), `activatedAt`, `expiresAt`, `totalActiveSeconds` (tích lũy thời gian hoạt động), `lastHeartbeatAt`, `resetCount`, `maxResets`, `note`.
- **Luồng xác thực chống gian lận 1 Key = 1 Máy:**
  1. `POST /api/v1/license/activate` — Nhận `{ keyCode, hwid, deviceInfo }`:
     - Nếu Key là `UNUSED`: Gán cứng `boundHwid = hwid`, đặt `status = ACTIVE`, tính `expiresAt` (hoặc `null` nếu `LIFETIME`), ký và trả về **Signed JWT Session Token** chứa `{ keyId, hwid, planType, expiresAt }`.
     - Nếu Key đã `ACTIVE`: So sánh chặt `boundHwid === hwid`. Nếu **khác máy** → trả HTTP `403` với thông báo *"Key đã được kích hoạt trên thiết bị khác. Mỗi Key chỉ dùng cho 1 máy duy nhất."*
     - Nếu `expiresAt < now` → cập nhật `EXPIRED` và chặn truy cập (`403`).
  2. `POST /api/v1/license/heartbeat` — Client gọi định kỳ mỗi 60 giây kèm JWT + `hwid`:
     - Kiểm tra lại `status`, `boundHwid`, `expiresAt`.
     - Cộng dồn `totalActiveSeconds` và trả về `{ remainingSeconds, totalActiveSeconds, isLifetime, status }` để Frontend hiển thị đồng hồ hoạt động chính xác.
  3. **Admin License Endpoints** (bảo vệ bằng `X-Admin-Secret` / Admin JWT):
     - `POST /api/v1/admin/keys/generate` (tạo 1 hoặc N key theo gói `TRIAL_3D`, `MONTH_1`, `MONTH_3`, `YEAR_1`, `LIFETIME` 3.000.000đ).
     - `GET /api/v1/admin/keys` (lọc theo trạng thái/gói, kèm HWID & thời gian hoạt động).
     - `POST /api/v1/admin/keys/:id/reset-hwid` (gỡ khóa máy để khách chuyển sang máy mới, tăng `resetCount`).
     - `PATCH /api/v1/admin/keys/:id` (gia hạn, khóa/mở khóa Key).

---

# 3. PHÂN HỆ 2: PROXY POOL MANAGER & TỰ ĐỘNG XOAY VÒNG 24/7
- **Database Schema (`ProxyNode` & `ProxyRotationLog`):**
  - `ProxyNode`: `id`, `protocol` (`HTTP` | `HTTPS` | `SOCKS5`), `host`, `port`, `usernameEncrypted`, `passwordEncrypted`, `regionCode` (`US`, `UK`, `SG`, `JP`, `DE`...), `status` (`LIVE` | `SLOW` | `DEAD` | `QUARANTINED`), `pingMs`, `assignedAccountId` (unique nullable - đảm bảo 1 proxy không bị dùng chồng chéo), `rotationCount`, `lastCheckedAt`, `lastRotatedAt`.
  - `ProxyRotationConfig`: `enabled247` (boolean), `rotateIntervalMinutes` (VD: 15/30/60), `rotateAfterJobs` (VD: 5/10), `maxPingMs` (1500), `allowedRegions` (mảng vùng được phép tạo video).
- **Engine tự động chạy nền 24/7 (`ProxyOrchestratorService`):**
  1. **Bulk Import & Parser:** `POST /api/v1/proxies/import` hỗ trợ parse hàng loạt `ip:port`, `ip:port:user:pass`, `http://...`, `socks5://...` và tự kiểm tra IP đầu ra + Quốc gia (GeoIP) + Ping.
  2. **Region-Safe Assignment:** Khi gán Proxy cho tài khoản Muse, chỉ chọn các Proxy `LIVE` thuộc `allowedRegions` (vùng được phép tạo video) và chưa gắn cho tài khoản khác.
  3. **24/7 Auto-Rotation Scheduler:**
     - Tự động xoay vòng Proxy định kỳ theo `rotateIntervalMinutes` hoặc khi tài khoản đạt `rotateAfterJobs` tác vụ.
     - **Failover tức thì:** Khi bất kỳ request dựng video nào trả về lỗi vùng địa lý, timeout, lỗi kết nối hoặc bị giới hạn tốc độ, lập tức đưa Proxy cũ vào trạng thái `QUARANTINED`, cấp Proxy sạch khác từ kho dự phòng cho tài khoản Muse đó và ghi log vào `ProxyRotationLog`.
     - **Health Check 24/7:** Cron kiểm tra định kỳ toàn bộ Proxy Pool, cập nhật Ping/Status và phát sự kiện WebSocket `proxy:status_update` theo thời gian thực.

---

# 4. PHÂN HỆ 3: QUẢN LÝ TÀI KHOẢN MUSE → UNIFIED API GATEWAY
Biến tập hợp nhiều tài khoản Muse + Proxy tương ứng thành một **Hệ thống API Thống Nhất** để chạy hàng loạt:
- **Database Schema (`MuseAccount` & `ApiGatewayKey`):**
  - `MuseAccount`: `id`, `label`, `email`, `credentialsEncrypted` (session/token/cookie), `proxyId`, `status` (`ONLINE` | `BUSY` | `ROTATING_PROXY` | `COOLDOWN` | `ERROR`), `cooldownUntil`, `jobsCompletedToday`, `dailyLimit`, `successRate`, `lastActiveAt`, `lastError`.
  - `ApiGatewayKey`: `id`, `name`, `keyHash`, `keyPrefix`, `isActive`, `rateLimitPerMinute`, `totalRequests`.
- **Smart Load Balancer (`AccountPoolDispatcher`):**
  - Hỗ trợ 3 chiến lược điều phối cấu hình được: `ROUND_ROBIN`, `LEAST_LOADED`, `STICKY_REGION`.
  - Kiểm soát Cooldown tự động sau mỗi tác vụ (VD: nghỉ 5–15 giây giữa các job trên cùng 1 tài khoản) để tài khoản hoạt động bền bỉ, ổn định lâu dài.
  - Tự động **Retry & Re-route**: Nếu tài khoản A gặp lỗi phiên/lỗi vùng, tự động đổi Proxy hoặc chuyển job sang tài khoản B đang `ONLINE` mà không làm rớt job của người dùng.
- **Unified Internal REST API Endpoints** (xác thực qua `Authorization: Bearer <GATEWAY_API_KEY>`):
  - `POST /api/v1/muse/video/create` — Tạo 1 video đơn (`prompt`, `characterRef`, `productRef`, `aspectRatio`, `duration`, `resolution`).
  - `POST /api/v1/muse/video/batch` — Nhận nguyên bộ kịch bản đa luồng × đa cảnh (gồm cờ `autoMerge: true` nếu thời lượng `20s`–`60s`), tự động chia job cho các tài khoản Muse đang rảnh.
  - `GET /api/v1/muse/jobs/:jobId` — Trả về tiến độ từng cảnh, tài khoản & proxy đang xử lý, trạng thái tự ghép và URL video hoàn thành.
  - `GET /api/v1/muse/accounts/status` — Trả về thống kê tổng thể kho tài khoản Muse và kho Proxy.

---

# 5. PHÂN HỆ 4: AI SCRIPT SERVICE, TOKEN TRACKER & BATCH WORKER
- **Tạo Kịch Bản AI (`POST /api/v1/scripts/generate`):**
  - Nhận: `aiProvider` (Gemini / OpenAI / Claude / DeepSeek / Custom), `mode` (`VIDEO` | `PHOTO_SET`), `topic`, `characterImage`, `productImages[]` (N sản phẩm = N luồng), `sceneCount` (`2|3|5|8|10`), `aspectRatio` (`9:16|16:9|4:3|3:4|1:1`), `duration` (`5|8|10|15|20|30|40|50|60`), `resolution` (`1080p|1440p|4K Ultra`).
  - Gọi trực tiếp API nguồn AI đã chọn (hoặc Mock Engine nếu chạy chế độ test), tách chính xác `inputTokens`, `outputTokens`, `totalTokens`, tính `estimatedCostUsd`, lưu vào bảng `TokenUsageLog` và trả về JSON kịch bản phân cảnh chuẩn để Frontend cho phép chỉnh sửa.
- **Batch Queue & Auto-Stitch Worker (`POST /api/v1/batch/start`):**
  - Nhận danh sách luồng kịch bản đã chỉnh sửa từ nút **"Đẩy sang bảng & Chạy hàng loạt ngay"**.
  - Điều phối qua `AccountPoolDispatcher` theo mức `concurrency` (1–5 luồng song song).
  - Nếu luồng có thời lượng `20s`–`60s` (`autoMerge = true`): sau khi render xong toàn bộ các cảnh `1..N`, tự động đẩy sang **FFmpeg Stitcher** để ghép mượt các clip thành 1 video hoàn chỉnh đúng thời lượng và độ phân giải (`1080p` / `1440p` / `4K Ultra`).
  - Đẩy tiến độ từng % realtime qua WebSocket (`batch:progress`, `account:status_update`, `proxy:rotated`).

---

# 6. ĐẦU RA BẮT BUỘC
Hãy tạo cấu trúc thư mục rõ ràng, sạch sẽ theo chuẩn Production:
- `prisma/schema.prisma` (đầy đủ tất cả bảng dữ liệu trên + seed sẵn 1 tài khoản Admin & 1 Key Demo).
- `src/modules/license/` (HWID lock, JWT, Heartbeat, Admin CRUD).
- `src/modules/proxy/` (Proxy parser, Health checker, 24/7 Auto-Rotator, Failover).
- `src/modules/muse-gateway/` (Account pool, Load balancer, Unified REST API).
- `src/modules/scripts/` (Multi-provider LLM adapter + Token accounting).
- `src/modules/batch/` (Multi-thread queue + FFmpeg auto-stitch wrapper + WebSocket events).
- File `.env.example` và `README.md` hướng dẫn chạy `npm install && npx prisma db push && npm run dev` trong 3 bước.
```

---

## 4. Hướng dẫn sử dụng & Lưu ý triển khai thương mại

1. **Bước 1 (Dựng giao diện):** Copy **Master Prompt Phần 1** gửi trực tiếp vào Muse AI để tạo toàn bộ giao diện nền cam hiện đại và kiểm thử trải nghiệm người dùng.
2. **Bước 2 (Dựng lõi Backend):** Copy **Master Prompt Phần 2** để tạo server quản lý Key khóa cứng 1 máy (HWID), bể Proxy xoay 24/7 và API Gateway.
3. **Khuyến nghị vận hành thực tế:**
   - Dùng **Residential Proxy** (US/SG/UK) và bật Cooldown 5–15 giây giữa các job trên cùng 1 tài khoản để tối ưu độ bền tài khoản.
   - Khi đóng gói thương mại bán gói **3.000.000 VNĐ**, nên triển khai Backend trên VPS (hoặc Railway/Render/Cloud Run) và lấy `HWID` từ phần cứng (nếu đóng gói Desktop App bằng Electron/Tauri) để chống sao chép Key tuyệt đối.
