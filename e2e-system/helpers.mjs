import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const FRONTEND_URL = process.env.FRONTEND_URL ?? 'http://localhost:5173';
export const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:3000';
export const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';
export const ARTIFACT_E2E_DIR = path.resolve('docs/testing/artifacts/e2e');
export const SAMPLE_CV_PATH = path.resolve('postman/fixtures/sample-cv.pdf');
export const SAMPLE_MP4_PATH = path.resolve('postman/fixtures/sample-answer.mp4');

const SAMPLE_MP4_BASE64 = fs.readFileSync(SAMPLE_MP4_PATH).toString('base64');

export async function loadPlaywright() {
  const customPath = process.env.PLAYWRIGHT_CORE_PATH;
  if (customPath) {
    const resolved = path.resolve(customPath);
    return import(pathToFileURL(resolved).href);
  }
  return import('playwright-core');
}

export function resolveChromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Could not locate Chrome executable. Checked: ${candidates.join(', ')}`,
  );
}

export async function launchChrome(pw, { fakeMedia = true } = {}) {
  const executablePath = resolveChromePath();
  const args = [
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--disable-default-apps',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ];
  if (fakeMedia) {
    args.push(
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    );
  }
  return pw.chromium.launch({
    executablePath,
    headless: process.env.HEADED !== '1',
    args,
  });
}

export async function createFakeMediaContext(browser, extraOptions = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 1366, height: 900 },
    permissions: ['camera', 'microphone'],
    ...extraOptions,
  });
  await ctx.addInitScript((b64) => {
    class MockMediaRecorder extends EventTarget {
      static isTypeSupported(mimeType) {
        return mimeType === 'video/mp4';
      }
      constructor(stream, options = {}) {
        super();
        this.stream = stream;
        this.mimeType = options.mimeType || 'video/mp4';
        this.state = 'inactive';
      }
      start() {
        this.state = 'recording';
      }
      stop() {
        if (this.state === 'inactive') return;
        this.state = 'inactive';
        setTimeout(() => {
          const binary = atob(b64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          const blob = new Blob([bytes], { type: 'video/mp4' });
          const dataEvent = new Event('dataavailable');
          Object.defineProperty(dataEvent, 'data', { value: blob });
          this.dispatchEvent(dataEvent);
          this.dispatchEvent(new Event('stop'));
        }, 15);
      }
    }
    window.MediaRecorder = MockMediaRecorder;

    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        // Use a deterministic canvas + WebAudio MediaStream in headless Windows Chrome:
        // Chrome's --use-fake-device-for-media-stream tracks can spontaneously emit `ended`
        // mid-interview under MediaPipe CPU load, dropping the stream between questions.
        const tracks = [];
        if (constraints?.video) {
          const canvas = document.createElement('canvas');
          canvas.width = 320;
          canvas.height = 240;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(0, 0, 320, 240);
          setInterval(() => {
            ctx.fillStyle = '#2563eb';
            ctx.fillRect(10, 10, 40, 40);
          }, 200);
          const vStream = canvas.captureStream(15);
          tracks.push(...vStream.getVideoTracks());
        }
        if (constraints?.audio) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          const ac = new AudioCtx();
          const osc = ac.createOscillator();
          const gain = ac.createGain();
          gain.gain.value = 0.001;
          const dest = ac.createMediaStreamDestination();
          osc.connect(gain);
          gain.connect(dest);
          osc.start();
          tracks.push(...dest.stream.getAudioTracks());
        }
        return new MediaStream(tracks);
      };
    }
  }, SAMPLE_MP4_BASE64);
  return ctx;
}

export async function saveScreenshot(page, fileName) {
  fs.mkdirSync(ARTIFACT_E2E_DIR, { recursive: true });
  const filePath = path.join(ARTIFACT_E2E_DIR, fileName);
  await page.screenshot({ path: filePath, fullPage: true });
  return filePath;
}

export async function apiJson(method, urlPath, { token, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BACKEND_URL}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-json
  }
  return { status: res.status, headers: res.headers, json, text };
}

export async function waitForMailpitOtp(
  email,
  { excludeId = null, timeoutMs = 15_000 } = {},
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const listRes = await fetch(`${MAILPIT_URL}/api/v1/messages?limit=30`);
    const listJson = await listRes.json();
    const match = (listJson.messages ?? []).find(
      (m) =>
        m.ID !== excludeId &&
        (m.To ?? []).some(
          (to) => (to.Address ?? '').toLowerCase() === email.toLowerCase(),
        ),
    );
    if (match?.ID) {
      const msgRes = await fetch(`${MAILPIT_URL}/api/v1/message/${match.ID}`);
      const msgJson = await msgRes.json();
      const otpMatch = /\b(\d{6})\b/.exec(msgJson.Text ?? '');
      if (otpMatch) return { otp: otpMatch[1], mailId: match.ID };
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for Mailpit OTP for ${email}`);
}

