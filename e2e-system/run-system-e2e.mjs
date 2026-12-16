import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ARTIFACT_E2E_DIR,
  BACKEND_URL,
  FRONTEND_URL,
  SAMPLE_CV_PATH,
  apiJson,
  createFakeMediaContext,
  enableLobbyCameraAndEnter,
  launchChrome,
  loadPlaywright,
  loginViaUi,
  recordAndSubmitAnswer,
  registerUserViaApiAndMailpit,
  saveScreenshot,
  submitInterviewSession,
  uploadAndParseSampleCvViaApi,
  waitForMailpitOtp,
} from './helpers.mjs';

const REPORT_PATH = path.join(ARTIFACT_E2E_DIR, 'e2e-report.json');
const SEED_EMAIL = process.env.SEED_USER_EMAIL ?? 'test@mockmate.dev';
const SEED_PASSWORD = process.env.SEED_USER_PASSWORD ?? 'password123';

const scenarios = [];

async function runScenario(id, title, fn) {
  const startedAt = Date.now();
  console.log(`\n=== [${id}] ${title} ===`);
  try {
    const details = await fn();
    const durationMs = Date.now() - startedAt;
    scenarios.push({
      id,
      title,
      status: 'PASSED',
      durationMs,
      details: details ?? {},
    });
    console.log(`[PASS] ${id} (${durationMs}ms)`);
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    const message = error instanceof Error ? error.stack || error.message : String(error);
    scenarios.push({
      id,
      title,
      status: 'FAILED',
      durationMs,
      error: message,
    });
    console.error(`[FAIL] ${id} (${durationMs}ms): ${message}`);
    throw error;
  }
}

