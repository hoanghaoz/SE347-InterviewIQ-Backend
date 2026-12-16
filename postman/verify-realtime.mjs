import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { io } from 'socket.io-client';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';
const SEED_EMAIL = process.env.SEED_USER_EMAIL ?? 'test@mockmate.dev';
const SEED_PASSWORD = process.env.SEED_USER_PASSWORD ?? 'password123';
const REPORT_PATH = path.resolve('docs/testing/artifacts/realtime-report.json');

const checks = [];

async function runCheck(name, fn) {
  const startedAt = Date.now();
  try {
    const detail = await fn();
    checks.push({
      name,
      status: 'PASSED',
      durationMs: Date.now() - startedAt,
      detail: detail ?? null,
    });
    console.log(`  [PASS] ${name} (${Date.now() - startedAt}ms)`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    checks.push({
      name,
      status: 'FAILED',
      durationMs: Date.now() - startedAt,
      error: message,
    });
    console.error(`  [FAIL] ${name}: ${message}`);
    throw error;
  }
}

async function apiJson(method, urlPath, { token, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-json response
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function waitForMailpitOtp(email, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const listRes = await fetch(`${MAILPIT_URL}/api/v1/messages?limit=20`);
    const listJson = await listRes.json();
    const match = (listJson.messages ?? []).find((m) =>
      (m.To ?? []).some(
        (to) => (to.Address ?? '').toLowerCase() === email.toLowerCase(),
      ),
    );
    if (match?.ID) {
      const msgRes = await fetch(`${MAILPIT_URL}/api/v1/message/${match.ID}`);
      const msgJson = await msgRes.json();
      const otpMatch = /\b(\d{6})\b/.exec(msgJson.Text ?? '');
      if (otpMatch) return otpMatch[1];
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for Mailpit OTP for ${email}`);
}

async function registerUserViaMailpit(email, password, fullName) {
  const reg = await apiJson('POST', '/api/auth/register', {
    body: { email, password, fullName },
  });
  assert.equal(reg.status, 200, `Register failed: ${reg.text}`);
  const otp = await waitForMailpitOtp(email);
  const ver = await apiJson('POST', '/api/auth/register/verify', {
    body: { email, otp },
  });
  assert.equal(ver.status, 201, `Verify failed: ${ver.text}`);
  return ver.json.data.accessToken;
}

function connectSocket(token) {
  return new Promise((resolve, reject) => {
    const socket = io(`${BASE_URL}/cheat-logs`, {
      transports: ['websocket'],
      auth: token ? { token } : {},
      reconnection: false,
      timeout: 8000,
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Socket connection timed out'));
    }, 8000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(err);
    });
  });
}

function emitWithAck(socket, event, payload, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Ack timeout for ${event}`)),
      timeoutMs,
    );
    socket.emit(event, payload, (ack) => {
      clearTimeout(timer);
      resolve(ack);
    });
  });
}

