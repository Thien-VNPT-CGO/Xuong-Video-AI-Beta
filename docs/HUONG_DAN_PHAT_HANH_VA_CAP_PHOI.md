# Quy trình phát hành tool & cấp Muse / Proxy theo gói

> Tài liệu nội bộ dành cho Admin (Mr. Thiên). Không gửi cho khách.
> Bản áp dụng: **1.1.1** · Cổng quản trị: https://xuong-video-ai-beta.duckdns.org

---

## 0. Nguyên tắc chung

| Việc | Nơi thực hiện |
| --- | --- |
| Phát hành / thu hồi / gia hạn Key | **Admin Panel trên VPS** (không phát hành trên app Windows) |
| Nạp proxy vào kho | Key nội bộ LIFETIME trên web VPS (cùng trình duyệt) |
| Cấp proxy cho từng khách | Admin Panel → cột **Proxy** của Key |
| Tạo tài khoản Muse cho gói Vĩnh Viễn | Key nội bộ → trang **Tài khoản Muse** |
| Khách tự tạo Muse (gói thường) | Khách làm trên máy khách |

- Mỗi Key khóa **1 máy** theo HWID. Khách đổi máy phải nhờ Admin **reset HWID** (tối đa 2 lần/key).
- Key khách **chỉ có giá trị khi phát hành trên VPS**. Key tạo trong app ở máy Windows không dùng được cho khách.
- Khi Key hết hạn hoặc bị thu hồi: app khách tự thu hồi **proxy + tài khoản Muse do Admin cấp**, nhưng **giữ tài khoản Muse khách tự tạo**.

### Hạn mức proxy mặc định

| Gói | Mã | Proxy mặc định |
| --- | --- | --- |
| Trải Nghiệm 3 ngày | `TRIAL_3D` | 1 |
| Khởi Động 1 tháng | `MONTH_1` | 5 |
| Tăng Tốc 3 tháng | `MONTH_3` | 15 |
| Xưởng Phim 1 năm | `YEAR_1` | 30 |
| Vĩnh Viễn | `LIFETIME` | 100 |

Có thể đổi mặc định theo gói tại tab **Proxy & Hạn mức**, hoặc ghi đè riêng từng Key trong modal **Cấp proxy**.

---

## 1. Bộ file gửi khách

Gửi đúng **3 thứ**:

1. `MrThien-XuongVideoAI-Setup-1.1.1.exe` (211 MB)
2. `HUONG_DAN_KHACH_HANG.md` (hoặc xuất PDF)
3. **License Key** của khách (dạng `MRTHIEN-1M-XXXX-XXXX`)

Kiểm tra file trước khi gửi (PowerShell):

```powershell
Get-FileHash "release\MrThien-XuongVideoAI-Setup-1.1.1.exe" -Algorithm SHA256
```

SHA-256 đúng của bản 1.1.1:

```
942B59DEB2E6BC65F10504111DA0283432CCCB3DCE50EF2E29EA9F23101AF367
```

