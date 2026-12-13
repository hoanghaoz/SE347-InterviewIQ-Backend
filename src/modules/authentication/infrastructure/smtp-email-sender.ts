import { Injectable, Logger } from '@nestjs/common';
import { Result, ok, err } from 'neverthrow';
import { IEmailSender } from '../domain/repositories/email-sender.interface';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import { instruments, startTimer } from '../../../shared/telemetry/metrics';
import { withSpan } from '../../../shared/telemetry/telemetry';
import {
  PASSWORD_RESET_OTP_MAIL,
  REGISTRATION_OTP_MAIL,
  renderOtpMail,
  type OtpMailContent,
} from './otp-mail-content';

const SMTP_TIMEOUT_MS = 10_000;

@Injectable()
export class SmtpEmailSender implements IEmailSender {
  private readonly logger = new Logger(SmtpEmailSender.name);
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(configService: ConfigService) {
    this.from = configService.getOrThrow<string>('MAIL_FROM');
    const host = configService.getOrThrow<string>('MAIL_HOST');

    const port = Number(configService.getOrThrow<string>('MAIL_PORT'));
    if (!Number.isInteger(port) || port <= 0) {
      throw new Error('MAIL_PORT must be a positive integer');
    }

    const secure = configService.get<string>('MAIL_SECURE') === 'true';

    const user = configService.get<string>('MAIL_USER');
    const pass = configService.get<string>('MAIL_PASSWORD');

    this.transporter = createTransport({
      host,
      port,
      secure,
      auth: user ? { user, pass } : undefined,
      connectionTimeout: SMTP_TIMEOUT_MS,
      greetingTimeout: SMTP_TIMEOUT_MS,
      socketTimeout: SMTP_TIMEOUT_MS,
    });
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
      await withSpan(
        'email.send',
        { 'peer.service': 'smtp', 'email.template': content.subject },
        () =>
          this.transporter.sendMail({
            from: this.from,
            to: email,
            ...renderOtpMail(content, otp),
          }),
      );
      return ok(undefined);
    } catch (error) {
      instruments().emailSendFailures.add(1);
      this.logger.error(error instanceof Error ? error.message : String(error));
      return err(new Error('Failed to send email.'));
    } finally {
      instruments().emailSendDuration.record(elapsedSeconds());
    }
  }
}
