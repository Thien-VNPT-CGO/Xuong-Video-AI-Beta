# Hướng dẫn cài đặt & kích hoạt

**Mr. Thiên – Xưởng Video AI** · Bản Windows 1.0.1

## 1. Cài đặt

1. Chạy file `MrThien-XuongVideoAI-Setup-1.0.1.exe`.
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

## 3. Lần đầu sử dụng Muse AI

1. Vào **Tài khoản Muse** → **Đăng nhập Muse** (đăng nhập thủ công trong cửa sổ trình duyệt của app).
2. Vào **Muse Copilot** → tạo kịch bản, mở Muse, nhập clip, ghép và tải video.
3. Nếu cần nhiều tài khoản, thêm từng tài khoản trong mục **Tài khoản Muse**.

> App **không** tự đăng nhập Muse thay bạn và **không** dùng chế độ ẩn danh.
> Trình duyệt luôn hiển thị để bạn kiểm soát.

## 4. Sự cố thường gặp

| Hiện tượng | Cách xử lý |
| --- | --- |
| `LICENSE_KEY_INVALID` | Key sai/đã xóa — kiểm tra lại hoặc liên hệ admin |
| `HWID_MISMATCH` | Key đã gắn máy khác — nhờ admin reset HWID |
| `LICENSE_REVOKED` | Key bị khóa — liên hệ admin |
| `LICENSE_SERVER_UNREACHABLE` | Kiểm tra mạng / tường lửa; app vẫn chạy offline tối đa 72 giờ |
| `LICENSE_RECHECK_REQUIRED` | Quá 72 giờ không kết nối được máy chủ — mở mạng rồi mở lại app |
| Kịch bản báo `503 MUSE_SCRIPT_NOT_CONFIGURED` | Chưa cấu hình Muse API — liên hệ admin |

## 5. Hỗ trợ

- Zalo: **0941 615 312**
- Khi liên hệ, gửi kèm: **License Key**, **HWID** (hiện ở màn hình Kích hoạt), ảnh chụp lỗi.