- Nếu Zalo không gửi được file 211 MB: tải lên Google Drive/Fshare ở chế độ **bất kỳ ai có link**, gửi link + mật khẩu (nếu có).
- **Tuyệt đối không gửi** bộ cài 1.0.x / 1.1.0 trong `release\archive\`.
- Nhắc khách: Windows sẽ cảnh báo **Windows protected your PC** → **More info** → **Run anyway** (bản cài chưa ký số).

---

## 2. Phát hành Key trên VPS

1. Mở https://xuong-video-ai-beta.duckdns.org/#/admin
2. Bấm **Đăng nhập Admin** → nhập mã quản trị → nhập mã 2FA 6 số.
   - Lấy mã quản trị trên máy chủ:
     ```powershell
     ssh ubm-vps "grep '^ADMIN_SECRET=' /opt/xuongvideo/server/.env.production | cut -d= -f2-"
     ```
   - Mã 2FA: mục **VPS ADMIN** trong Google Authenticator/Authy.
3. Tab **Kho License Key** → **Phát hành Key**.
4. Chọn gói → **Số lượng** (thường 1) → **Ghi chú** (tên khách / kênh TikTok) → **Tạo Key**.
5. **Copy Key ngay** — danh sách chỉ hiện một lần. Key cũng nằm trong bảng Kho Key.

Các thao tác sau bán:

| Nhu cầu | Thao tác trên dòng Key |
| --- | --- |
| Khách đổi máy | **Reset HWID** (kiểm tra đúng khách trước khi reset) |
| Gia hạn | **Gia hạn** → chọn 7/15/30/90/365 ngày |
| Khóa khách | **Thu hồi** (app khách mất quyền ở lần heartbeat kế tiếp) |
| Mở lại | **Mở khóa** |
| Ghi chú nội bộ | **Ghi chú** |
| Xóa key sai | **Xóa** |

---

## 3. Proxy: nạp kho & cấp theo gói

### 3.1. Kích hoạt Key nội bộ (làm 1 lần)

1. Trên **cùng một trình duyệt** sẽ dùng về sau, mở web VPS.
2. Dán Key nội bộ trong `.secrets\vps-internal-key.txt` → **Kích hoạt**.
3. Key này là LIFETIME, dùng để vào các trang khách: **Proxy 24/7**, **Tài khoản Muse**.

> Web mode lưu HWID theo trình duyệt (localStorage). Đổi trình duyệt / xóa dữ liệu trình duyệt sẽ mất phiên — khi đó dùng Admin Panel reset HWID cho Key nội bộ.

### 3.2. Nạp proxy vào kho

1. Vào trang **Proxy 24/7** (bằng Key nội bộ).
2. Bấm **Nhập proxy**.
3. Dán danh sách, mỗi dòng một proxy:
   - `ip:port`
   - `ip:port:user:pass`
4. Chọn **Vùng** (US/UK/VN…) và **Giao thức** (HTTP/SOCKS5) → **Nhập**.
5. Bấm **Kiểm tra** để xác nhận proxy LIVE; proxy lỗi nên xóa.

**Lưu ý:** Khi nhập proxy, hệ thống tự gán proxy sạch cho tài khoản Muse nào chưa có proxy. Vì vậy:
- Nếu chưa tạo tài khoản Muse cho gói Vĩnh Viễn → cứ nhập toàn bộ kho trước.
- Nếu đã tạo tài khoản Muse → kiểm tra bộ lọc **Đã gán**, gỡ proxy khỏi tài khoản nếu proxy đó dành cho khách gói thường.

### 3.3. Cấp proxy cho từng Key

1. Admin Panel → tab **Kho License Key**.
2. Tìm Key khách → cột **Proxy** → bấm nút cấp proxy `0/5`, `0/30`…
3. Modal **Cấp proxy — KEY**:
   - Kiểm tra **Đã cấp x/y** (y = hạn mức gói hoặc hạn mức riêng của Key).
   - Tìm proxy → **Cấp** đủ số lượng của gói.
   - Có thể đặt **hạn mức riêng** cho Key tại đây (ghi đè mặc định gói).
4. Báo khách mở app → **Proxy 24/7** → thấy proxy nhãn **Admin**.

**Thu hồi:** trong cùng modal bấm **Thu hồi** từng proxy, hoặc thu hồi Key (hệ thống tự gỡ toàn bộ proxy Admin ở lần heartbeat kế tiếp).

### 3.4. Đổi hạn mức mặc định theo gói

Tab **Proxy & Hạn mức** → sửa số cho từng gói → **Lưu**. Áp dụng cho Key phát hành sau; Key đã có hạn mức riêng giữ nguyên.

---

## 4. Tài khoản Muse theo gói

### 4.1. Gói Vĩnh Viễn (Admin cấp)

1. Vào **Tài khoản Muse** (bằng Key nội bộ) → **Thêm tài khoản**.
2. Nhập email Muse + mật khẩu (hoặc OTP nếu tài khoản dùng OTP email) → **Thêm**.
3. Mỗi tài khoản được tự gán 1 proxy sạch; kiểm tra cột proxy, đổi bằng **Đổi proxy** nếu cần.
4. Tài khoản tạo trên máy chủ có nguồn **ADMIN** → **mọi khách gói Vĩnh Viễn đều thấy** trong app.
5. Gửi thông tin đăng nhập Muse cho khách qua tin nhắn riêng (app ẩn mật khẩu, khách chỉ thấy tên tài khoản).

**Cần biết:**
- Kho tài khoản ADMIN là **dùng chung** cho tất cả khách VIP. Nên đặt tên tài khoản theo nhóm/kênh, không chứa thông tin nhạy cảm.
- Tạo đủ số tài khoản theo số khách/nhu cầu để tránh tranh phiên.
- Khách VIP **không nên tự thêm tài khoản**; nếu có, tài khoản đó là LOCAL và không bị thu hồi khi hết hạn.

### 4.2. Các gói còn lại (khách tự tạo)

Admin **không tạo tài khoản Muse** cho các gói này. Quy trình:

1. Admin cấp proxy cho Key (mục 3.3) đúng số lượng gói.
2. Khách nhận Key → kích hoạt → vào **Proxy 24/7**, thấy proxy nhãn **Admin**.
3. Khách tự tạo tài khoản Muse (trên web Muse) → app → **Tài khoản Muse** → **Thêm tài khoản**.
4. Khách bấm **Đổi proxy** / **Gán cho tài khoản** để gắn proxy Admin vào từng tài khoản.
5. Khi Key hết hạn/thu hồi: proxy Admin tự gỡ; tài khoản khách tự tạo vẫn còn.

> Muse chưa có API đăng nhập công khai, nên tài khoản vừa thêm có thể hiện trạng thái **cần đăng nhập**.
> Khách bấm **Đăng nhập Muse** → **Mở Muse để đăng nhập** và tự đăng nhập trong cửa sổ Chrome hiển thị.
> Việc gắn proxy vẫn thực hiện bình thường trước hoặc sau khi đăng nhập.

---

## 5. Checklist bàn giao theo gói

### Trải Nghiệm 3 ngày
- [ ] Phát hành Key `TRIAL_3D`
- [ ] Cấp **1 proxy** cho Key
- [ ] Gửi installer + hướng dẫn + Key
- [ ] Nhắc khách tự tạo Muse và gắn proxy

### 1 tháng / 3 tháng / 1 năm
- [ ] Phát hành Key đúng gói
- [ ] Cấp proxy: **5 / 15 / 30** (hoặc mức riêng đã thỏa thuận)
- [ ] Gửi installer + hướng dẫn + Key
- [ ] Nhắc khách tự tạo đủ tài khoản Muse và gắn proxy
- [ ] Trước hết hạn 3–5 ngày: nhắc gia hạn

### Vĩnh Viễn
- [ ] Phát hành Key `LIFETIME`
- [ ] Tạo tài khoản Muse ADMIN + gắn proxy cho từng tài khoản
- [ ] (Tùy chọn) cấp proxy vào Key nếu khách có nhu cầu tài khoản riêng
- [ ] Gửi installer + hướng dẫn + Key + **thông tin đăng nhập Muse riêng**
- [ ] Ghi chú Key: tên khách, số tài khoản Muse đã giao

---

## 6. Mẫu tin nhắn gửi khách

### Gói thường

> Chào anh/chị, em gửi bộ cài **Mr. Thiên – Xưởng Video AI 1.1.1** và hướng dẫn kèm theo.
> License Key của anh/chị: `MRTHIEN-...` (dùng cho **1 máy**, đừng chia sẻ).
> Khi cài, Windows có thể cảnh báo → bấm **More info → Run anyway**.
> Sau khi kích hoạt, vào **Proxy 24/7** để nhận proxy Admin, rồi tự tạo tài khoản Muse và gắn proxy vào từng tài khoản.
> Cần hỗ trợ: Zalo 0941 615 312.

### Gói Vĩnh Viễn

> Chào anh/chị, em gửi bộ cài **Mr. Thiên – Xưởng Video AI 1.1.1**, hướng dẫn và License Key Vĩnh Viễn: `MRTHIEN-VIP-...`.
> Tài khoản Muse dùng kèm (thông tin đăng nhập gửi riêng bên dưới). Anh/chị chỉ cần mở app → **Tài khoản Muse** → **Đăng nhập Muse**, không cần tạo tài khoản mới.
> Mọi thay đổi tài khoản/proxy em bảo hành vĩnh viễn. Hỗ trợ: Zalo 0941 615 312.

---

## 7. Sau bán hàng

- App khách gửi **heartbeat 60 giây/lần**; hết hạn hoặc thu hồi sẽ khóa ở lần kế tiếp.
- Khách mất mạng: vẫn dùng được tối đa **72 giờ**, sau đó cần kết nối lại.
- Sao lưu định kỳ trên VPS: DB + `.env.production` (xem `deploy/vps/README.md`).
- Kiểm tra nhanh tình trạng hệ thống:
  ```powershell
  ssh ubm-vps "systemctl is-active xuongvideo && curl -s localhost:8787/api/health"
  ```
- Nhật ký lỗi:
  ```powershell
  ssh ubm-vps "journalctl -u xuongvideo -n 100 --no-pager"
  ```

---

## 8. Bảo mật

- Không gửi **mã quản trị**, **mã 2FA/QR**, **Key nội bộ**, file `.secrets\*` cho bất kỳ ai.
- Không đăng mã quản trị lên nhóm chat/cộng đồng.
- App khách đã chặn Admin Panel (`ADMIN_DISABLED`); chỉ cổng VPS có quyền quản trị.
- Nếu lộ mã quản trị: đổi `ADMIN_SECRET` trên VPS → `systemctl restart xuongvideo`.
- Nếu mất điện thoại 2FA: dùng 1 mã khôi phục trong `.secrets\vps-admin-2fa.json` để đăng nhập, rồi bật lại 2FA.
