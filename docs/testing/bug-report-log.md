# Nhật Ký Lỗi & Khắc Phục (Bug Report Log) — MockMate AI (InterviewIQ)

> **Phạm vi:** Các lỗi phát hiện trong quá trình kiểm toán mã nguồn, viết Unit Test, kiểm thử tích hợp API (Supertest/Newman) và kiểm thử hệ thống đầu-cuối (Playwright E2E) trong Sprint 6 (`30/11/2026 – 16/12/2026`).  
> **Nguyên tắc xử lý:** Lỗi thuộc module `scoring` (Luồng 5 sở hữu) và hạ tầng kiểm thử được sửa trực tiếp kèm regression test. Lỗi thuộc mã nguồn nghiệp vụ của Luồng 1–4 được ghi nhận đầy đủ nguyên nhân gốc rễ và báo cáo chủ luồng xử lý theo đúng quy tắc Đóng gói Luồng.

---

## 1. Bảng Tổng Hợp Nhật Ký Lỗi

| Mã lỗi | Mức độ | Phân loại / Module | Chủ sở hữu | Trạng thái | Tóm tắt lỗi |
| :--- | :---: | :--- | :---: | :---: | :--- |
| **BUG-01** | **High** | Backend — `scoring` (`ScoringRepository`) | Luồng 5 (HoangBi) | ✅ **Closed / Verified** | `markSessionFailed` lọc cứng `status: SCORING` khiến phiên bị kẹt vĩnh viễn ở `SUBMITTED` nếu lỗi hết retry trước khi chuyển sang `SCORING` |
| **BUG-02** | **Medium** | Frontend — `authentication` (`RegisterPage`, `ChangePasswordForm`) | Luồng 4 (Hoàng) | 🟡 **Open / Reported** | Thiếu kiểm tra & gợi ý luật mật khẩu mạnh (`IsPasswordPolicy`: chữ hoa, số, ký tự đặc biệt) trên form Frontend sau khi Backend PR #51 siết luật |
| **BUG-03** | **Medium** | Backend DevX — `scripts/doctor-cli.ts` & `AuthModule` | Luồng 1 & Luồng 4 | 🟡 **Open / Reported** | Sau Backend PR #55 (`HttpEmailSender` Brevo), `npm run doctor` vẫn kiểm `MAIL_HOST`/`MAIL_PORT` thay vì `BREVO_API_KEY`; thiếu biến `MAIL_DRIVER=smtp\|brevo` cho môi trường dev Mailpit |
| **BUG-04** | **Low** | Test Harness — `e2e-system/helpers.mjs` | Luồng 5 (HoangBi) | ✅ **Resolved (Test)** | Track giả lập của Chrome Headless (`--use-fake-device-for-media-stream`) tự phát sự kiện `ended` trên Windows dưới tải MediaPipe làm ngắt stream giữa các câu hỏi |

---

## 2. Chi Tiết Từng Lỗi & Phương Án Khắc Phục

### BUG-01 — Phiên phỏng vấn bị kẹt vĩnh viễn ở trạng thái `SUBMITTED` khi `updateSessionStatus` lỗi hết retry
- **Mức độ:** High | **Trạng thái:** ✅ Closed / Verified (`commit 9a7ec20`)
- **Phát hiện tại:** Kiểm toán chéo `scoring-worker.service.ts` và `scoring.repo.ts` khi viết Unit Test Tầng 1.
- **Nguyên nhân gốc rễ (Root Cause):**
  - Trong `ScoringWorkerService.runJob`, bước đầu tiên gọi `scoringRepo.updateSessionStatus(session.id, SessionStatus.SCORING)`.
  - Nếu lệnh DB này thất bại liên tiếp đến lần retry cuối (`retrycount >= retrylimit`), khối `catch` gọi `scoringRepo.markSessionFailed(sessionId, reason)`.
  - Tuy nhiên `ScoringRepository.markSessionFailed` trước đó lọc cứng `where: { id: sessionId, status: SessionStatus.SCORING }`, nên câu lệnh `updateMany` cập nhật `0` dòng khi phiên vẫn đang ở trạng thái `SUBMITTED`. Kết quả là phiên kẹt vĩnh viễn ở `SUBMITTED` và giao diện người dùng chờ vô hạn.
- **Giải pháp khắc phục:**
  - Cập nhật `src/modules/scoring/infrastructure/scoring.repo.ts`: đổi điều kiện lọc thành `status: { in: [SessionStatus.SUBMITTED, SessionStatus.SCORING] }`.
  - Bổ sung regression unit test trong `scoring.repo.spec.ts` và `scoring-worker.service.spec.ts` giả lập lỗi ở lần retry cuối và xác nhận phiên chuyển sang `FAILED` kèm phát SSE `answer-failed`.
- **Kiểm chứng:** Pass 100% trong `npm test` (89/89 suites) và `test/scoring.e2e-spec.ts`.

---

