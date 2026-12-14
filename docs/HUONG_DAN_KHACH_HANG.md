# Hướng dẫn cài đặt & kích hoạt

**Mr. Thiên – Xưởng Video AI** · Bản Windows 1.1.1

## 1. Cài đặt

1. Chạy file `MrThien-XuongVideoAI-Setup-1.1.1.exe`.
2. Windows sẽ hiện cảnh báo **Windows protected your PC** (do bản cài chưa mua chứng chỉ số):
   bấm **More info** → **Run anyway**.
3. Chọn thư mục cài → **Install** → **Finish**.
4. App tự mở. Máy không cần cài Node.js, FFmpeg hay phần mềm phụ.

> App cần Internet để xác thực bản quyền. Dữ liệu làm việc lưu tại
> `%APPDATA%\mr-thien-xuong-video-ai`, gỡ app không mất dữ liệu.

## 2. Kích hoạt Key

1. Mở app → màn hình **Kích hoạt bản quyền**.
2. Dán **License Key** admin gửi (dạng `MRTHIEN-1M-XXXX-XXXX`).
3. Bấm **Kích hoạt**.
4. Key gắn với **HWID phần cứng** của máy — mỗi Key dùng cho **1 máy**.
   Đổi máy/phần cứng phải nhờ admin **reset HWID**.

Màn hình chính hiển thị: gói đang dùng, số ngày còn lại, thời gian hoạt động.

## 3. Tài khoản Muse & Proxy theo gói

### Gói Vĩnh Viễn (VIP Lifetime)

- Admin cấp sẵn **tài khoản Muse** và **proxy**, bảo hành vĩnh viễn.
- Tài khoản hiện trong mục **Tài khoản Muse** với nhãn **Admin**; mật khẩu được ẩn.
  Bạn chỉ cần bấm **Đăng nhập Muse** để dùng, không tự thêm hay sửa tài khoản.
- Khi cần thay/đổi tài khoản hoặc proxy, liên hệ admin.

### Các gói còn lại (Trial, 1 tháng, 3 tháng, 1 năm)

- Admin cấp **proxy** cho gói của bạn (số lượng theo gói, admin có thể tùy chỉnh riêng).
- Bạn tự tạo tài khoản Muse và thêm vào mục **Tài khoản Muse**.
- Proxy Admin cấp có nhãn **Admin** ở trang **Proxy 24/7**. Gắn proxy vào từng tài khoản
  bằng nút **Đổi proxy** (hoặc **Gán cho tài khoản**).
- App tự ưu tiên proxy Admin khi gán/đổi proxy cho tài khoản.
- Khi Key hết hạn hoặc bị khóa, proxy Admin cấp sẽ tự thu hồi khỏi máy;
  tài khoản Muse bạn tự thêm vẫn giữ nguyên.

## 4. Quy trình làm việc với Muse (Copilot)

Muse hiện **không cung cấp API công khai**, nên hai mục **Xưởng Kịch Bản AI** và **Bảng Chạy Hàng Loạt**
sẽ hiển thị hướng dẫn thay vì tự động tạo dữ liệu. Toàn bộ quy trình thật thực hiện qua **Muse Copilot**:

1. Vào **Tài khoản Muse** → **Đăng nhập Muse** (đăng nhập thủ công trong cửa sổ trình duyệt của app).
2. Vào **Muse Copilot** → nhập chủ đề & sản phẩm → **Soạn prompt** cho từng cảnh.
3. Mở **Muse** từ Copilot → dán prompt, tạo clip trong Muse như bình thường.
4. Clip tải về được đưa vào **kho clip** → xem trước → chọn clip → **Ghép video** → tải bản hoàn chỉnh.

> App **không** tự đăng nhập Muse thay bạn, **không** dùng chế độ ẩn danh và **không** dùng AI khác.
> Trình duyệt luôn hiển thị để bạn kiểm soát.
>
> Tài khoản Muse do admin cấp (nhãn **Admin**) có mật khẩu ẩn. Nếu cần thông tin đăng nhập,
> liên hệ admin để được hỗ trợ.

## 5. Sự cố thường gặp

| Hiện tượng | Cách xử lý |
| --- | --- |
| `LICENSE_KEY_INVALID` | Key sai/đã xóa — kiểm tra lại hoặc liên hệ admin |
| `HWID_MISMATCH` | Key đã gắn máy khác — nhờ admin reset HWID |
| `LICENSE_REVOKED` | Key bị khóa — liên hệ admin |
| `LICENSE_SERVER_UNREACHABLE` | Kiểm tra mạng / tường lửa; app vẫn chạy offline tối đa 72 giờ |
| `LICENSE_RECHECK_REQUIRED` | Quá 72 giờ không kết nối được máy chủ — mở mạng rồi mở lại app |
| Xưởng Kịch Bản / Chạy Hàng Loạt báo cần Muse API | Muse chưa có API công khai — dùng **Muse Copilot** theo hướng dẫn trong app |

## 6. Hỗ trợ

- Zalo: **0941 615 312**
- Khi liên hệ, gửi kèm: **License Key**, **HWID** (hiện ở màn hình Kích hoạt), ảnh chụp lỗi.