function openSseReader(token) {
  const controller = new AbortController();
  const events = [];
  let responseMeta = null;

  const readyPromise = (async () => {
    const res = await fetch(`${BASE_URL}/api/scoring/stream`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'text/event-stream',
      },
      signal: controller.signal,
    });
    responseMeta = {
      status: res.status,
      contentType: res.headers.get('content-type') ?? '',
    };
    if (!res.ok || !res.body) {
      throw new Error(`SSE open failed with status ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    (async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            if (!frame.trim()) continue;
            let eventName = 'message';
            const dataLines = [];
            for (const line of frame.split(/\r?\n/)) {
              if (line.startsWith('event:')) {
                eventName = line.slice('event:'.length).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice('data:'.length).trim());
              }
            }
            const rawData = dataLines.join('\n');
            let parsed = rawData;
            try {
              parsed = JSON.parse(rawData);
            } catch {
              // keep raw string
            }
            events.push({ event: eventName, data: parsed });
          }
        }
      } catch (err) {
        if (err?.name !== 'AbortError') {
          // ignore stream abort on close
        }
      }
    })();

    return responseMeta;
  })();

  return {
    readyPromise,
    events,
    close: () => controller.abort(),
  };
}

async function waitForEvent(events, predicate, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = events.find(predicate);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
}

async function main() {
  console.log(`\nRunning MockMate Live Realtime Verifier against ${BASE_URL}\n`);
  const socketsToClose = [];
  const sseToClose = [];

  try {
    let tokenA;
    let tokenB;
    let cvPublicId;
    let sessionId;
    let jobId;

    await runCheck('Setup: Login User A & register isolated User B', async () => {
      const loginRes = await apiJson('POST', '/api/auth/login', {
        body: { email: SEED_EMAIL, password: SEED_PASSWORD },
      });
      assert.equal(loginRes.status, 200, `User A login failed: ${loginRes.text}`);
      tokenA = loginRes.json.data.accessToken;

      const userBEmail = `qa.rt.userb.${Date.now()}@mockmate.local`;
      tokenB = await registerUserViaMailpit(
        userBEmail,
        'Password123!',
        'Realtime Isolation User B',
      );

      const cvsRes = await apiJson('GET', '/api/cvs', { token: tokenA });
      assert.equal(cvsRes.status, 200);
      const completedCv = cvsRes.json.data.find(
        (cv) => cv.parseStatus === 'COMPLETED',
      );
      assert.ok(completedCv, 'Expected a COMPLETED CV for seed user');
      cvPublicId = completedCv.publicId;

      const createRes = await apiJson('POST', '/api/interview-session', {
        token: tokenA,
        body: {
          cvPublicId,
          title: 'Realtime WS + SSE Verification Session',
          jobDescription: 'Verify Socket.IO /cheat-logs and SSE /api/scoring/stream',
        },
      });
      assert.equal(createRes.status, 201, `Create session failed: ${createRes.text}`);
      sessionId = createRes.json.data.publicId;

      const startRes = await apiJson(
        'POST',
        `/api/interview-session/${sessionId}/start`,
        { token: tokenA },
      );
      assert.equal(startRes.status, 200, `Start session failed: ${startRes.text}`);
      return { sessionId };
    });

    await runCheck(
      'WS /cheat-logs: Reject unauthenticated handshake (Unauthorized)',
      async () => {
        let errorMessage = '';
        try {
          const sock = await connectSocket(null);
          sock.disconnect();
        } catch (err) {
          errorMessage = err instanceof Error ? err.message : String(err);
        }
        assert.match(errorMessage, /Unauthorized/i);
        return { errorMessage };
      },
    );

    const clientEventId = crypto.randomUUID();
    let recordedLogId = '';

    await runCheck(
      'WS /cheat-logs: Authenticated cheat-log:record returns 201 & persists',
      async () => {
        const sockA = await connectSocket(tokenA);
        socketsToClose.push(sockA);

        const ack1 = await emitWithAck(sockA, 'cheat-log:record', {
          sessionPublicId: sessionId,
          eventType: 'WINDOW_BLUR',
          occurredAt: new Date().toISOString(),
          description: 'Live WS cheat-log test',
          clientEventId,
        });
        assert.equal(ack1?.statusCode, 201, `Unexpected WS ack: ${JSON.stringify(ack1)}`);
        assert.equal(ack1?.success, true);
        assert.equal(ack1?.data?.log?.eventType, 'WINDOW_BLUR');
        assert.equal(ack1?.data?.summary?.totalCount, 1);
        recordedLogId = ack1.data.log.id;

        // Idempotency check: re-emit identical clientEventId
        const ack2 = await emitWithAck(sockA, 'cheat-log:record', {
          sessionPublicId: sessionId,
          eventType: 'WINDOW_BLUR',
          occurredAt: new Date().toISOString(),
          description: 'Live WS cheat-log test duplicate',
          clientEventId,
        });
        assert.equal(ack2?.statusCode, 201);
        assert.equal(ack2?.data?.log?.id, recordedLogId);
        assert.equal(ack2?.data?.summary?.totalCount, 1);

        // Verify REST endpoint observes the WS-persisted log
        const restRes = await apiJson(
          'GET',
          `/api/interview-session/${sessionId}/cheat-logs`,
          { token: tokenA },
        );
        assert.equal(restRes.status, 200);
        assert.equal(restRes.json.data.summary.totalCount, 1);
        assert.equal(restRes.json.data.logs[0].id, recordedLogId);
        return { recordedLogId, totalCount: 1 };
      },
    );

    await runCheck(
      'WS /cheat-logs: Block cross-user IDOR cheat-log:record (404)',
      async () => {
        const sockB = await connectSocket(tokenB);
        socketsToClose.push(sockB);

        const ackB = await emitWithAck(sockB, 'cheat-log:record', {
          sessionPublicId: sessionId,
          eventType: 'TAB_SWITCH',
          occurredAt: new Date().toISOString(),
          description: 'IDOR attempt',
          clientEventId: crypto.randomUUID(),
        });
        assert.equal(ackB?.success, false);
        assert.equal(ackB?.statusCode, 404);
        return { statusCode: ackB.statusCode, code: ackB.code };
      },
    );

    await runCheck(
      'SSE /api/scoring/stream: Live 200 text/event-stream, job-update delivery & User B isolation',
      async () => {
        const sseA = openSseReader(tokenA);
        const sseB = openSseReader(tokenB);
        sseToClose.push(sseA, sseB);

        const [metaA, metaB] = await Promise.all([
          sseA.readyPromise,
          sseB.readyPromise,
        ]);
        assert.equal(metaA.status, 200);
        assert.match(metaA.contentType, /text\/event-stream/i);
        assert.equal(metaB.status, 200);
        assert.match(metaB.contentType, /text\/event-stream/i);

        // Submit session (0 transcripts -> fast deterministic rule-based scoring)
        const submitRes = await apiJson(
          'POST',
          `/api/interview-session/${sessionId}/submit`,
          {
            token: tokenA,
            body: {
              cvPublicId,
              totalQuestions: 1,
              durationSeconds: 15,
            },
          },
        );
        assert.equal(submitRes.status, 202, `Submit failed: ${submitRes.text}`);
        jobId = submitRes.json.data.jobId;

        const jobEvent = await waitForEvent(
          sseA.events,
          (e) =>
            e.event === 'job-update' &&
            e.data?.payload?.sessionId === sessionId &&
            e.data?.type === 'answer-scored',
          25_000,
        );
        assert.ok(
          jobEvent,
          `Did not receive SSE job-update for session ${sessionId}. Received: ${JSON.stringify(sseA.events)}`,
        );
        assert.equal(jobEvent.data.jobId, jobId);
        assert.equal(jobEvent.data.payload.overallScore, 0);

        // Allow brief window to confirm User B receives zero events for User A's session
        await new Promise((r) => setTimeout(r, 800));
        const leaked = sseB.events.filter(
          (e) =>
            e.event === 'job-update' &&
            e.data?.payload?.sessionId === sessionId,
        );
        assert.equal(leaked.length, 0, 'User B SSE stream leaked User A event!');

        return {
          status: metaA.status,
          contentType: metaA.contentType,
          receivedEvent: jobEvent.data,
          userBLeakedEvents: leaked.length,
        };
      },
    );

    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    fs.writeFileSync(
      REPORT_PATH,
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          baseUrl: BASE_URL,
          passed: checks.filter((c) => c.status === 'PASSED').length,
          failed: checks.filter((c) => c.status === 'FAILED').length,
          total: checks.length,
          checks,
        },
        null,
        2,
      ),
    );
    console.log(`\nAll ${checks.length}/${checks.length} realtime checks PASSED.`);
    console.log(`Report saved to ${REPORT_PATH}`);
  } finally {
    for (const sse of sseToClose) sse.close();
    for (const sock of socketsToClose) sock.disconnect();
  }
}

main().catch((err) => {
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(
    REPORT_PATH,
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        baseUrl: BASE_URL,
        passed: checks.filter((c) => c.status === 'PASSED').length,
        failed: checks.filter((c) => c.status === 'FAILED').length,
        total: checks.length,
        checks,
        fatalError: err instanceof Error ? err.message : String(err),
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
});
