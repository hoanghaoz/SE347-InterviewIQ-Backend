import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
  ValidateBy,
} from 'class-validator';

export const PASSWORD_MIN_LENGTH = 8;
// bcrypt chỉ đọc 72 byte đầu
export const PASSWORD_MAX_LENGTH = 72;

// \p{Lu} để chữ hoa tiếng Việt (Đ, Ă, Ơ...) cũng được tính là chữ in hoa
const UPPERCASE = /\p{Lu}/u;
const DIGIT = /[0-9]/;
// Ký tự đặc biệt = không phải chữ, không phải số, không phải khoảng trắng
const SPECIAL_CHARACTER = /[^\p{L}\p{N}\s]/u;

// Không dùng 3 lần @Matches: class-validator gom lỗi theo tên validator nên các
// lỗi cùng tên "matches" đè nhau, client chỉ thấy 1 luật bị thiếu.
const MustContain = (name: string, pattern: RegExp, message: string) =>
  ValidateBy(
    {
      name,
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && pattern.test(value),
      },
    },
    { message },
  );

/**
 * Luật cho mật khẩu MỚI (đăng ký, đặt lại, đổi mật khẩu).
 * Không dùng cho mật khẩu đang có (login, currentPassword): tài khoản tạo trước
 * khi có luật này vẫn phải đăng nhập được.
 */
export function IsPasswordPolicy(label = 'Password'): PropertyDecorator {
  return applyDecorators(
    ApiProperty({
      description: `At least ${PASSWORD_MIN_LENGTH} characters, with at least one uppercase letter, one number and one special character`,
      minLength: PASSWORD_MIN_LENGTH,
      maxLength: PASSWORD_MAX_LENGTH,
      format: 'password',
      example: 'Str0ngPass!',
    }),
    IsString({ message: `${label} must be a string` }),
    IsNotEmpty({ message: `${label} is required` }),
    MinLength(PASSWORD_MIN_LENGTH, {
      message: `${label} must be at least ${PASSWORD_MIN_LENGTH} characters`,
    }),
    MaxLength(PASSWORD_MAX_LENGTH, {
      message: `${label} must not exceed ${PASSWORD_MAX_LENGTH} characters`,
    }),
    MustContain(
      'passwordHasUppercase',
      UPPERCASE,
      `${label} must contain at least one uppercase letter`,
    ),
    MustContain(
      'passwordHasNumber',
      DIGIT,
      `${label} must contain at least one number`,
    ),
    MustContain(
      'passwordHasSpecialCharacter',
      SPECIAL_CHARACTER,
      `${label} must contain at least one special character`,
    ),
  );
}
