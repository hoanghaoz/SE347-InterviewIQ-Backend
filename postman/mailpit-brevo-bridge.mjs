/**
 * Test-only preload hook for local Newman / Playwright runs after PR #55
 * switched AuthModule to HttpEmailSender (Brevo HTTPS API).
 *
 * Usage:
 *   BREVO_API_KEY=local-test-brevo-key node --import ./postman/mailpit-brevo-bridge.mjs dist/src/main.js
 *
 * Intercepts ONLY POST https://api.brevo.com/v3/smtp/email calls made by
 * HttpEmailSender and forwards the rendered email into local Mailpit SMTP
 * (127.0.0.1:1025) so automated OTP extraction keeps working without editing
 * any production authentication source code or consuming real Brevo quota.
 */
import nodemailer from 'nodemailer';

const BREVO_SEND_URL = 'https://api.brevo.com/v3/smtp/email';
const MAILPIT_HOST = process.env.MAIL_HOST || '127.0.0.1';
const MAILPIT_PORT = Number(process.env.MAIL_PORT || 1025);

const transporter = nodemailer.createTransport({
  host: MAILPIT_HOST,
  port: MAILPIT_PORT,
  secure: false,
});

const originalFetch = globalThis.fetch.bind(globalThis);

globalThis.fetch = async (input, init) => {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;

  if (url !== BREVO_SEND_URL) {
    return originalFetch(input, init);
  }

  const headers = new Headers(init?.headers ?? {});
  if (!headers.get('api-key')) {
    return new Response(
      JSON.stringify({ message: 'Missing api-key header' }),
      { status: 401, headers: { 'content-type': 'application/json' } },
    );
  }

  const payload = JSON.parse(String(init?.body ?? '{}'));
  const sender = payload.sender ?? {};
  const from = sender.name
    ? `"${sender.name}" <${sender.email}>`
    : sender.email;
  const to = Array.isArray(payload.to)
    ? payload.to.map((r) => r.email).join(', ')
    : '';

  const info = await transporter.sendMail({
    from,
    to,
    subject: payload.subject,
    text: payload.textContent,
    html: payload.htmlContent,
  });

  return new Response(
    JSON.stringify({ messageId: info.messageId || 'local-mailpit' }),
    { status: 201, headers: { 'content-type': 'application/json' } },
  );
};

console.log(
  `[mailpit-brevo-bridge] Forwarding ${BREVO_SEND_URL} -> smtp://${MAILPIT_HOST}:${MAILPIT_PORT}`,
);
