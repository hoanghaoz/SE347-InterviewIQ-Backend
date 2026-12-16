# MockMate Live API Test Suite (Postman + Newman + Realtime SSE/WS)

Bộ kiểm thử API tích hợp toàn diện cho **49 HTTP/SSE endpoints + 1 WebSocket Gateway (`/cheat-logs`)** trên hạ tầng thực tế (**PostgreSQL + `pg-boss` + Redis + Mailpit + Cloudinary + Gemini/Groq**).

## 1. Cấu trúc thư mục

- `mockmate-api.postman_collection.json`: Bộ Postman Collection v2.1 gồm 9 nhóm tuần tự (`00` → `08`), tự động trích xuất OTP từ Mailpit REST API, upload file thật lên Cloudinary qua signed-params, poll hàng đợi chấm điểm `pg-boss`, kiểm chứng công thức trọng số `overallScore`, kiểm thử cả nhánh AI & `rule-based`, và kiểm tra cô lập bảo mật IDOR/RBAC/Admin.
- `mockmate-local.postman_environment.json`: Biến môi trường Docker cục bộ (không chứa secret).
- `verify-realtime.mjs`: Script xác minh các kết nối thời gian thực mà Newman HTTP không giữ mở được:
  - **Socket.IO `/cheat-logs`**: từ chối handshake không token, ghi sự kiện `cheat-log:record` (`201`), kiểm tra tính idempotent theo `clientEventId`, đối chiếu REST `GET /cheat-logs`, và chặn IDOR người dùng khác (`404`).
  - **SSE `GET /api/scoring/stream`**: mở kết nối `200 text/event-stream` đồng thời cho User A & User B, nộp bài kích hoạt worker thật, xác nhận User A nhận sự kiện `event: job-update` (`answer-scored`) và User B không bị rò rỉ sự kiện.
- `mailpit-brevo-bridge.mjs`: Preload hook chỉ dùng cho môi trường test cục bộ (`node --import ./postman/mailpit-brevo-bridge.mjs dist/src/main.js`) để chuyển tiếp cuộc gọi `HttpEmailSender` (Brevo HTTPS API từ PR #55) sang Mailpit SMTP local (`127.0.0.1:1025`), giúp trích OTP tự động mà không sửa production code và không tốn quota Brevo.
- `fixtures/`: Các file mẫu nhẹ, chuẩn định dạng để test upload thực tế:
  - `sample-avatar.png` (16×16 RGB PNG)
  - `sample-cv.pdf` (PDF 1.4 trích xuất được text qua `unpdf`)
  - `sample-answer.mp4` (H.264 MP4 64×64, 1 giây, `-movflags +faststart`)

## 2. Điều kiện tiên quyết

1. Khởi chạy hạ tầng Docker (`PostgreSQL`, `Redis`, `Mailpit`):
   ```bash
   docker compose up -d db redis mailpit
   ```
2. Áp dụng migration, seed tài khoản gốc (`test@mockmate.dev`, `admin@mockmate.dev`) và khởi động backend tại `http://localhost:3000`:
   ```bash
   npx prisma migrate deploy
   npx prisma db seed
   npm run build
   BREVO_API_KEY=local-test-brevo-key node --import ./postman/mailpit-brevo-bridge.mjs dist/src/main.js
   ```
3. Đảm bảo `.env` đã cấu hình `DATABASE_URL`, `REDIS_URL`, `MAIL_FROM`, `MAIL_HOST=localhost`, `MAIL_PORT=1025`, `CLOUDINARY_*`, và `GEMINI_API_KEY` / `GROQ_API_KEY`.

## 3. Chạy kiểm thử tự động

### A. Chạy Newman CLI (49 HTTP/SSE endpoints)

```bash
npx --yes -p newman -p newman-reporter-htmlextra newman run postman/mockmate-api.postman_collection.json \
  -e postman/mockmate-local.postman_environment.json \
  --working-dir . \
  --timeout-request 60000 \
  -r cli,json,htmlextra \
  --reporter-json-export docs/testing/artifacts/newman-report.json \
  --reporter-htmlextra-export docs/testing/artifacts/newman-report.html
```

### B. Chạy kiểm thử Realtime (SSE + WebSocket `/cheat-logs`)

```bash
node postman/verify-realtime.mjs
```

> **Lưu ý bảo mật:** Thư mục `docs/testing/artifacts/` đã được đưa vào `.gitignore` vì báo cáo Newman JSON/HTML chứa JWT phiên chạy thử và chữ ký Cloudinary runtime — tuyệt đối không commit các file báo cáo sinh tự động này lên Git.
