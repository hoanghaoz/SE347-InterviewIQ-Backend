import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpEmailSender } from './http-email-sender';

describe('HttpEmailSender', () => {
  const API_KEY = 'xkeysib-super-secret';
  const OTP = '012345';

  const env: Record<string, string> = {
    BREVO_API_KEY: API_KEY,
    MAIL_FROM: 'InterviewIQ <no-reply@interviewiq.dev>',
  };

  const buildConfig = (values: Record<string, string | undefined>) =>
    ({
      get: (key: string) => values[key],
      getOrThrow: (key: string) => {
        const value = values[key];
        if (value === undefined) throw new Error(`Missing ${key}`);
        return value;
      },
    }) as unknown as ConfigService;

  const buildSender = (values: Record<string, string | undefined> = env) =>
    new HttpEmailSender(buildConfig(values));

  const okResponse = () =>
    new Response(JSON.stringify({ messageId: 'id' }), { status: 201 });

  let fetchMock: jest.SpyInstance<Promise<Response>, Parameters<typeof fetch>>;
  let loggerError: jest.SpyInstance;

  const sentRequest = () => {
    const [url, init] = fetchMock.mock.calls[0];
    const headers = init?.headers as Record<string, string>;
    const body = JSON.parse(init?.body as string) as {
      sender: { name?: string; email: string };
      to: { email: string }[];
      subject: string;
      textContent: string;
      htmlContent: string;
    };
    return { url, init, headers, body };
  };

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch');
    loggerError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('constructor', () => {
    it.each([
      ['BREVO_API_KEY is missing', { BREVO_API_KEY: undefined }],
      ['MAIL_FROM is missing', { MAIL_FROM: undefined }],
      ['MAIL_FROM has no email address', { MAIL_FROM: 'InterviewIQ' }],
    ])('throws when %s', (_case, override) => {
      expect(() => buildSender({ ...env, ...override })).toThrow();
    });
  });

  describe('sendOtp', () => {
    it('posts the otp to Brevo with the api key, sender, recipient and a timeout', async () => {
      fetchMock.mockResolvedValue(okResponse());

      const result = await buildSender().sendOtp('a@x.com', OTP);

      expect(result.isOk()).toBe(true);
      const { url, init, headers, body } = sentRequest();
      expect(url).toBe('https://api.brevo.com/v3/smtp/email');
      expect(init?.method).toBe('POST');
      expect(headers['api-key']).toBe(API_KEY);
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      expect(body.sender).toEqual({
        name: 'InterviewIQ',
        email: 'no-reply@interviewiq.dev',
      });
      expect(body.to).toEqual([{ email: 'a@x.com' }]);
      expect(body.subject).toBe('Mã xác thực đăng ký');
      expect(body.textContent).toContain(OTP);
      expect(body.htmlContent).toContain(OTP);
    });

    it('accepts a plain address as the sender', async () => {
      fetchMock.mockResolvedValue(okResponse());

      await buildSender({
        ...env,
        MAIL_FROM: 'no-reply@interviewiq.dev',
      }).sendOtp('a@x.com', OTP);

      expect(sentRequest().body.sender).toEqual({
        email: 'no-reply@interviewiq.dev',
      });
    });

    it.each([400, 401, 429, 500])(
      'returns a safe error and logs only the status when Brevo answers %i',
      async (status) => {
        fetchMock.mockResolvedValue(
          new Response('{"message":"internal provider detail"}', { status }),
        );

        const result = await buildSender().sendOtp('a@x.com', OTP);

        if (result.isOk()) throw new Error('Expected an error result');
        expect(result.error.message).toBe('Failed to send email.');
        const logged = JSON.stringify(loggerError.mock.calls);
        expect(logged).toContain(String(status));
        expect(logged).not.toContain('internal provider detail');
        expect(logged).not.toContain(API_KEY);
        expect(logged).not.toContain(OTP);
      },
    );

    it('returns a safe error without leaking secrets when the request fails', async () => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));

      const result = await buildSender().sendOtp('a@x.com', OTP);

      if (result.isOk()) throw new Error('Expected an error result');
      expect(result.error.message).toBe('Failed to send email.');
      expect(loggerError).toHaveBeenCalled();
      const logged = JSON.stringify(loggerError.mock.calls);
      expect(logged).not.toContain(API_KEY);
      expect(logged).not.toContain(OTP);
    });
  });

  describe('sendPasswordResetOtp', () => {
    it('sends the reset subject with a warning for unrequested resets', async () => {
      fetchMock.mockResolvedValue(okResponse());

      const result = await buildSender().sendPasswordResetOtp('a@x.com', OTP);

      expect(result.isOk()).toBe(true);
      const { body } = sentRequest();
      expect(body.subject).toBe('Mã đặt lại mật khẩu');
      expect(body.textContent).toContain(OTP);
      expect(body.textContent).toContain(
        'Nếu bạn không yêu cầu đặt lại mật khẩu',
      );
    });

    it('returns a safe error without logging the otp when sending fails', async () => {
      fetchMock.mockResolvedValue(new Response('{}', { status: 500 }));

      const result = await buildSender().sendPasswordResetOtp('a@x.com', OTP);

      if (result.isOk()) throw new Error('Expected an error result');
      expect(result.error.message).toBe('Failed to send email.');
      expect(JSON.stringify(loggerError.mock.calls)).not.toContain(OTP);
    });
  });
});
