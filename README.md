# Solar Stay HMS

Quản lý phòng, booking, lịch, doanh thu và tìm phòng trống cho Solar Stay.

## Chạy

Cần Docker Desktop đang mở.

```bash
bash setup.sh
```

Lần đầu, lệnh này hỏi mật khẩu cho `quandn` và `manhpct`, tạo file `.env`, rồi build và chạy (mất vài phút). Hệ thống tự tạo bảng, 2 tài khoản và 4 phòng. Mở http://localhost:8080.

Những lần sau chỉ cần `docker compose up -d`. Thêm `--build` khi vừa sửa code.

Đăng nhập lần đầu xong, cả hai nên đổi mật khẩu ở trang Tài khoản. Sau đó `SEED_ADMINS` trong `.env` không còn tác dụng.

## Dùng trên iPhone

- Cùng Wi-Fi: mở `http://<IP của máy>:8080`.
- Dùng ở ngoài và 24/24: cần đặt lên VPS và có **https**, ví dụ qua Cloudflare Tunnel hoặc Caddy trỏ vào cổng 8080. Đừng mở thẳng http ra internet, vì trang có ảnh CCCD của khách. Nút chia sẻ sang Zalo trên iPhone cũng chỉ chạy khi có https.
- Safari > Chia sẻ > Thêm vào MH chính để mở như một ứng dụng.

## Web trên Netlify, server trên máy này

Mọi thứ trừ `web` chạy bằng Docker, API ra internet qua Cloudflare Tunnel (https có sẵn):

```bash
docker compose stop web
docker compose up -d --build api tunnel
docker compose logs tunnel | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1
```

Trên Netlify: tạo site từ repo GitHub (cấu hình đọc từ `netlify.toml`), thêm biến `API_URL` bằng địa chỉ vừa in ra, rồi deploy.

- Địa chỉ `trycloudflare.com` là tạm, **đổi mỗi lần tunnel khởi động lại**. Khi đó phải sửa `API_URL` và deploy lại. Muốn cố định: tạo tunnel trong trang quản trị Cloudflare, trỏ public hostname về `http://api:3000`, rồi điền `TUNNEL_CMD` và `TUNNEL_TOKEN` trong `.env`.
- Máy này phải bật, có mạng và không ngủ.
- Tắt khỏi internet: `docker compose stop tunnel`.

## Quy tắc đang áp dụng

- **Tính tiền:** gói nhỏ hơn gần nhất + số giờ lẻ × giá thêm giờ. Nửa giờ tính nửa giá. Dưới 3 giờ tính gói 3 giờ. Giờ lẻ không bao giờ đắt hơn gói kế tiếp. Nếu gói Qua đêm (21h–9h) hoặc Cả ngày (14h–12h) cộng giờ ngoài khung rẻ hơn thì lấy gói đó. Sửa ở `api/src/pricing.ts`.
- **Giá được giữ** từ lúc tạo booking. Ở thêm vẫn tính theo giá đó; chuyển phòng thì theo giá hiện tại của phòng mới.
- **Dọn phòng:** 60 phút sau mỗi khách, đổi bằng `CLEANING_MINUTES`. Khách về sớm thì phòng mở lại sau 60 phút kể từ lúc bấm Trả phòng.
- **Trạng thái:** Mới → Đã cọc → Đang ở → Hoàn thành, hoặc Đã hủy. Lùi được một bước. Booking Mới vẫn giữ phòng tới khi hủy.
- **Doanh thu** tính vào ngày nhận phòng.
- **KPI** đặt theo tháng, chia 2 phase: ngày 1–15 và ngày 16 đến cuối tháng. KPI tháng bằng tổng 2 phase. Chỉ tính tiền đã có (khách đang ở hoặc đã trả phòng).
- **Xóa booking hoặc phòng** chỉ là ẩn đi, dữ liệu vẫn còn trong database.

## Cách hoạt động

| Phần | Vai trò |
|---|---|
| `web` | React + Ant Design, chạy sau nginx. Cổng duy nhất mở ra ngoài |
| `api` | NestJS + TypeScript |
| `postgres` | Dữ liệu. Ràng buộc `bookings_no_overlap` cấm hai booking chồng giờ. Trigger ghi nhật ký mọi thao tác thêm, sửa, xóa |
| `redis` | Hàng đợi đặt phòng (từng lệnh một) và phiên đăng nhập |
| `minio` | Ảnh. `id-cards` và `rooms` đều phải đăng nhập mới xem được |

CCCD được đọc ngay trên server này: mã QR trước, không được mới đọc chữ bằng Tesseract. Không gửi ảnh cho bên nào.

## Sao lưu

```bash
mkdir -p backup
docker compose exec -T postgres pg_dump -U solar -Fc solar > backup/solar-$(date +%F).dump
docker compose cp minio:/data backup/minio-$(date +%F)
```

`docker compose down` giữ dữ liệu. `docker compose down -v` **xóa sạch**.

## Quên mật khẩu

```bash
docker compose exec api npm run reset-password -- quandn 'mật-khẩu-mới'
```

## Test

```bash
# API: tính tiền, tranh chấp phòng, nhật ký, CCCD, phân quyền (database tạm, tự bỏ)
docker compose -f docker-compose.test.yml up --build --abort-on-container-exit --exit-code-from api-test

# Giao diện máy tính và iPhone: chạy app riêng với dữ liệu trống
WEB_PORT=8081 MINIO_CONSOLE_PORT=9002 SEED_ADMINS=quandn:e2e-pass-1,manhpct:e2e-pass-2 docker compose -p solar-e2e up -d --build
cd e2e && npm ci && npx playwright install chromium && BASE_URL=http://localhost:8081 npm test
cd .. && docker compose -p solar-e2e down -v
```
