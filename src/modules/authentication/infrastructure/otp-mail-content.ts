// Nội dung mail OTP dùng chung cho mọi IEmailSender (SMTP, HTTP API), để đổi
// cách gửi không làm người dùng nhận mail có chữ khác nhau.

export type OtpMailContent = {
  subject: string;
  intro: string;
  warning: string;
};

export type RenderedOtpMail = {
  subject: string;
  text: string;
  html: string;
};

const OTP_WARNING =
  'Mã chỉ có hiệu lực trong thời gian ngắn, không chia sẻ cho bất kỳ ai.';

export const REGISTRATION_OTP_MAIL: OtpMailContent = {
  subject: 'Mã xác thực đăng ký',
  intro: 'Mã OTP của bạn là',
  warning: OTP_WARNING,
};

export const PASSWORD_RESET_OTP_MAIL: OtpMailContent = {
  subject: 'Mã đặt lại mật khẩu',
  intro: 'Mã OTP đặt lại mật khẩu của bạn là',
  // Người nhận không tự yêu cầu thì có thể ai đó đang thử chiếm tài khoản
  warning: `${OTP_WARNING} Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.`,
};

export function renderOtpMail(
  content: OtpMailContent,
  otp: string,
): RenderedOtpMail {
  return {
    subject: content.subject,
    text: `${content.intro} ${otp}. ${content.warning}`,
    html: `
          <p>${content.intro}:</p>
          <h2 style="letter-spacing:4px">${otp}</h2>
          <p>${content.warning}</p>
        `,
  };
}