export async function registerUserViaApiAndMailpit(email, password, fullName) {
  const reg = await apiJson('POST', '/api/auth/register', {
    body: { email, password, fullName },
  });
  if (reg.status !== 200) {
    throw new Error(`Register ${email} failed (${reg.status}): ${reg.text}`);
  }
  const { otp } = await waitForMailpitOtp(email);
  const ver = await apiJson('POST', '/api/auth/register/verify', {
    body: { email, otp },
  });
  if (ver.status !== 201) {
    throw new Error(`Verify ${email} failed (${ver.status}): ${ver.text}`);
  }
  return {
    accessToken: ver.json.data.accessToken,
    refreshToken: ver.json.data.refreshToken,
  };
}

export async function uploadAndParseSampleCvViaApi(token) {
  const signedRes = await apiJson('POST', '/api/cvs/signed-params', { token });
  if (signedRes.status !== 200) {
    throw new Error(
      `signed-params failed (${signedRes.status}): ${signedRes.text}`,
    );
  }
  const p = signedRes.json.data;
  const pdfBuffer = fs.readFileSync(SAMPLE_CV_PATH);
  const form = new FormData();
  form.append(
    'file',
    new Blob([pdfBuffer], { type: 'application/pdf' }),
    'sample-cv.pdf',
  );
  form.append('api_key', p.apiKey);
  form.append('timestamp', String(p.timestamp));
  form.append('signature', p.signature);
  form.append('public_id', p.cloudinaryPublicId);
  form.append('asset_folder', p.assetFolder);
  form.append('allowed_formats', p.allowedFormats);

  const cloudRes = await fetch(p.uploadUrl, { method: 'POST', body: form });
  if (!cloudRes.ok) {
    throw new Error(
      `Cloudinary CV upload failed (${cloudRes.status}): ${await cloudRes.text()}`,
    );
  }

  const createRes = await apiJson('POST', '/api/cvs', {
    token,
    body: {
      fileName: 'e2e-sample-cv.pdf',
      cloudinaryPublicId: p.cloudinaryPublicId,
    },
  });
  if (createRes.status !== 201) {
    throw new Error(
      `POST /api/cvs failed (${createRes.status}): ${createRes.text}`,
    );
  }
  const cvId = createRes.json.data.publicId;

  const parseRes = await apiJson('POST', `/api/cvs/${cvId}/parse`, { token });
  if (parseRes.status !== 200 || parseRes.json?.data?.parseStatus !== 'COMPLETED') {
    throw new Error(
      `POST /api/cvs/${cvId}/parse failed (${parseRes.status}): ${parseRes.text}`,
    );
  }
  return cvId;
}

export async function loginViaUi(page, email, password) {
  await page.goto(`${FRONTEND_URL}/login`, { waitUntil: 'networkidle' });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.waitForURL('**/dashboard', { timeout: 20_000 });
  await page
    .getByRole('heading', { name: /Xin chào/ })
    .waitFor({ state: 'visible', timeout: 10_000 });
  await page.waitForFunction(
    () => Boolean(localStorage.getItem('interviewiq:user')),
    null,
    { timeout: 10_000 },
  );
}