async function main() {
  const pw = await loadPlaywright();
  const browser = await launchChrome(pw, { fakeMedia: true });
  const screenshots = [];

  try {
    // =========================================================================
    // E2E-01: Golden Path Ứng viên Mới Trọn vẹn (A -> Z)
    // =========================================================================
    await runScenario(
      'E2E-01',
      'New Candidate Golden Path (Register -> OTP -> CV Upload/Parse/Edit -> Interview -> AI Scoring via SSE)',
      async () => {
        const ctx = await createFakeMediaContext(browser);
        const page = await ctx.newPage();
        const email = `e2e01.${Date.now()}@mockmate.local`;
        const password = 'Password123!';
        const fullName = 'Nguyen Van E2E';
        let uploadedCvId = null;

        try {
          // 1. Register + Mailpit OTP auto-verify -> Dashboard
          await page.goto(`${FRONTEND_URL}/register`, { waitUntil: 'networkidle' });
          await page.locator('#register-fullName').fill(fullName);
          await page.locator('#register-email').fill(email);
          await page.locator('#register-password').fill(password);
          await page.locator('#register-confirm').fill(password);
          await page.getByRole('button', { name: 'Gửi mã xác nhận' }).click();
          await page.waitForURL('**/register/verify', { timeout: 15_000 });

          const { otp } = await waitForMailpitOtp(email);
          await page.locator('input[autocomplete="one-time-code"]').fill(otp);
          await page.waitForURL('**/dashboard', { timeout: 20_000 });
          await page
            .getByRole('heading', { name: `Xin chào, ${fullName}` })
            .waitFor({ state: 'visible', timeout: 10_000 });
          screenshots.push(await saveScreenshot(page, 'e2e-01-dashboard.png'));

          // 2. Upload PDF CV -> Auto-parse -> Edit Parsed Data
          await page.getByRole('link', { name: 'CV của tôi' }).click();
          await page.waitForURL('**/cvs', { timeout: 10_000 });
          await page.getByText('Kéo thả CV vào đây').waitFor({ state: 'visible', timeout: 10_000 });

          const [createCvRes, parseCvRes] = await Promise.all([
            page.waitForResponse(
              (res) =>
                res.url().endsWith('/api/cvs') && res.request().method() === 'POST',
              { timeout: 45_000 },
            ),
            page.waitForResponse(
              (res) =>
                /\/api\/cvs\/[^/]+\/parse$/.test(res.url()) &&
                res.request().method() === 'POST',
              { timeout: 60_000 },
            ),
            page
              .getByRole('button', { name: 'Chọn hoặc kéo thả file CV' })
              .locator('input[type="file"]')
              .setInputFiles(SAMPLE_CV_PATH),
          ]);

          assert.equal(createCvRes.status(), 201);
          const createCvJson = await createCvRes.json();
          uploadedCvId = createCvJson.data.publicId;

          assert.equal(parseCvRes.status(), 200);
          const parseCvJson = await parseCvRes.json();
          assert.equal(parseCvJson.data.parseStatus, 'COMPLETED');

          const editBtn = page.getByRole('button', { name: 'Chỉnh sửa' });
          await editBtn.waitFor({ state: 'visible', timeout: 15_000 });
          screenshots.push(await saveScreenshot(page, 'e2e-01-cv-parsed.png'));

          // Verify PR #31 + #54 signed CV PDF view link (GET /api/cvs/:id/file-url)
          const [cvPopup, fileUrlRes] = await Promise.all([
            page.waitForEvent('popup', { timeout: 10_000 }),
            page.waitForResponse(
              (res) =>
                res.url().endsWith(`/api/cvs/${uploadedCvId}/file-url`) &&
                res.request().method() === 'GET',
              { timeout: 15_000 },
            ),
            page.getByRole('button', { name: 'Xem file' }).click(),
          ]);
          assert.equal(fileUrlRes.status(), 200);
          const fileUrlJson = await fileUrlRes.json();
          assert.ok(
            typeof fileUrlJson.data?.url === 'string' &&
              fileUrlJson.data.url.includes('image/download'),
            'Expected signed Cloudinary download URL from GET /api/cvs/:id/file-url',
          );
          await cvPopup.close();

          await editBtn.click();
          const toolsInput = page.getByLabel('Công cụ');
          const currentTools = await toolsInput.inputValue();
          await toolsInput.fill(
            currentTools ? `${currentTools}, Playwright` : 'Playwright',
          );
          await page.getByRole('button', { name: 'Lưu', exact: true }).click();
          await page
            .getByText('Playwright')
            .first()
            .waitFor({ state: 'visible', timeout: 15_000 });

          // 3. Create Session -> Generate 3 Questions -> Start -> Record 3 Answers -> Submit -> Live SSE on /history/:id
          await page.getByRole('link', { name: 'Phòng phỏng vấn' }).click();
          await page.waitForURL('**/interviews', { timeout: 10_000 });
          await page.getByRole('button', { name: 'Tạo buổi mới' }).click();

          await page.getByLabel('Chọn CV').selectOption(uploadedCvId);
          await page
            .getByLabel('Tên buổi phỏng vấn')
            .fill('E2E-01 Backend Mock Interview');
          await page
            .getByLabel('Mô tả công việc / JD')
            .fill(
              'Backend Engineer proficient in NestJS, PostgreSQL indexing, Redis caching, and Docker.',
            );
          await page.getByRole('button', { name: 'Tạo phòng' }).click();
          await page.waitForURL(/\/interviews\/[0-9a-f-]{36}$/i, {
            timeout: 15_000,
          });
          const sessionId = page.url().split('/').pop();

          await page.locator('#question-count').selectOption('3');
          await page.getByRole('button', { name: 'Sinh câu hỏi' }).click();
          await page
            .getByText('3 câu hỏi')
            .first()
            .waitFor({ state: 'visible', timeout: 60_000 });

          await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
          await enableLobbyCameraAndEnter(page, 'Bắt đầu phỏng vấn');

          const sampleTranscripts = [
            'Dependency Injection trong NestJS giúp tách rời các phụ thuộc thông qua IoC container, dễ thay thế khi viết unit test với mock repository.',
            'Để tối ưu truy vấn chậm trong PostgreSQL, tôi chạy EXPLAIN ANALYZE tìm Seq Scan, tạo B-Tree hoặc Composite Index phù hợp và kết hợp Redis cache.',
            'Khi API production gặp sự cố chậm đột ngột, tôi kiểm tra log, metric DB, thực hiện rollback nếu mới deploy và cô lập bottleneck.',
          ];
          for (let i = 0; i < 3; i++) {
            await recordAndSubmitAnswer(page, {
              transcript: sampleTranscripts[i],
              recordMs: 1500,
            });
          }
          screenshots.push(
            await saveScreenshot(page, 'e2e-01-interview-room.png'),
          );

          const submitRes = await submitInterviewSession(page, sessionId);
          assert.equal(submitRes.status(), 202);

          await page.getByRole('link', { name: 'Về danh sách' }).waitFor({
            state: 'visible',
            timeout: 10_000,
          });

          // Navigate to /history/:id and wait for live SSE auto-update (no reload)
          await page.goto(`${FRONTEND_URL}/history/${sessionId}`, {
            waitUntil: 'domcontentloaded',
          });

          await page
            .locator('svg[role="img"][aria-label*="Biểu đồ 3 tiêu chí"]')
            .waitFor({ state: 'visible', timeout: 60_000 });
          await page
            .getByText('Điểm mạnh')
            .first()
            .waitFor({ state: 'visible', timeout: 10_000 });
          await page
            .getByText('Biểu cảm theo từng câu hỏi')
            .waitFor({ state: 'visible', timeout: 10_000 });
          // Verify PR #26 HistoryQuestionPanel renders saved video & transcript per question
          await page
            .getByRole('heading', { name: 'Câu hỏi và câu trả lời' })
            .waitFor({ state: 'visible', timeout: 10_000 });
          await page
            .locator('video[aria-label="Video câu trả lời 1"]')
            .waitFor({ state: 'visible', timeout: 10_000 });
          screenshots.push(
            await saveScreenshot(page, 'e2e-01-history-result.png'),
          );

          await page.getByRole('link', { name: /Lịch sử phỏng vấn/ }).click();
          await page.waitForURL('**/history', { timeout: 10_000 });
          await page
            .getByText('E2E-01 Backend Mock Interview')
            .first()
            .waitFor({ state: 'visible', timeout: 10_000 });
          screenshots.push(await saveScreenshot(page, 'e2e-01-history-list.png'));

          // Verify PR #26 real Dashboard stats & charts after scoring completes
          await page.getByRole('link', { name: 'Tổng quan', exact: true }).click();
          await page.waitForURL('**/dashboard', { timeout: 10_000 });
          await page
            .getByRole('heading', { name: 'Xu hướng điểm' })
            .waitFor({ state: 'visible', timeout: 15_000 });
          screenshots.push(
            await saveScreenshot(page, 'e2e-01-dashboard-scored.png'),
          );

          const accessToken = await page.evaluate(() =>
            JSON.parse(
              localStorage.getItem('interviewiq:access_token') || 'null',
            ),
          );
          if (uploadedCvId && accessToken) {
            await apiJson('DELETE', `/api/cvs/${uploadedCvId}`, {
              token: accessToken,
            });
          }

          return { email, uploadedCvId, sessionId };
        } finally {
          await ctx.close();
        }
      },
    );

    // =========================================================================
    // E2E-02: Question Bank Reuse & Rule-Based Empty-Transcript Scoring
    // =========================================================================
    await runScenario(
      'E2E-02',
      'Question Bank Reuse + Empty Transcript Rule-Based Scoring (0.0) + Seeded EmotionTimeline',
      async () => {
        const ctx = await createFakeMediaContext(browser);
        const page = await ctx.newPage();

        try {
          await loginViaUi(page, SEED_EMAIL, SEED_PASSWORD);
          const token = await page.evaluate(() =>
            JSON.parse(
              localStorage.getItem('interviewiq:access_token') || 'null',
            ),
          );

          // Ensure seeded session questions are in test user's Question Bank & inspect EmotionTimeline on seeded session
          const historyRes = await apiJson('GET', '/api/interviews?pageSize=50', {
            token,
          });
          assert.equal(historyRes.status, 200);
          const seededSession =
            historyRes.json.data.items.find(
              (i) => i.status === 'COMPLETED' && i.title.includes('Backend Engineer'),
            ) ?? historyRes.json.data.items.find((i) => i.status === 'COMPLETED');
          assert.ok(seededSession, 'Expected seeded COMPLETED session');

          await apiJson('POST', '/api/question-bank', {
            token,
            body: { sessionPublicId: seededSession.id },
          });

          // Verify seeded EmotionTimeline renders colored bars in UI
          await page.goto(`${FRONTEND_URL}/history/${seededSession.id}`, {
            waitUntil: 'networkidle',
          });
          await page
            .getByText('Biểu cảm theo từng câu hỏi')
            .waitFor({ state: 'visible', timeout: 15_000 });
          await page
            .getByText('Bình thản')
            .first()
            .waitFor({ state: 'visible', timeout: 10_000 });
          screenshots.push(
            await saveScreenshot(page, 'e2e-02-seeded-emotion-timeline.png'),
          );

          // Visit /question-bank page
          await page.getByRole('link', { name: 'Ngân hàng câu hỏi' }).click();
          await page.waitForURL('**/question-bank', { timeout: 10_000 });
          await page
            .getByRole('heading', { name: 'Ngân hàng câu hỏi' })
            .waitFor({ state: 'visible', timeout: 10_000 });

          // Create Session #2 via UI and pick 3 questions from Question Bank
          await page.getByRole('link', { name: 'Phòng phỏng vấn' }).click();
          await page.waitForURL('**/interviews', { timeout: 10_000 });
          await page.getByRole('button', { name: 'Tạo buổi mới' }).click();

          const cvsRes = await apiJson('GET', '/api/cvs', { token });
          const completedCv = cvsRes.json.data.find(
            (cv) => cv.parseStatus === 'COMPLETED' && cv.isActive,
          );
          assert.ok(completedCv, 'Expected COMPLETED CV for seed user');

          await page.getByLabel('Chọn CV').selectOption(completedCv.publicId);
          await page
            .getByLabel('Tên buổi phỏng vấn')
            .fill('E2E-02 Bank & Rule-Based');
          await page.getByRole('button', { name: 'Tạo phòng' }).click();
          await page.waitForURL(/\/interviews\/[0-9a-f-]{36}$/i, {
            timeout: 15_000,
          });
          const session2Id = page.url().split('/').pop();

          await page.getByRole('button', { name: 'Dùng câu từ ngân hàng' }).click();
          const dialog = page.getByRole('dialog');
          await dialog.waitFor({ state: 'visible', timeout: 10_000 });
          const checkboxes = dialog.locator('input[type="checkbox"]');
          await checkboxes.first().waitFor({ state: 'visible', timeout: 10_000 });
          await checkboxes.nth(0).check();
          await checkboxes.nth(1).check();
          await checkboxes.nth(2).check();
          screenshots.push(await saveScreenshot(page, 'e2e-02-bank-picker.png'));

          await dialog.getByRole('button', { name: 'Dùng 3 câu' }).click();
          await page
            .getByText('3 câu hỏi')
            .first()
            .waitFor({ state: 'visible', timeout: 15_000 });

          await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
          await enableLobbyCameraAndEnter(page, 'Bắt đầu phỏng vấn');

          for (let i = 0; i < 3; i++) {
            await recordAndSubmitAnswer(page, { transcript: '', recordMs: 1300 });
          }

          const submitRes = await submitInterviewSession(page, session2Id);
          assert.equal(submitRes.status(), 202);

          const detailLink = page.getByRole('link', {
            name: 'Xem kết quả chi tiết',
          });
          await detailLink.waitFor({ state: 'visible', timeout: 30_000 });
          await detailLink.click();
          await page.waitForURL(`**/history/${session2Id}`, { timeout: 10_000 });
          await page
            .locator('svg[role="img"][aria-label*="Biểu đồ 3 tiêu chí"]')
            .waitFor({ state: 'visible', timeout: 45_000 });
          await page
            .getByText(/rule-based/i)
            .first()
            .waitFor({ state: 'visible', timeout: 10_000 });
          screenshots.push(
            await saveScreenshot(page, 'e2e-02-rule-based-result.png'),
          );

          // Verify PR #29 + #52 soft delete via DeleteInterviewDialog on /history
          await page.getByRole('link', { name: /Lịch sử phỏng vấn/ }).click();
          await page.waitForURL('**/history', { timeout: 10_000 });
          const deleteBtn = page
            .getByRole('button', { name: 'Xoá E2E-02 Bank & Rule-Based' })
            .first();
          await deleteBtn.waitFor({ state: 'visible', timeout: 10_000 });
          await deleteBtn.click();
          await page
            .getByRole('heading', { name: 'Xoá buổi phỏng vấn?' })
            .waitFor({ state: 'visible', timeout: 10_000 });
          screenshots.push(
            await saveScreenshot(page, 'e2e-02-delete-dialog.png'),
          );

          const [deleteRes] = await Promise.all([
            page.waitForResponse(
              (res) =>
                res.url().endsWith(`/api/interviews/${session2Id}`) &&
                res.request().method() === 'DELETE',
              { timeout: 15_000 },
            ),
            page.getByRole('button', { name: 'Xoá buổi', exact: true }).click(),
          ]);
          assert.equal(deleteRes.status(), 200);
          await page
            .getByText('Đã xoá buổi phỏng vấn')
            .first()
            .waitFor({ state: 'visible', timeout: 10_000 });

          return { seededSessionId: seededSession.id, session2Id, softDeleted: true };
        } finally {
          await ctx.close();
        }
      },
    );

    // =========================================================================
    // E2E-03: Giám sát Gian lận & Gắn cờ Báo cáo (Cheat Detection)
    // =========================================================================
    await runScenario(
      'E2E-03',
      'Live Integrity Monitoring (TAB_SWITCH + WINDOW_BLUR) & CheatLogPanel Verification',
      async () => {
        const ctx = await createFakeMediaContext(browser);
        const page = await ctx.newPage();

        try {
          await loginViaUi(page, SEED_EMAIL, SEED_PASSWORD);
          const token = await page.evaluate(() =>
            JSON.parse(
              localStorage.getItem('interviewiq:access_token') || 'null',
            ),
          );
          const cvsRes = await apiJson('GET', '/api/cvs', { token });
          const completedCv = cvsRes.json.data.find(
            (cv) => cv.parseStatus === 'COMPLETED' && cv.isActive,
          );
          const bankRes = await apiJson('GET', '/api/question-bank?pageSize=5', {
            token,
          });
          const bankIds = bankRes.json.data.items.slice(0, 3).map((i) => i.id);
          assert.equal(bankIds.length, 3);

          const createRes = await apiJson('POST', '/api/interview-session', {
            token,
            body: {
              cvPublicId: completedCv.publicId,
              title: 'E2E-03 Cheat Detection Room',
              jobDescription: 'Integrity monitoring test session',
            },
          });
          assert.equal(createRes.status, 201);
          const session3Id = createRes.json.data.publicId;

          const fromBankRes = await apiJson(
            'POST',
            `/api/interview-session/${session3Id}/questions/from-bank`,
            { token, body: { itemPublicIds: bankIds } },
          );
          assert.equal(fromBankRes.status, 200);

          const startRes = await apiJson(
            'POST',
            `/api/interview-session/${session3Id}/start`,
            { token },
          );
          assert.equal(startRes.status, 200);

          await page.goto(`${FRONTEND_URL}/interviews/${session3Id}`, {
            waitUntil: 'networkidle',
          });
          await enableLobbyCameraAndEnter(page, 'Bắt đầu phỏng vấn');
          await page
            .getByText(
              /Đang giám sát|Đang tải nhận diện khuôn mặt|Chỉ ghi nhận rời tab và thoát toàn màn hình/,
            )
            .first()
            .waitFor({ state: 'visible', timeout: 15_000 });

          // 1. Trigger TAB_SWITCH (real second tab + deterministic visibilityState hidden for headless Chrome)
          const tab2 = await ctx.newPage();
          await tab2.goto('about:blank');
          await tab2.bringToFront();
          await page.evaluate(() => {
            Object.defineProperty(document, 'visibilityState', {
              configurable: true,
              value: 'hidden',
            });
            document.dispatchEvent(new Event('visibilitychange'));
          });
          await page.waitForTimeout(450);
          await page.evaluate(() => {
            Object.defineProperty(document, 'visibilityState', {
              configurable: true,
              value: 'visible',
            });
            document.dispatchEvent(new Event('visibilitychange'));
          });
          await page.bringToFront();
          await tab2.close();
          await page.waitForTimeout(300);

          // 2. Trigger WINDOW_BLUR (> 300ms grace)
          await page.evaluate(() => {
            Object.defineProperty(document, 'hasFocus', {
              configurable: true,
              value: () => false,
            });
            window.dispatchEvent(new Event('blur'));
          });
          await page.waitForTimeout(550);
          await page.evaluate(() => {
            Object.defineProperty(document, 'hasFocus', {
              configurable: true,
              value: () => true,
            });
            window.dispatchEvent(new Event('focus'));
          });
          await page.waitForTimeout(600);

          const badge = page.getByText(/^\d+\s*lần vi phạm$/).first();
          await badge.waitFor({ state: 'visible', timeout: 10_000 });
          const badgeText = await badge.textContent();
          const countMatch = /(\d+)/.exec(badgeText || '');
          assert.ok(
            countMatch && Number(countMatch[1]) >= 2,
            `Expected >= 2 violations in IntegrityStatus badge, got "${badgeText}"`,
          );
          screenshots.push(
            await saveScreenshot(page, 'e2e-03-integrity-warning.png'),
          );

          for (let i = 0; i < 3; i++) {
            await recordAndSubmitAnswer(page, { transcript: '', recordMs: 1200 });
          }

          const submitRes = await submitInterviewSession(page, session3Id);
          assert.equal(submitRes.status(), 202);

          const detailLink = page.getByRole('link', {
            name: 'Xem kết quả chi tiết',
          });
          await detailLink.waitFor({ state: 'visible', timeout: 30_000 });
          await detailLink.click();
          await page.waitForURL(`**/history/${session3Id}`, { timeout: 10_000 });
          await page
            .locator('svg[role="img"][aria-label*="Biểu đồ 3 tiêu chí"]')
            .waitFor({ state: 'visible', timeout: 45_000 });
          await page
            .getByRole('heading', { name: 'Cảnh báo trong buổi' })
            .waitFor({ state: 'visible', timeout: 10_000 });
          await page
            .getByText('Rời tab phỏng vấn')
            .first()
            .waitFor({ state: 'visible', timeout: 10_000 });
          await page
            .getByText('Chuyển sang cửa sổ khác')
            .first()
            .waitFor({ state: 'visible', timeout: 10_000 });
          screenshots.push(
            await saveScreenshot(page, 'e2e-03-cheat-log-panel.png'),
          );

          return { session3Id, badgeText };
        } finally {
          await ctx.close();
        }
      },
    );

    // =========================================================================
    // E2E-04: Resilience & Recovery (Camera Denied, Reload, LeaveGuard, SSE Reconnect, Silent Refresh + Change Password)
    // =========================================================================
    await runScenario(
      'E2E-04',
      'Resilience & Recovery (Denied Camera, F5 Resume, LeaveRoomGuard, SSE Reconnect, Silent Refresh & Password Change)',
      async () => {
        const userCEmail = `e2e04.${Date.now()}@mockmate.local`;
        const userCPass1 = 'Password123!';
        const userCPass2 = 'NewPass456!';

        const { accessToken: tokenC } = await registerUserViaApiAndMailpit(
          userCEmail,
          userCPass1,
          'Resilience User C',
        );
        const cvCId = await uploadAndParseSampleCvViaApi(tokenC);
        const createRes = await apiJson('POST', '/api/interview-session', {
          token: tokenC,
          body: {
            cvPublicId: cvCId,
            title: 'E2E-04 Resilience Session',
            jobDescription: 'Resilience test session',
          },
        });
        assert.equal(createRes.status, 201);
        const sessionCId = createRes.json.data.publicId;

        const genRes = await apiJson(
          'POST',
          `/api/interview-session/${sessionCId}/questions/generate`,
          { token: tokenC, body: { count: 3 } },
        );
        assert.equal(genRes.status, 200);

        const startRes = await apiJson(
          'POST',
          `/api/interview-session/${sessionCId}/start`,
          { token: tokenC },
        );
        assert.equal(startRes.status, 200);

        // 4.1 Denied Camera / Mic Permission
        const deniedCtx = await browser.newContext({
          viewport: { width: 1366, height: 900 },
        });
        await deniedCtx.addInitScript(() => {
          Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: {
              getUserMedia: () =>
                Promise.reject(
                  new DOMException('Permission denied', 'NotAllowedError'),
                ),
            },
          });
        });
        const deniedPage = await deniedCtx.newPage();
        try {
          await loginViaUi(deniedPage, userCEmail, userCPass1);
          await deniedPage.goto(`${FRONTEND_URL}/interviews/${sessionCId}`, {
            waitUntil: 'networkidle',
          });
          await deniedPage
            .getByRole('button', { name: 'Bật camera và micro' })
            .click();
          await deniedPage
            .getByRole('alert')
            .filter({ hasText: 'Chưa được cấp quyền camera hoặc micro' })
            .waitFor({ state: 'visible', timeout: 10_000 });
          const startBtnDisabled = await deniedPage
            .getByRole('button', { name: 'Bắt đầu phỏng vấn' })
            .isDisabled();
          assert.equal(startBtnDisabled, true);
          screenshots.push(
            await saveScreenshot(deniedPage, 'e2e-04-camera-denied.png'),
          );
        } finally {
          await deniedCtx.close();
        }

        // 4.2 - 4.5 Normal Fake Media Context for User C
        const ctx = await createFakeMediaContext(browser);
        const page = await ctx.newPage();
        try {
          await loginViaUi(page, userCEmail, userCPass1);
          await page.goto(`${FRONTEND_URL}/interviews/${sessionCId}`, {
            waitUntil: 'networkidle',
          });
          await enableLobbyCameraAndEnter(page, 'Bắt đầu phỏng vấn');

          // Save Q1/3 then trigger 1 TAB_SWITCH
          await recordAndSubmitAnswer(page, { transcript: '', recordMs: 1200 });
          await page.evaluate(() => {
            Object.defineProperty(document, 'visibilityState', {
              configurable: true,
              value: 'hidden',
            });
            document.dispatchEvent(new Event('visibilitychange'));
          });
          await page.waitForTimeout(450);
          await page.evaluate(() => {
            Object.defineProperty(document, 'visibilityState', {
              configurable: true,
              value: 'visible',
            });
            document.dispatchEvent(new Event('visibilitychange'));
          });
          await page
            .getByText(/^\d+\s*lần vi phạm$/)
            .first()
            .waitFor({ state: 'visible', timeout: 10_000 });

          // 4.2 Mid-interview F5 reload -> verify resume at Q2/3 and preserved violation count
          await page.reload({ waitUntil: 'networkidle' });
          await page
            .getByText('Bạn đã nộp 1/3 câu và sẽ làm tiếp từ câu 2.')
            .waitFor({ state: 'visible', timeout: 15_000 });
          await enableLobbyCameraAndEnter(page, 'Tiếp tục phỏng vấn');

          await page
            .getByText('Câu 2/3')
            .first()
            .waitFor({ state: 'visible', timeout: 10_000 });
          await page
            .getByText(/^\d+\s*lần vi phạm$/)
            .first()
            .waitFor({ state: 'visible', timeout: 10_000 });

          // 4.3 LeaveRoomGuard blocks accidental navigation
          await page.getByRole('link', { name: 'Lịch sử', exact: true }).click();
          await page
            .getByRole('heading', { name: 'Rời phòng phỏng vấn?' })
            .waitFor({ state: 'visible', timeout: 10_000 });
          screenshots.push(await saveScreenshot(page, 'e2e-04-leave-guard.png'));
          await page.getByRole('button', { name: 'Ở lại' }).click();
          assert.ok(page.url().includes(`/interviews/${sessionCId}`));

          // Finish Q2 & Q3 (give Q3 real answer so AI scoring takes >3s for SSE drop + reconnect)
          await recordAndSubmitAnswer(page, { transcript: '', recordMs: 1200 });
          await recordAndSubmitAnswer(page, {
            transcript:
              'Sử dụng EXPLAIN ANALYZE, index B-Tree trên PostgreSQL và Redis cache để giảm tải database.',
            recordMs: 1200,
          });

          // 4.4 SSE Drop + Auto Reconnect
          let sseAttempts = 0;
          await page.route('**/api/scoring/stream', async (route) => {
            sseAttempts += 1;
            if (sseAttempts === 1) {
              await route.abort('failed');
            } else {
              await route.continue();
            }
          });

          const submitRes = await submitInterviewSession(page, sessionCId);
          assert.equal(submitRes.status(), 202);

          // SPA navigation to /history -> /history/:sessionCId avoids cold Vite reload during 1s SSE backoff
          await page.getByRole('link', { name: 'Lịch sử', exact: true }).click();
          await page.waitForURL('**/history', { timeout: 10_000 });
          await page
            .getByRole('link', { name: 'E2E-04 Resilience Session' })
            .first()
            .click();
          await page.waitForURL(`**/history/${sessionCId}`, { timeout: 10_000 });
          await page
            .locator('svg[role="img"][aria-label*="Biểu đồ 3 tiêu chí"]')
            .waitFor({ state: 'visible', timeout: 45_000 });
          assert.ok(
            sseAttempts >= 2,
            `Expected SSE reconnect attempts >= 2, got ${sseAttempts}`,
          );
          await page.unroute('**/api/scoring/stream');

          // 4.5 Silent Refresh on invalid accessToken + Change Password auto-logout
          await page.evaluate(() => {
            localStorage.setItem(
              'interviewiq:access_token',
              JSON.stringify('corrupted.expired.jwt.token'),
            );
          });
          await page.goto(`${FRONTEND_URL}/profile`, {
            waitUntil: 'networkidle',
          });
          await page
            .getByRole('heading', { name: 'Hồ sơ cá nhân' })
            .waitFor({ state: 'visible', timeout: 15_000 });
          await page
            .getByText(userCEmail)
            .first()
            .waitFor({ state: 'visible', timeout: 10_000 });

          await page.locator('#password-currentPassword').fill(userCPass1);
          await page.locator('#password-newPassword').fill(userCPass2);
          await page.locator('#password-confirmPassword').fill(userCPass2);
          screenshots.push(
            await saveScreenshot(page, 'e2e-04-profile-password-change.png'),
          );
          await page.getByRole('button', { name: 'Đổi mật khẩu' }).click();
          await page.waitForURL('**/login', { timeout: 15_000 });

          await loginViaUi(page, userCEmail, userCPass2);
          const freshTokenC = await page.evaluate(() =>
            JSON.parse(
              localStorage.getItem('interviewiq:access_token') || 'null',
            ),
          );
          if (freshTokenC) {
            await apiJson('DELETE', `/api/cvs/${cvCId}`, { token: freshTokenC });
          }

          return { userCEmail, sessionCId, sseAttempts };
        } finally {
          await ctx.close();
        }
      },
    );

    // =========================================================================
    // E2E-05: Multi-User Data & SSE Isolation (User A vs User B)
    // =========================================================================
    await runScenario(
      'E2E-05',
      'Multi-User Security Isolation (IDOR Blocked on /interviews/:id, /history/:id, and SSE Stream)',
      async () => {
        const userBEmail = `e2e05.userb.${Date.now()}@mockmate.local`;
        const userBPass = 'Password123!';
        const { accessToken: tokenB } = await registerUserViaApiAndMailpit(
          userBEmail,
          userBPass,
          'Isolated User B',
        );

        const ctxA = await createFakeMediaContext(browser);
        const ctxB = await createFakeMediaContext(browser);
        const pageA = await ctxA.newPage();
        const pageB = await ctxB.newPage();

        const sseControllerB = new AbortController();
        const leakedSseEvents = [];

        try {
          await loginViaUi(pageA, SEED_EMAIL, SEED_PASSWORD);
          const tokenA = await pageA.evaluate(() =>
            JSON.parse(
              localStorage.getItem('interviewiq:access_token') || 'null',
            ),
          );

          const cvsRes = await apiJson('GET', '/api/cvs', { token: tokenA });
          const completedCv = cvsRes.json.data.find(
            (cv) => cv.parseStatus === 'COMPLETED' && cv.isActive,
          );
          const bankRes = await apiJson('GET', '/api/question-bank?pageSize=5', {
            token: tokenA,
          });
          const bankIds = bankRes.json.data.items.slice(0, 3).map((i) => i.id);

          const createRes = await apiJson('POST', '/api/interview-session', {
            token: tokenA,
            body: {
              cvPublicId: completedCv.publicId,
              title: 'E2E-05 User A Private Session',
              jobDescription: 'Confidential User A interview',
            },
          });
          assert.equal(createRes.status, 201);
          const sessionAId = createRes.json.data.publicId;

          await apiJson(
            'POST',
            `/api/interview-session/${sessionAId}/questions/from-bank`,
            { token: tokenA, body: { itemPublicIds: bankIds } },
          );
          await apiJson('POST', `/api/interview-session/${sessionAId}/start`, {
            token: tokenA,
          });

          // Open User B browser session and verify User A's active room is blocked
          await loginViaUi(pageB, userBEmail, userBPass);
          await pageB.goto(`${FRONTEND_URL}/interviews/${sessionAId}`, {
            waitUntil: 'networkidle',
          });
          await pageB
            .getByRole('heading', { name: 'Phiên phỏng vấn không còn khả dụng' })
            .waitFor({ state: 'visible', timeout: 15_000 });

          // Open authenticated SSE listener for User B to guarantee zero event leakage
          const sseResB = await fetch(`${BACKEND_URL}/api/scoring/stream`, {
            headers: {
              Authorization: `Bearer ${tokenB}`,
              Accept: 'text/event-stream',
            },
            signal: sseControllerB.signal,
          });
          assert.equal(sseResB.status, 200);
          const readerB = sseResB.body.getReader();
          const decoderB = new TextDecoder();
          (async () => {
            let buf = '';
            try {
              while (true) {
                const { done, value } = await readerB.read();
                if (done) break;
                buf += decoderB.decode(value, { stream: true });
                if (buf.includes(sessionAId)) leakedSseEvents.push(buf);
              }
            } catch {
              // aborted
            }
          })();

          // User A submits session (0 answers -> fast rule-based) and watches /history/:sessionAId
          const submitRes = await apiJson(
            'POST',
            `/api/interview-session/${sessionAId}/submit`,
            {
              token: tokenA,
              body: {
                cvPublicId: completedCv.publicId,
                totalQuestions: 3,
                durationSeconds: 20,
              },
            },
          );
          assert.equal(submitRes.status, 202);

          // User B visits /history/:sessionAId while User A's job is active -> must see 404 NotFound EmptyState
          await pageB.goto(`${FRONTEND_URL}/history/${sessionAId}`, {
            waitUntil: 'networkidle',
          });
          await pageB
            .getByRole('heading', { name: 'Không tìm thấy buổi phỏng vấn' })
            .waitFor({ state: 'visible', timeout: 15_000 });
          await pageB
            .getByText('Buổi này không tồn tại hoặc không thuộc tài khoản của bạn.')
            .waitFor({ state: 'visible', timeout: 10_000 });
          screenshots.push(await saveScreenshot(pageB, 'e2e-05-idor-blocked.png'));

          // Wait for scoring job to complete, then verify User A views result while User B SSE leaked 0 events
          const jobIdA = submitRes.json.data.jobId;
          for (let i = 0; i < 20; i++) {
            const st = await apiJson('GET', `/api/scoring/jobs/${jobIdA}/status`, {
              token: tokenA,
            });
            if (st.json?.data?.status === 'COMPLETED') break;
            await new Promise((r) => setTimeout(r, 1000));
          }

          await pageA.goto(`${FRONTEND_URL}/history/${sessionAId}`, {
            waitUntil: 'domcontentloaded',
          });
          await pageA
            .locator('svg[role="img"][aria-label*="Biểu đồ 3 tiêu chí"]')
            .waitFor({ state: 'visible', timeout: 20_000 });

          assert.equal(
            leakedSseEvents.length,
            0,
            'User B SSE stream received User A session event!',
          );

          return { sessionAId, userBEmail, leakedSseEvents: leakedSseEvents.length };
        } finally {
          sseControllerB.abort();
          await ctxA.close();
          await ctxB.close();
        }
      },
    );

    fs.mkdirSync(ARTIFACT_E2E_DIR, { recursive: true });
    fs.writeFileSync(
      REPORT_PATH,
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          frontendUrl: FRONTEND_URL,
          backendUrl: BACKEND_URL,
          passed: scenarios.filter((s) => s.status === 'PASSED').length,
          failed: scenarios.filter((s) => s.status === 'FAILED').length,
          total: scenarios.length,
          scenarios,
          screenshots,
        },
        null,
        2,
      ),
    );
    console.log(`\nAll ${scenarios.length}/${scenarios.length} System E2E scenarios PASSED.`);
    console.log(`Report written to ${REPORT_PATH}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  fs.mkdirSync(ARTIFACT_E2E_DIR, { recursive: true });
  fs.writeFileSync(
    REPORT_PATH,
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        frontendUrl: FRONTEND_URL,
        backendUrl: BACKEND_URL,
        passed: scenarios.filter((s) => s.status === 'PASSED').length,
        failed: scenarios.filter((s) => s.status === 'FAILED').length,
        total: scenarios.length,
        scenarios,
        fatalError: err instanceof Error ? err.message : String(err),
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
});
