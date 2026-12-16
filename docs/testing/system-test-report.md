# Báo Cáo Kết Quả Kiểm Thử Hệ Thống — MockMate AI (InterviewIQ)

> **Mốc kiểm chứng cuối cùng:** `16/12/2026`  
> **Phiên bản mã nguồn:** Backend `e940c5a` (PR #56) + Sprint 6 (`chore/core-services-unit-tests`) | Frontend `0abcfdd` (PR #36)  
> **Người thực hiện:** HoangBi (Luồng 5 — System QA & AI Scoring)

---

## 1. Môi Trường Thực Thi Kiểm Thử

- **Hệ điều hành & Runtime:** Windows 11, Node.js `v26.13.0` (CI chạy `Node.js 24`), Docker Engine `29.8.0`.
- **Hạ tầng Docker Compose cục bộ (`backend/compose.yml`):**
  - PostgreSQL `pgvector/pgvector:pg15` (`127.0.0.1:5432`) — đã áp toàn bộ 10 migrations (gồm `20261207120000_add_interview_session_deleted_at`) và `pg-boss`.
  - Redis `redis:8.6.1-alpine` (`127.0.0.1:6379`).
  - Mailpit `axllent/mailpit:latest` (`127.0.0.1:1025` SMTP / `127.0.0.1:8025` REST API), kết nối với `HttpEmailSender` (PR #55) thông qua test preload `postman/mailpit-brevo-bridge.mjs`.
- **Dịch vụ bên thứ ba thật khi chạy Live API & System E2E:** Cloudinary (signed upload PDF, PNG, MP4 vào thư mục `InterviewIQ/video` và signed PDF view link), Gemini / Groq LLM với cơ chế `FallbackLlmProvider`.

---

## 2. Tổng Hợp Kết Quả Kiểm Thử Toàn Hệ Thống

| Tầng kiểm thử | Công cụ / Lệnh thực thi | Số lượng thực thi | Pass | Fail | Trạng thái |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **Tầng 1A — Backend Unit Test & Coverage** | `npm run test:cov -- --ci --runInBand` (Jest 30) | **89 suites / 1,305 tests** | 1,305 | 0 | ✅ PASS |
| **Tầng 1B — Frontend Unit & Integration** | `npm test` (Vitest 4 + Testing Library) | **63 files / 543 tests** | 543 | 0 | ✅ PASS |
| **Tầng 2 — Backend HTTP E2E (CI Gate)** | `npm run test:e2e -- --ci --runInBand` (Supertest) | **14 suites / 349 tests** | 349 | 0 | ✅ PASS |
| **Tầng 3A — Live API 49 HTTP/SSE Endpoints** | `newman run postman/mockmate-api.postman_collection.json` | **123 requests / 125 assertions** | 125 | 0 | ✅ PASS |
| **Tầng 3B — Live Realtime WS & SSE** | `node postman/verify-realtime.mjs` | **5 kịch bản (WS + SSE)** | 5 | 0 | ✅ PASS |
| **Tầng 4 — Full-Stack System E2E (Browser)** | `node e2e-system/run-system-e2e.mjs` (Playwright) | **5 luồng A→Z (`E2E-01..05`)** | 5 | 0 | ✅ PASS |
| **Kiểm tra tĩnh & Build (CI Gates)** | BE `lint:check` + `build`; FE `lint` + `typecheck` | 4 gates | 4 | 0 | ✅ PASS |

---

## 3. Chi Tiết Độ Phủ Mã Nguồn (Code Coverage — Tầng 1)

Mục tiêu Definition of Done Sprint 6 cho 3 module trọng yếu (`authentication`, `cv`, `scoring`): **≥ 90% Line Coverage và ≥ 85% Branch Coverage**. Kết quả đo thực tế trên `e940c5a`:

| Module | Statements | Branches | Functions | Lines | Đánh giá DoD |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **`authentication`** | `94.79%` (`709/748`) | **`88.92%`** (`353/397`) | `99.24%` (`130/131`) | **`94.97%`** (`680/716`) | ✅ Vượt mục tiêu |
| **`cv`** | `90.56%` (`643/710`) | **`87.47%`** (`321/367`) | `96.09%` (`123/128`) | **`90.37%`** (`629/696`) | ✅ Vượt mục tiêu |
| **`scoring`** | `99.11%` (`782/789`) | **`89.74%`** (`411/458`) | `96.95%` (`127/131`) | **`99.21%`** (`758/764`) | ✅ Vượt mục tiêu |
| **Toàn Backend (`src/`)** | `84.74%` (`4,383/5,172`) | `81.49%` (`2,175/2,669`) | `83.21%` (`763/917`) | `84.86%` (`4,163/4,906`) | ✅ Đạt chuẩn cao |

*Ghi chú:* Các dòng chưa phủ ở 3 module lõi chủ yếu là file cấu hình wiring NestJS (`*.module.ts`) và DTO thuần khai báo Swagger (`*.response.dto.ts`); riêng các service lõi (`auth.service.ts`, `cv.service.ts`, `scoring.service.ts`, `scoring-worker.service.ts`) đều đạt **95%–100% Line Coverage**.

---

## 4. Chi Tiết Kết Quả Kiểm Thử API Thực Tế & Độ Trễ (Tầng 3)

### 4.1. Kết quả Newman CLI (`docs/testing/artifacts/newman-report.json`, `.html`)
- **Thời điểm chạy:** `2026-12-13T14:17:18Z` | **Tổng thời gian:** `2m 41.2s` (`161,265 ms`)
- **Tổng số yêu cầu:** `123/123` thực thi thành công (`0 failed`), `125/125` assertions đạt (`100%`), tổng dung lượng dữ liệu nhận `87.31 kB`.
- **Phạm vi kiểm chứng nổi bật:**
  - `IsPasswordPolicy` (`01.0`): trả `400` đủ 3 luật chữ hoa/số/ký tự đặc biệt, không lộ input.
  - Mailpit OTP tự động qua `mailpit-brevo-bridge.mjs`: đăng ký (`201`), quên mật khẩu, đăng ký User B đều pass.
  - Upload Cloudinary thật: Avatar PNG, CV PDF, Answer MP4 kèm `asset_folder: 'InterviewIQ/video'` (`200 OK`).
  - `GET /api/cvs/:id/file-url` (`03.6b`, `03.16b`, `08.5b`): trả signed link ngắn hạn (`200`), chặn CV đã xóa & IDOR (`404`).
  - `DELETE /api/interviews/:id` (`07.3b`, `08.6b`, `08.16–08.20`): chặn xóa `IN_PROGRESS` (`409`), chặn IDOR (`404`), xóa mềm `COMPLETED` (`200`), ẩn khỏi lịch sử & kết quả chấm (`404`), đánh dấu `isStale: true` trên AI Insight.

### 4.2. Phân tích độ trễ phản hồi (Latency Metrics)

| Nhóm Endpoint | Số mẫu (`n`) | `min` | `p50` (Trung vị) | `p95` | `max` | Nhận xét |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **API đồng bộ CRUD nội bộ** | 103 | `3 ms` | **`18 ms`** | **`486 ms`** | `1,169 ms` | Phản hồi nhanh và ổn định; các mẫu >200ms tập trung ở `bcrypt` (Auth) và đồng bộ Cloudinary |
| **Nộp bài bất đồng bộ `pg-boss` (`HTTP 202`)** | 2 | `33 ms` | — | — | **`50 ms`** | **Vượt xa mục tiêu `< 150 ms`**, giải phóng hoàn toàn kết nối client trước khi AI chấm nền |
| **AI Insight — Cache Hit (`POST /insight` lần 2)** | 1 | — | **`18 ms`** | — | `18 ms` | Giảm **99.9%** độ trễ so với gọi LLM lần đầu (`27,124 ms`) |
| **API gọi LLM thực tế (Gemini / Groq Fallback)** | 4 | `4,501 ms` | — | — | `36,076 ms` | Parse CV `36.1s`, Sinh 3 câu `31.4s`, Regenerate `4.5s`, AI Insight cold `27.1s` |

### 4.3. Kết quả Realtime WS & SSE (`docs/testing/artifacts/realtime-report.json`)
- **5/5 kịch bản PASS:**
  1. Setup User A & User B qua Brevo→Mailpit bridge (`747 ms`).
  2. `WS /cheat-logs` từ chối handshake không token (`Unauthorized`, `24 ms`).
  3. `WS /cheat-logs` ghi `cheat-log:record` trả `201` và lưu DB (`45 ms`).
  4. `WS /cheat-logs` chặn User B ghi vào phiên User A (`404 NOT_FOUND`, `9 ms`).
  5. `SSE /api/scoring/stream` trả `200 text/event-stream`, đẩy `answer-scored` cho User A và **`0` sự kiện rò rỉ** sang User B (`2,874 ms`).

---

## 5. Chi Tiết Kết Quả Kiểm Thử Luồng Người Dùng Đầu-Cuối (Tầng 4 — Playwright)

- **Thời điểm chạy:** `2026-12-16T05:14:22Z` (`docs/testing/artifacts/e2e/e2e-report.json`)
- **Kết quả:** **5/5 kịch bản PASS (`0 failed`)**, tổng thời gian `279.1s` (`4m 39s`).

| Mã luồng | Thời gian | Trạng thái | Kết quả xác minh chính | Ảnh minh chứng (`docs/testing/artifacts/e2e/`) |
| :--- | :---: | :---: | :--- | :--- |
| **E2E-01** | `111.5s` | ✅ PASS | Đăng ký + OTP → Upload/Parse/Xem file/Sửa CV → Phỏng vấn 3 câu (tải nền) → SSE live trên `/history/:id` + `HistoryQuestionPanel` → Dashboard biểu đồ thật | `e2e-01-dashboard.png`, `e2e-01-cv-parsed.png`, `e2e-01-interview-room.png`, `e2e-01-history-result.png`, `e2e-01-history-list.png`, `e2e-01-dashboard-scored.png` |
| **E2E-02** | `34.1s` | ✅ PASS | `EmotionTimeline` phiên seed → Chọn 3 câu Question Bank → Chấm `rule-based` (`0.0`) → Xóa mềm qua `DeleteInterviewDialog` (`200`) | `e2e-02-seeded-emotion-timeline.png`, `e2e-02-bank-picker.png`, `e2e-02-rule-based-result.png`, `e2e-02-delete-dialog.png` |
| **E2E-03** | `28.7s` | ✅ PASS | `IntegrityStatus` ghi nhận `TAB_SWITCH` + `WINDOW_BLUR` (`"2 lần vi phạm"`) → `CheatLogPanel` hiển thị đủ 2 cảnh báo | `e2e-03-integrity-warning.png`, `e2e-03-cheat-log-panel.png` |
| **E2E-04** | `94.1s` | ✅ PASS | Từ chối Camera/Mic → F5 khôi phục câu 2/3 & số vi phạm → `LeaveRoomGuard` → Ngắt & tự reconnect SSE (`2` attempts) → Silent Refresh `/profile` → Đổi mật khẩu tự đăng xuất | `e2e-04-camera-denied.png`, `e2e-04-leave-guard.png`, `e2e-04-profile-password-change.png` |
| **E2E-05** | `10.8s` | ✅ PASS | User B bị chặn trên `/interviews/:id` & `/history/:id`; luồng SSE của User B nhận `0` sự kiện của User A | `e2e-05-idor-blocked.png` |

> **Lưu ý về cơ chế dự phòng LLM ghi nhận thực tế trong E2E-01:** Trong quá trình chạy `E2E-01`, Gemini Primary gặp lỗi quá tải tạm thời (`504 DEADLINE_EXCEEDED` và `503 UNAVAILABLE`); `FallbackLlmProvider` đã tự động chuyển sang Groq (`openai/gpt-oss-120b`) thành công mà không làm gián đoạn trải nghiệm người dùng.
