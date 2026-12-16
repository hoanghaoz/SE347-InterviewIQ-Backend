# MockMate Full-Stack System E2E Suite (`E2E-01` → `E2E-05`)

Bộ kiểm thử luồng người dùng đầu-cuối (Full-Stack System E2E) điều khiển trình duyệt Chrome thật kết nối đồng thời với Frontend (`http://localhost:5173`), Backend (`http://localhost:3000`), PostgreSQL + `pg-boss`, Redis, Mailpit, Cloudinary và Gemini/Groq LLM.

## 1. Phạm vi 5 Kịch bản

| Mã luồng | Kịch bản kiểm thử | Điểm xác minh chính |
| --- | --- | --- |
| **E2E-01** | **Golden Path Ứng viên Mới (A → Z)** | Đăng ký `/register` → đọc OTP Mailpit → tự động xác thực `/register/verify` → `/dashboard` → upload `sample-cv.pdf` lên Cloudinary & AI Parse → sửa `ParsedDataEditor` → tạo buổi phỏng vấn & sinh 3 câu hỏi → bật fake camera/mic, ghi WebM & nộp 3 câu trả lời → nộp bài `202 QUEUED` → nhận cập nhật **SSE live** trên `/history/:id` (`ScoreBreakdownChart`, Feedback, `EmotionTimeline`) → kiểm tra `/history`. |
| **E2E-02** | **Question Bank & Chấm điểm `rule-based`** | Kiểm chứng `EmotionTimeline` trên phiên seed → xem `/question-bank` → tạo buổi mới dùng 3 câu từ `BankPickerDialog` → ghi video + để trống toàn bộ transcript → nộp bài → worker `rule-based` trả `overallScore = 0` qua SSE. |
| **E2E-03** | **Giám sát Gian lận (`Cheat Detection`)** | Trong phòng phỏng vấn thực thi `TAB_SWITCH` (mở tab mới) và `WINDOW_BLUR` (> 300ms) → kiểm tra badge vi phạm `IntegrityStatus` → nộp bài → xác nhận `CheatLogPanel` hiển thị *"Cảnh báo trong buổi"* và chi tiết từng loại vi phạm. |
| **E2E-04** | **Chịu lỗi & Phục hồi Phiên (`Resilience`)** | (1) Từ chối quyền Camera/Mic hiện alert và khóa nút bắt đầu; (2) F5 giữa chừng tại câu 1/3 khôi phục đúng câu 2/3 & số lần vi phạm; (3) `LeaveRoomGuard` chặn thoát trang; (4) Ngắt kết nối SSE lần 1 tự reconnect qua backoff; (5) Làm hỏng `access_token` để kích hoạt Silent Refresh trên `/profile`, sau đó đổi mật khẩu tự động đăng xuất về `/login`. |
| **E2E-05** | **Cô lập Dữ liệu Đa Người Dùng (`Isolation`)** | Hai `BrowserContext` song song (`User A` và `User B`). `User B` mở URL `/interviews/:id` và `/history/:id` của `User A` bị chặn hoàn toàn; luồng SSE của `User B` nhận `0` sự kiện của `User A`. |

> **Lưu ý về Fake Media trong Headless Chrome:** Bộ `createFakeMediaContext` trong `e2e-system/helpers.mjs` giữ nguyên luồng `getUserMedia` giả lập của Chrome và chỉ nạp fixture `postman/fixtures/sample-answer.mp4` qua `MediaRecorder` shim ở tầng test để tránh lỗi muxer WebM 110 byte của `--use-fake-device-for-media-stream`, đồng thời vẫn chạy thật 100% ký `signed-params`, upload Cloudinary, kiểm tra video phía Backend và chấm điểm AI. Trải nghiệm phần cứng thật (Webcam, Mic, Web Speech tiếng Việt, MediaPipe) đã được kiểm chứng trực tiếp qua Manual E2E.

## 2. Cách chạy kiểm thử

1. Khởi chạy Docker (`PostgreSQL`, `Redis`, `Mailpit`) và seed dữ liệu:
   ```bash
   cd backend
   npx prisma migrate deploy
   npx prisma db seed
   npm run build
   ```
2. Khởi chạy Backend (`http://localhost:3000`) và Frontend (`http://localhost:5173` — bắt buộc dùng `localhost` theo whitelist CORS):
   ```bash
   # Terminal 1 (Backend — dùng Brevo->Mailpit test bridge để tự động đọc OTP qua Mailpit)
   cd backend && BREVO_API_KEY=local-test-brevo-key node --import ./postman/mailpit-brevo-bridge.mjs dist/src/main.js

   # Terminal 2 (Frontend)
   cd frontend && npx vite --host localhost --port 5173 --strictPort
   ```
3. Chạy bộ System E2E (trỏ `PLAYWRIGHT_CORE_PATH` tới bản `playwright-core` cài ngoài repo nếu chưa cài global):
   ```bash
   cd backend
   PLAYWRIGHT_CORE_PATH=".../node_modules/playwright-core/index.mjs" node e2e-system/run-system-e2e.mjs
   ```

Kết quả JSON (`e2e-report.json`) và toàn bộ ảnh chụp minh chứng được lưu tự động tại `backend/docs/testing/artifacts/e2e/` (đã nằm trong `.gitignore`).
