# Đặc Tả Kịch Bản Kiểm Thử Hệ Thống — MockMate AI (InterviewIQ)

> **Phiên bản đối chiếu:** Backend `e940c5a` (PR #56) + Sprint 6 (`chore/core-services-unit-tests`) | Frontend `0abcfdd` (PR #36)  
> **Người lập:** HoangBi (Luồng 5 — System QA & AI Scoring) | **Ngày cập nhật:** `16/12/2026`

---

## 1. Kiến Trúc Kiểm Thử 4 Tầng & Ma Trận Truy Vết Yêu Cầu

Hệ thống được kiểm thử theo mô hình 4 tầng khép kín:
1. **Tầng 1 — Kiểm thử đơn vị (Unit Test):** 89 bộ spec Backend (Jest 30) tập trung sâu vào 3 module trọng yếu (`authentication`, `cv`, `scoring`) + 63 bộ test Frontend (Vitest 4 + Testing Library).
2. **Tầng 2 — Kiểm thử hợp đồng HTTP & liên thông module (Supertest E2E trên CI):** 14 file `backend/test/*.e2e-spec.ts` chạy độc lập hạ tầng ngoài (in-memory/mock repo) trong GitHub Actions CI.
3. **Tầng 3 — Kiểm thử tích hợp toàn bộ API trên hạ tầng thật (Live API):** Bộ Postman Collection + Newman CLI (`backend/postman/mockmate-api.postman_collection.json`) và `verify-realtime.mjs` phủ **100% 50 endpoints (49 HTTP/SSE + 1 WebSocket `/cheat-logs`)** trên PostgreSQL + `pg-boss` + Redis + Mailpit + Cloudinary + Gemini/Groq thật.
4. **Tầng 4 — Kiểm thử luồng người dùng đầu-cuối (Full-Stack System E2E):** 5 kịch bản trình duyệt Playwright (`backend/e2e-system/run-system-e2e.mjs`) kết nối đồng thời Frontend (`http://localhost:5173`) và Backend (`http://localhost:3000`).

### Ma trận truy vết yêu cầu (Requirements Traceability Matrix)

| Nhóm chức năng | Số Endpoints | Tầng 1 (Unit) | Tầng 2 (Supertest CI) | Tầng 3 (Newman / WS / SSE) | Tầng 4 (System E2E) |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **Health & Global Error Envelope** | 1 | `app.controller.spec.ts`, `exceptions.filter.spec.ts` | `app.e2e-spec.ts` | Folder `00` (`00.1–00.2`) | — |
| **Authentication, OTP & Password Policy** | 10 | `auth.service.spec.ts`, `auth.controller.spec.ts`, `refresh-token.repo.spec.ts`, `password-policy.decorator.spec.ts`, `http-email-sender.spec.ts` | `auth.e2e-spec.ts`, `system-workflow.e2e-spec.ts` | Folder `01` (`01.0–01.20`) | `E2E-01`, `E2E-04`, `E2E-05` |
| **User Profile & Avatar** | 3 | `user-profile.*.spec.ts` | `user-profile.e2e-spec.ts` | Folder `02` (`02.1–02.6`) | `E2E-04` (`/profile`) |
| **CV Upload, Signed View, Parse & Edit** | 9 | `cv.service.spec.ts`, `cv.controller.spec.ts`, `unpdf-text-extractor.spec.ts`, `llm-cv-parser.spec.ts`, `cloudinary-file-storage.spec.ts` | `cv.e2e-spec.ts`, `system-workflow.e2e-spec.ts` | Folder `03` (`03.1–03.16b`), `08.5`, `08.5b`, `08.14` | `E2E-01` |
| **Question Generation & Question Bank** | 7 | `question-generation.*.spec.ts`, `question-bank.*.spec.ts` | `question-generation.e2e-spec.ts`, `question-bank.e2e-spec.ts`, `system-workflow.e2e-spec.ts` | Folder `04` (`04.1–04.9`), `07.2`, `07.14` | `E2E-01`, `E2E-02` |
| **Interview Room, Video Upload & Cheat Logs** | 8 + 1 WS | `interview.*.spec.ts`, `interview-answer.*.spec.ts`, `cheat-log.*.spec.ts`, `soft-deleted-session.spec.ts` | `interview.e2e-spec.ts`, `interview-answer.e2e-spec.ts`, `cheat-log*.e2e-spec.ts`, `system-workflow.e2e-spec.ts` | Folder `05` (`05.1–05.8`) + `verify-realtime.mjs` | `E2E-01` → `E2E-05` |
| **AI Scoring Queue (`pg-boss`), Result & SSE** | 3 | `scoring.service.spec.ts`, `scoring-worker.service.spec.ts`, `scoring.repo.spec.ts`, `scoring.controller.spec.ts`, `scoring-rubric.validator.spec.ts`, `scoring-queue*.spec.ts`, `scoring-event-bus.service.spec.ts` | `scoring.e2e-spec.ts`, `system-workflow.e2e-spec.ts` | Folder `06` (`06.1–06.3`), `07.5–07.6`, `08.7–08.11`, `08.19` + `verify-realtime.mjs` | `E2E-01` → `E2E-05` |
| **History, Soft Delete, Stats & AI Insights** | 6 | `interview-history.*.spec.ts`, `interview-stats.*.spec.ts`, `history-insight.*.spec.ts` | `interview-history.e2e-spec.ts`, `system-workflow.e2e-spec.ts` | Folder `06.4`, `07.3b`, `07.7–07.13`, `08.6`, `08.6b`, `08.15–08.20` | `E2E-01`, `E2E-02`, `E2E-03`, `E2E-05` |
| **Internal LLM Playground Guard** | 2 | `llm-playground.*.spec.ts` | `llm-playground.e2e-spec.ts` | Folder `08` (`08.12–08.13`) | — |
| **Tổng cộng** | **49 HTTP/SSE + 1 WS** | **89 BE + 63 FE suites** | **14 suites** | **106 definitions (123 exec) + 5 realtime** | **5 luồng A→Z** |

---

## 2. Đặc Tả Kịch Bản Kiểm Thử Đơn Vị 3 Service Trọng Yếu (Tầng 1)

### 2.1. Module `Authentication`
| Mã TC | Thành phần | Mục tiêu & Dữ liệu đầu vào | Kết quả mong đợi |
| :--- | :--- | :--- | :--- |
| `TC-UNIT-AUTH-01` | `RefreshTokenRepository` | `getRefreshTokenByHash`: hash hợp lệ / không tồn tại / lỗi DB | Trả `ok(record)` / `ok(null)` / `err(Error)` kèm log lỗi |
| `TC-UNIT-AUTH-02` | `RefreshTokenRepository` | `rotateRefreshToken`: giao dịch `$transaction` thu hồi cũ & tạo mới; mô phỏng race-condition (`updateMany.count === 0`) | Tạo token mới atomic; race-condition trả `err(RefreshTokenAlreadyRevokedError)` không ghi log 500 giả |
| `TC-UNIT-AUTH-03` | `RefreshTokenRepository` | `revokeAllRefreshTokensForUser`: thu hồi toàn bộ token chưa revoke của `userId` | Cập nhật `revokedAt` cho mọi phiên hoạt động; lỗi DB trả `err(Error)` |
| `TC-UNIT-AUTH-04` | `AuthService` | Nhánh lỗi biên: `passwordHasher.hash/compare` lỗi, `deleteOtp` lỗi ở lần sai thứ 5, `incrementFailedAttempts` lỗi, metrics `auth.otp.sent`/`auth.login` | Không lưu dữ liệu dở dang vào Redis; sai OTP lần 5 vẫn trả `429 TooManyRequests` + `logger.warn` |
| `TC-UNIT-AUTH-05` | `AuthController` & DTOs | Reflection `@Roles([ADMIN, USER])` chỉ gắn trên `changePasswordAsync`; `@HttpCode` (`201` cho `verifyRegistration`, `200` còn lại); `@Transform` trim/lowercase mọi Request DTO; `IsPasswordPolicy` | Đúng metadata guard/status; mọi lỗi `Result.err` ánh xạ chuẩn qua `toHttpException`; chuỗi input được chuẩn hóa, non-string giữ nguyên cho validator |
| `TC-UNIT-AUTH-06` | `HttpEmailSender` | Gửi OTP đăng ký & quên mật khẩu qua Brevo HTTPS API; thiếu `BREVO_API_KEY`/`MAIL_FROM`; mã lỗi 400/401/429/500 & lỗi mạng | Payload đúng `sender`/`to`/`subject`/`textContent`/`htmlContent`; lỗi không lộ API key hoặc mã OTP vào log |

### 2.2. Module `CV & Parse CV`
| Mã TC | Thành phần | Mục tiêu & Dữ liệu đầu vào | Kết quả mong đợi |
| :--- | :--- | :--- | :--- |
| `TC-UNIT-CV-01` | `CvService.getCvsAsync` | Danh sách CV của user và nhánh lỗi DB | Trả `CvSummaryResponseDto[]` đúng thứ tự, ẩn hoàn toàn `rawText`/`cloudinaryPublicId`; lỗi DB trả `500 'Failed to load CVs'` |
| `TC-UNIT-CV-02` | `CvService.getCvAsync` & `getCvFileUrlAsync` | Chi tiết CV thuộc sở hữu, CV của người khác (`null`), tạo signed view link (`createViewUrl`), lỗi DB/storage | Trả `200` đúng schema; CV không thuộc user trả `404` và không ký link; lỗi hạ tầng ẩn sau `500` |
| `TC-UNIT-CV-03` | `CvService` Upload/Replace biên | `createSignedParamsAsync` lỗi storage (`500`); `createCvAsync` user bị xóa (`401`), file 0 byte / tên rỗng (dọn file rác Cloudinary); `replaceCvFileAsync` sai prefix (`400`), ghi đè CV kẹt `PROCESSING > 3 phút`, không xóa nhầm khi publicId mới trùng cũ | Ánh xạ đúng mã lỗi HTTP; dọn rác Cloudinary best-effort đúng điều kiện |
| `TC-UNIT-CV-04` | `UnpdfTextExtractor` & `LlmCvParser` | PDF đúng ngưỡng biên `20` trang (`MAX_CV_PAGES`) vs `21` trang; lỗi `extractText` sau khi mở proxy | `20` trang chấp nhận; `21` trang trả `FILE_UNREADABLE`; exception bọc an toàn thành `Result.err` |
| `TC-UNIT-CV-05` | `CvController` | Reflection 9 routes (gồm `getCvFileUrlAsync`), `@Roles([ADMIN, USER])` trên từng method, `@HttpCode`, happy path & error mapping cả 9 endpoints | 9/9 method có đủ `JwtAuthGuard`, `RolesGuard`, `@Roles` và ánh xạ `ApiSuccessResponse` / `HttpException` chính xác |

### 2.3. Module `Scoring` (Luồng 5)
| Mã TC | Thành phần | Mục tiêu & Dữ liệu đầu vào | Kết quả mong đợi |
| :--- | :--- | :--- | :--- |
| `TC-UNIT-SCORE-01` | `ScoringRepository` & `ScoringWorkerService` *(Regression BUG-01)* | `updateSessionStatus(..., SCORING)` thất bại ở lần retry cuối (`retrycount >= retrylimit`) khi phiên đang ở trạng thái `SUBMITTED` | `markSessionFailed` lọc `status: { in: [SUBMITTED, SCORING] }` chuyển phiên sang `FAILED` thành công và phát SSE `answer-failed` |
| `TC-UNIT-SCORE-02` | `ScoringService` | Nhánh `findSessionResult` trả `err` | Trả `500 InternalServerError` an toàn không lộ thông tin DB |
| `TC-UNIT-SCORE-03` | `ScoringController` | Reflection `@Roles([ADMIN, USER])` trên cả 3 method (`streamScoringEvents`, `getJobStatus`, `getSessionResult`); client hủy đăng ký SSE (`unsubscribe()`) | Ngắt `interval(30_000)` heartbeat sạch sẽ, không đóng `ScoringEventBusService` của người dùng khác |
| `TC-UNIT-SCORE-04` | `validateScoringRubric` | `strengths`/`improvements` không phải mảng, phần tử con không phải object, điểm `Infinity`/`-Infinity`, chuỗi vượt giới hạn ký tự | Từ chối đúng mã lỗi domain (`InvalidStrengths`/`InvalidImprovements`/score range); cắt chuỗi đúng giới hạn cấu hình |
| `TC-UNIT-SCORE-05` | `ScoringQueueService` & Stress | Ánh xạ trạng thái `'cancelled'` → `FAILED`, bảo toàn `traceContext`, đo `registerQueueDepthGauge`, stress test hàng đợi | Trạng thái & telemetry chính xác; chịu tải đồng thời không rò rỉ job |

---

## 3. Đặc Tả Kịch Bản Kiểm Thử API Toàn Diện (Tầng 2 & Tầng 3 — 50 Endpoints)

| Mã nhóm | Công cụ & Phạm vi | Tiền điều kiện | Các bước chính & Dữ liệu đầu vào | Kết quả mong đợi |
| :--- | :--- | :--- | :--- | :--- |
| `TC-API-CV-E2E` | Supertest `test/cv.e2e-spec.ts` (9 endpoints `/api/cvs/*`) | `TestingModule` in-memory + `ValidationPipe` + `AllExceptionsFilter` | Gọi đủ 9 route: `signed-params`, `POST /cvs` (400/409/429/201), `GET /cvs`, `GET /cvs/:id`, `GET /cvs/:id/file-url` (200/400/401/404/500), `POST /parse` (COMPLETED + 4 mã FAILED + 409), `PATCH /parsed-data` (nested errors), `PUT /file`, `DELETE /cvs/:id` | Toàn bộ status code, envelope JSON, lọc ID nội bộ và bảo vệ IDOR đều chính xác |
| `TC-API-WORKFLOW` | Supertest `test/system-workflow.e2e-spec.ts` (3 kịch bản liên thông 6 modules) | 6 modules thật ghép trên in-memory store + `InMemoryPgBoss` | (1) Đăng ký → OTP → CV → Phỏng vấn → Nộp `202` → Worker → SSE `job-update` → Result → History/Stats; (2) IDOR & xóa CV trước khi Worker chạy (`cv_snapshot`); (3) Soft delete (`409` khi `IN_PROGRESS`, `404` IDOR, `200` khi `COMPLETED`, ẩn khỏi History/Stats/Scoring) | Toàn bộ hợp đồng liên module khớp 100%, không gãy schema hay phân quyền |
| `TC-API-NEWMAN-00..08` | Newman CLI `mockmate-api.postman_collection.json` (106 definitions / 123 executions) | Docker Compose (`Postgres + Redis + Mailpit`) + Backend kèm `mailpit-brevo-bridge.mjs` + Cloudinary & Gemini/Groq thật | Chạy tuần tự 9 thư mục `00` → `08`: kiểm tra `IsPasswordPolicy` (`01.0`), tự trích OTP từ Mailpit (`01.3–01.4`, `01.11–01.12`, `08.2–08.3`), upload PDF/PNG/MP4 kèm `asset_folder=InterviewIQ/video` (`05.2–05.3`), ký link `GET /cvs/:id/file-url`, poll `pg-boss`, kiểm tra công thức trọng số `0.4×content + 0.4×relevance + 0.2×confidence`, AI Insight + Cache Hit, Admin RBAC, IDOR và vòng đời Soft Delete (`07.3b`, `08.6b`, `08.16–08.20`) | 123/123 requests, 125/125 assertions pass, 0 failures; `POST /submit` trả `202` dưới 150ms |
| `TC-API-REALTIME` | `postman/verify-realtime.mjs` (WS `/cheat-logs` + SSE `/api/scoring/stream`) | Backend thật + 2 tài khoản User A & User B | (1) Handshake WS không token; (2) Gửi `cheat-log:record` có token + xác minh DB; (3) User B gửi IDOR vào session User A; (4) Mở đồng thời 2 stream SSE User A & User B, nộp bài kích hoạt worker thật | WS chặn không token (`Unauthorized`), ghi nhận `201`, chặn IDOR `404`; SSE trả `200 text/event-stream`, User A nhận `answer-scored`, User B nhận `0` sự kiện |

---

## 4. Đặc Tả 5 Kịch Bản Kiểm Thử Luồng Người Dùng Đầu-Cuối (Tầng 4 — System E2E)

| Mã kịch bản | Tên luồng | Tiền điều kiện | Các bước thực hiện trên trình duyệt (`http://localhost:5173`) | Kết quả mong đợi & Minh chứng |
| :--- | :--- | :--- | :--- | :--- |
| **E2E-01** | **Hành trình ứng viên mới trọn vẹn (Golden Path A → Z)** | Tài khoản email mới `@mockmate.local`, `sample-cv.pdf` | 1. Đăng ký `/register` → tự trích OTP từ Mailpit → xác thực `/register/verify` vào `/dashboard`.<br>2. Vào `/cvs`, upload PDF → chờ AI parse `COMPLETED` → bấm `"Xem file"` xác nhận `GET /api/cvs/:id/file-url` (`200`) → sửa kỹ năng `Playwright` trên `ParsedDataEditor` và lưu.<br>3. Vào `/interviews` tạo buổi mới + nhập JD → sinh 3 câu hỏi → bật camera/mic, ghi và nộp nền 3 câu trả lời có transcript → nộp bài (`202`).<br>4. Mở `/history/:id` chờ SSE tự cập nhật kết quả (không F5) → kiểm tra `ScoreBreakdownChart`, `FeedbackList`, `EmotionTimeline`, `HistoryQuestionPanel` → kiểm tra `/history` và `/dashboard`. | Tự đăng nhập vào `/dashboard`; CV `COMPLETED`, mở link ký `200`; SSE cập nhật bảng điểm không cần F5; `HistoryQuestionPanel` hiện video & transcript; Dashboard hiện `"Xu hướng điểm"` & số liệu thật.<br>*Ảnh:* `e2e-01-dashboard.png`, `e2e-01-cv-parsed.png`, `e2e-01-interview-room.png`, `e2e-01-history-result.png`, `e2e-01-history-list.png`, `e2e-01-dashboard-scored.png`. |
| **E2E-02** | **Ngân hàng câu hỏi, Chấm điểm `rule-based` & Xóa mềm buổi phỏng vấn** | Tài khoản seed `test@mockmate.dev` có sẵn phiên `COMPLETED` & CV | 1. Xem `EmotionTimeline` có thanh biểu cảm màu trên phiên seed.<br>2. Vào `/question-bank`, sau đó tạo buổi mới chọn 3 câu từ `BankPickerDialog`.<br>3. Ghi 3 video nhưng để trống toàn bộ transcript → nộp bài → mở kết quả qua link `"Xem kết quả chi tiết"`.<br>4. Quay về `/history`, bấm `"Xoá"` phiên vừa tạo qua `DeleteInterviewDialog` và xác nhận `"Xoá buổi"`. | Chọn đủ 3 câu từ Bank; worker chạy nhánh `rule-based` trả `0.0` tức thì; `DELETE /api/interviews/:id` trả `200`, hiện toast `"Đã xoá buổi phỏng vấn"` và xóa khỏi danh sách.<br>*Ảnh:* `e2e-02-seeded-emotion-timeline.png`, `e2e-02-bank-picker.png`, `e2e-02-rule-based-result.png`, `e2e-02-delete-dialog.png`. |
| **E2E-03** | **Giám sát gian lận & Gắn cờ báo cáo (`Cheat Detection`)** | Phiên `IN_PROGRESS` đã mở phòng phỏng vấn | 1. Xác nhận `IntegrityStatus` hiển thị trạng thái giám sát.<br>2. Mở tab mới kích hoạt `visibilitychange` (`TAB_SWITCH`) và `blur` cửa sổ > 300ms (`WINDOW_BLUR`).<br>3. Hoàn tất 3 câu, nộp bài và mở `/history/:id`. | Badge hiển thị `"2 lần vi phạm"`; trang chi tiết hiển thị khối `"Cảnh báo trong buổi"` (`CheatLogPanel`) với đủ 2 dòng *"Rời tab phỏng vấn"* và *"Chuyển sang cửa sổ khác"*.<br>*Ảnh:* `e2e-03-integrity-warning.png`, `e2e-03-cheat-log-panel.png`. |
| **E2E-04** | **Chịu lỗi & Phục hồi phiên (`Resilience & Recovery`)** | Tài khoản mới + phiên `IN_PROGRESS` | 1. Mở phòng với trình duyệt từ chối quyền Camera/Mic.<br>2. Mở phòng bình thường, nộp câu 1/3, tạo 1 `TAB_SWITCH`, bấm `F5` reload.<br>3. Bấm chuyển sang `"Lịch sử"` khi đang làm bài.<br>4. Hoàn tất câu 2–3, chặn request SSE lần 1 (`route.abort`) rồi nộp bài vào `/history/:id`.<br>5. Làm hỏng `access_token` trong `localStorage`, mở `/profile` kiểm tra Silent Refresh, sau đó đổi mật khẩu. | Từ chối Camera hiện alert và khóa nút `"Bắt đầu phỏng vấn"`; reload khôi phục đúng câu `2/3` và số vi phạm; `LeaveRoomGuard` bật hộp thoại `"Rời phòng phỏng vấn?"`; SSE tự reconnect (`sseAttempts >= 2`) và hiển thị điểm; Silent Refresh tự khôi phục phiên trên `/profile`; đổi mật khẩu tự đăng xuất về `/login` và đăng nhập lại bằng mật khẩu mới.<br>*Ảnh:* `e2e-04-camera-denied.png`, `e2e-04-leave-guard.png`, `e2e-04-profile-password-change.png`. |
| **E2E-05** | **Cô lập dữ liệu đa người dùng & SSE (`Security Isolation`)** | 2 `BrowserContext` song song (`User A` và `User B`) | 1. `User A` có phiên đang `IN_PROGRESS`, `User B` truy cập trực tiếp `/interviews/:sessionA`.<br>2. Mở luồng SSE xác thực cho `User B`, `User A` nộp bài kích hoạt chấm điểm.<br>3. `User B` truy cập `/history/:sessionA` trong lúc phiên chấm xong. | `User B` bị chặn trên phòng phỏng vấn (`"Phiên phỏng vấn không còn khả dụng"`) và lịch sử (`"Không tìm thấy buổi phỏng vấn"`); luồng SSE của `User B` nhận chính xác `0` sự kiện của `User A`.<br>*Ảnh:* `e2e-05-idor-blocked.png`. |