export async function enableLobbyCameraAndEnter(page, enterButtonText = 'Bắt đầu phỏng vấn') {
  for (let attempt = 0; attempt < 3; attempt++) {
    const enterBtn = page.getByRole('button', { name: enterButtonText });
    await enterBtn.waitFor({ state: 'visible', timeout: 15_000 });
    if (!(await enterBtn.isDisabled())) {
      await enterBtn.click();
      return;
    }
    const enableBtn = page.getByRole('button', {
      name: /Bật camera và micro|Thử lại/,
    });
    if (await enableBtn.isVisible().catch(() => false)) {
      await enableBtn.click();
    }
    try {
      await page.waitForFunction(
        (label) => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) =>
            b.textContent?.includes(label),
          );
          return btn && !btn.disabled;
        },
        enterButtonText,
        { timeout: 8_000 },
      );
      await enterBtn.click();
      return;
    } catch {
      const alerts = await page.locator('[role="alert"]').allTextContents().catch(() => []);
      if (alerts.length) {
        console.log(`  [Camera retry ${attempt + 1}] alerts:`, alerts);
      }
    }
  }
  throw new Error(`Button "${enterButtonText}" stayed disabled after enabling camera/mic`);
}

export async function recordAndSubmitAnswer(
  page,
  { transcript = '', recordMs = 1600 } = {},
) {
  const retryDeviceBtn = page.getByRole('button', {
    name: /Bật camera và micro|Thử lại/,
  });
  if (await retryDeviceBtn.isVisible().catch(() => false)) {
    await retryDeviceBtn.click();
  }
  const startRecBtn = page.getByRole('button', { name: 'Bắt đầu ghi' });
  await startRecBtn.waitFor({ state: 'visible', timeout: 15_000 });
  await startRecBtn.click();

  const stopRecBtn = page.getByRole('button', { name: 'Dừng ghi' });
  await stopRecBtn.waitFor({ state: 'visible', timeout: 10_000 });
  await page.waitForTimeout(recordMs);
  await stopRecBtn.click();

  const retakeBtn = page.getByRole('button', { name: 'Ghi lại' });
  await retakeBtn.waitFor({ state: 'visible', timeout: 15_000 });

  if (transcript) {
    const textarea = page.getByLabel('Ghi chú câu trả lời');
    await textarea.waitFor({ state: 'visible', timeout: 10_000 });
    await textarea.fill(transcript);
  }

  const saveAnswerResPromise = page.waitForResponse(
    (res) =>
      res.url().includes('/answer') &&
      !res.url().includes('/signed-params') &&
      res.request().method() === 'PUT',
    { timeout: 45_000 },
  );

  try {
    await page.getByRole('button', { name: 'Nộp câu trả lời' }).click();
    const saveRes = await saveAnswerResPromise;
    if (saveRes.status() !== 200) {
      throw new Error(
        `PUT .../answer returned ${saveRes.status()}: ${await saveRes.text()}`,
      );
    }
  } catch (err) {
    const alerts = await page
      .locator('[role="alert"]')
      .allTextContents()
      .catch(() => []);
    if (alerts.length) console.log('  [UI Alerts]', alerts);
    throw err;
  }
  await page.waitForTimeout(300);
}

export async function submitInterviewSession(page, sessionId) {
  const submitBtn = page.getByRole('button', { name: 'Nộp bài phỏng vấn' });
  await submitBtn.waitFor({ state: 'visible', timeout: 15_000 });
  await page.waitForFunction(
    () => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Nộp bài phỏng vấn'),
      );
      return Boolean(btn && !btn.disabled);
    },
    null,
    { timeout: 30_000 },
  );
  await submitBtn.click();

  const submitPromise = page.waitForResponse(
    (res) =>
      res.url().endsWith(`/api/interview-session/${sessionId}/submit`) &&
      res.request().method() === 'POST',
    { timeout: 20_000 },
  );
  await page.getByRole('button', { name: 'Xác nhận nộp' }).click();
  return submitPromise;
}