### BUG-02 — Lệch kiểm tra chính sách mật khẩu (`IsPasswordPolicy`) giữa Backend và Frontend
- **Mức độ:** Medium | **Trạng thái:** 🟡 Open / Reported cho Luồng 4 (Hoàng)
- **Phát hiện tại:** Đối chiếu Backend PR #51 (`568b3e8`) với mã nguồn `frontend/main` (`f8b0383` / `0abcfdd`).
- **Mô tả tái hiện:**
  1. Truy cập `/register` hoặc mục Đổi mật khẩu trên `/profile`.
  2. Nhập mật khẩu `password123` (đủ 8 ký tự nhưng thiếu chữ hoa và ký tự đặc biệt).
  3. Bấm gửi form.
- **Nguyên nhân gốc rễ (Root Cause):**
  - Backend PR #51 đã áp dụng `@IsPasswordPolicy()` trên `RegisterDto`, `ResetPasswordDto`, `ChangePasswordDto` yêu cầu tối thiểu 1 chữ hoa (`\p{Lu}`), 1 chữ số và 1 ký tự đặc biệt.
  - Frontend (`src/pages/auth/RegisterPage.tsx` và `src/components/profile/ChangePasswordForm.tsx`) hiện vẫn chỉ kiểm tra độ dài `8–72` ký tự và chưa hiển thị gợi ý chính sách mật khẩu mạnh. Form cho phép submit và người dùng nhận lỗi `400 Bad Request` tiếng Anh thô từ backend.
- **Hướng khắc phục đề xuất:**
  - Bổ sung hàm kiểm tra cùng 3 luật regex (chữ hoa Unicode, chữ số, ký tự đặc biệt) và dòng gợi ý tiếng Việt trên `RegisterPage.tsx` và `ChangePasswordForm.tsx` (không áp dụng lên `LoginPage.tsx` để tương thích tài khoản cũ).

---

### BUG-03 — `scripts/doctor-cli.ts` chưa kiểm tra `BREVO_API_KEY` và thiếu cơ chế chọn driver Mailpit cho dev local
- **Mức độ:** Medium | **Trạng thái:** 🟡 Open / Reported cho Luồng 1 & Luồng 4
- **Phát hiện tại:** Đối chiếu Backend PR #55 (`c8fc236`, `feat/auth-http-email-sender`) với `scripts/doctor-cli.ts` và kiểm thử Docker Compose cục bộ.
- **Nguyên nhân gốc rễ (Root Cause):**
  - PR #55 đổi cứng `IEmailSender` trong `AuthModule` từ `SmtpEmailSender` sang `HttpEmailSender` (gọi Brevo HTTPS API, `configService.getOrThrow('BREVO_API_KEY')`).
  - `scripts/doctor-cli.ts` (dòng 83–85) vẫn kiểm tra `MAIL_HOST`, `MAIL_PORT`, `MAIL_FROM` thay vì `BREVO_API_KEY`. Do đó `npm run doctor` báo đạt dù thiếu `BREVO_API_KEY` khiến server crash ngay khi khởi động.
  - Ngoài ra, việc gắn cứng `HttpEmailSender` khiến dịch vụ `mailpit` trong `compose.yml` không còn nhận được email OTP khi dev cục bộ.
- **Giải pháp tạm thời cho kiểm thử & hướng khắc phục đề xuất:**
  - *Giải pháp kiểm thử (đã áp dụng, không chạm code Luồng 4):* Bổ sung preload test-only `postman/mailpit-brevo-bridge.mjs` chuyển tiếp request Brevo sang Mailpit SMTP cục bộ khi chạy Newman & Playwright E2E.
  - *Hướng khắc phục đề xuất cho team:* Cập nhật `scripts/doctor-cli.ts` kiểm tra `BREVO_API_KEY`, và cân nhắc thêm biến `MAIL_DRIVER=smtp|brevo` trong `AuthModule` để môi trường dev dùng trực tiếp Mailpit mà không cần Brevo key.

---

### BUG-04 — Stream media giả lập của Chrome Headless tự ngắt (`ended`) giữa buổi phỏng vấn khi chạy E2E trên Windows
- **Mức độ:** Low | **Trạng thái:** ✅ Resolved trong Test Harness (`e2e-system/helpers.mjs`)
- **Phát hiện tại:** Chạy kịch bản `E2E-02` bằng Playwright Headless Chrome trên Windows 11.
- **Nguyên nhân gốc rễ (Root Cause):**
  - Chrome Headless với cờ `--use-fake-device-for-media-stream` đôi khi phát sự kiện `track.onended` bất ngờ khi MediaPipe chạy phân tích khuôn mặt song song trên CPU; `useInterviewRecorder` xử lý đúng thiết kế bằng cách giải phóng stream và yêu cầu bật lại thiết bị, làm bước ghi câu 2 không thấy nút `"Bắt đầu ghi"`.
- **Giải pháp khắc phục:**
  - Cập nhật `createFakeMediaContext` trong `e2e-system/helpers.mjs` tạo `MediaStream` ổn định trực tiếp từ `HTMLCanvasElement.captureStream(15)` + `WebAudio` và thêm bước tự khôi phục thiết bị trong `recordAndSubmitAnswer`.
- **Kiểm chứng:** Chạy lại toàn bộ 5/5 kịch bản `E2E-01` → `E2E-05` pass 100% ổn định.
