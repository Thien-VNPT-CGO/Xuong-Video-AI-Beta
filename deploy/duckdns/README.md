# DuckDNS + mở cổng router (bản beta)

Domain hiện tại: `http://xuong-video-ai-beta.duckdns.org`

## 1. Máy chủ đã cấu hình sẵn

| Hạng mục | Giá trị |
| --- | --- |
| App (PM2) | `mrthien-xuong-video-ai`, cổng `8787` |
| IP máy chủ trong LAN | `192.168.50.110` (Wi-Fi) |
| Router | `192.168.50.1` |
| `HOST` | `0.0.0.0` |
| `PUBLIC_BASE_URL` | `http://xuong-video-ai-beta.duckdns.org` |
| Windows Firewall | Đã mở inbound TCP 8787 |

## 2. Việc cần làm trên router (ASUS)

1. Đăng nhập router `http://192.168.50.1`.
2. **WAN → Virtual Server / Port Forwarding** → thêm:
   - Tên: `Xuong Video AI`
   - External Port: `80`
   - Internal IP: `192.168.50.110`
   - Internal Port: `8787`
   - Protocol: `TCP`
3. **Administration → System → Web Access from WAN** → chọn **No**.
   Việc này vừa trả cổng 80 cho app, vừa tránh lộ giao diện router ra Internet.
4. Lưu cấu hình.

> Nếu nhà mạng chặn cổng 80, dùng External Port `8080` và đổi
> `PUBLIC_BASE_URL` + `desktop/license-server.txt` thành
> `http://xuong-video-ai-beta.duckdns.org:8080`, sau đó build lại bộ cài.

## 3. Kiểm tra

```powershell
powershell -ExecutionPolicy Bypass -File deploy\duckdns\check-public-url.ps1
```

Kết quả đúng:

```
DNS      : 171.235.166.243
TCP 80   : OK
/api/health: {"ok":true,...}
```

Nếu vẫn thấy trang `400 Bad Request` có chữ `SessionTimeout` → request đang bị
router chặn, chưa tới app. Kiểm tra lại bước 2.

## 4. Bảo mật

Bản beta đang dùng HTTP nên License Key, mã Admin và mã 2FA truyền dạng
không mã hóa. Khi chạy chính thức nên:

- Bật HTTPS (Caddy/Nginx + Let's Encrypt, cổng 443) và chuyển cổng 443 từ router về máy chủ.
- Đổi `PUBLIC_BASE_URL` và `desktop/license-server.txt` sang `https://...`.
- Không bật lại "Web Access from WAN" của router.
