import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Result, ok, err } from 'neverthrow';
import { IEmailSender } from '../domain/repositories/email-sender.interface';
import { instruments, startTimer } from '../../../shared/telemetry/metrics';
import { withSpan } from '../../../shared/telemetry/telemetry';
import {
  PASSWORD_RESET_OTP_MAIL,
  REGISTRATION_OTP_MAIL,
  renderOtpMail,
  type OtpMailContent,
} from './otp-mail-content';

// Render free chặn cổng SMTP (25/465/587) nên production gửi mail qua HTTPS (443).
const BREVO_SEND_URL = 'https://api.brevo.com/v3/smtp/email';
const HTTP_TIMEOUT_MS = 10_000;

type MailSender = { name?: string; email: string };

/**
 * MAIL_FROM dạng `InterviewIQ <no-reply@x.com>` hoặc chỉ `no-reply@x.com`.
 * Brevo cần tách tên hiển thị và địa chỉ thành hai trường riêng.
 */
function parseMailFrom(from: string): MailSender {
  const match = /^\s*"?([^"<]*?)"?\s*<([^<>]+)>\s*$/.exec(from);
  const email = (match ? match[2] : from).trim();
  if (!email.includes('@')) {
    throw new Error('MAIL_FROM must contain a valid email address');
  }
  const name = match?.[1].trim();
  return name ? { name, email } : { email };
}

@Injectable()
export class HttpEmailSender implements IEmailSender {
  private readonly logger = new Logger(HttpEmailSender.name);
  private readonly apiKey: string;
  private readonly sender: MailSender;

  constructor(configService: ConfigService) {
    this.apiKey = configService.getOrThrow<string>('BREVO_API_KEY');
    this.sender = parseMailFrom(configService.getOrThrow<string>('MAIL_FROM'));
  }

  sendOtp(email: string, otp: string): Promise<Result<void, Error>> {
    return this.sendOtpMail(email, otp, REGISTRATION_OTP_MAIL);
  }

  sendPasswordResetOtp(
    email: string,
    otp: string,
  ): Promise<Result<void, Error>> {
    return this.sendOtpMail(email, otp, PASSWORD_RESET_OTP_MAIL);
  }

  private async sendOtpMail(
    email: string,
    otp: string,
    content: OtpMailContent,
  ): Promise<Result<void, Error>> {
    const elapsedSeconds = startTimer();
    try {
      const mail = renderOtpMail(content, otp);
      await withSpan(
        'email.send',
        { 'peer.service': 'brevo', 'email.template': content.subject },
        async () => {
          const response = await fetch(BREVO_SEND_URL, {
            method: 'POST',
            headers: {
              'api-key': this.apiKey,
              'content-type': 'application/json',
              accept: 'application/json',
            },
            body: JSON.stringify({
              sender: this.sender,
              to: [{ email }],
              subject: mail.subject,
              textContent: mail.text,
              htmlContent: mail.html,
            }),
            signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
          });
          // Không đọc body phản hồi (có thể chứa chi tiết nội bộ); chỉ giải phóng kết nối.
          await response.body?.cancel();
          // fetch không throw khi gặp 4xx/5xx, phải tự kiểm tra.
          if (!response.ok) {
            throw new Error(
              `Email provider responded with HTTP ${response.status}`,
            );
          }
        },
      );
      return ok(undefined);
    } catch (error) {
      instruments().emailSendFailures.add(1);
      // Message chỉ chứa status hoặc lỗi mạng/timeout, không có API key hay OTP.
      this.logger.error(error instanceof Error ? error.message : String(error));
      return err(new Error('Failed to send email.'));
    } finally {
      instruments().emailSendDuration.record(elapsedSeconds());
    }
  }
}
