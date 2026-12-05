import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate } from 'class-validator';
import {
  ChangePasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
} from './auth.request.dto';

const resetToken = 'a'.repeat(64);

const messagesFor = async <T extends object>(
  dto: ClassConstructor<T>,
  payload: object,
  field: string,
): Promise<string[]> => {
  const errors = await validate(plainToInstance(dto, payload));
  return Object.values(
    errors.find((error) => error.property === field)?.constraints ?? {},
  );
};

const registerPasswordErrors = (password: unknown) =>
  messagesFor(
    RegisterDto,
    { email: 'user@example.com', fullName: 'Nguyen Van A', password },
    'password',
  );

describe('IsPasswordPolicy', () => {
  it.each([
    ['letters, number and symbol', 'Str0ngPass!'],
    ['a Vietnamese uppercase letter as the only uppercase', 'đăngký1@Đ'],
    ['any non-alphanumeric symbol', 'Abcdefg1~'],
    ['exactly the minimum length', 'Abcde1!x'],
    ['exactly the maximum length', `A1!${'x'.repeat(69)}`],
  ])('accepts a password with %s', async (_, password) => {
    await expect(registerPasswordErrors(password)).resolves.toEqual([]);
  });

  it.each([
    [
      'no uppercase letter',
      'str0ngpass!',
      'Password must contain at least one uppercase letter',
    ],
    ['no number', 'StrongPass!', 'Password must contain at least one number'],
    [
      'no special character',
      'Str0ngPass',
      'Password must contain at least one special character',
    ],
    [
      'only whitespace as the "special" character',
      'Str0ng Pass',
      'Password must contain at least one special character',
    ],
    [
      'fewer than 8 characters',
      'Ab1!',
      'Password must be at least 8 characters',
    ],
    [
      'more than 72 characters',
      `A1!${'x'.repeat(70)}`,
      'Password must not exceed 72 characters',
    ],
  ])('rejects a password with %s', async (_, password, message) => {
    await expect(registerPasswordErrors(password)).resolves.toContain(message);
  });

  it('lists every missing rule at once so the client can show them together', async () => {
    const messages = await registerPasswordErrors('password');

    expect(messages).toEqual(
      expect.arrayContaining([
        'Password must contain at least one uppercase letter',
        'Password must contain at least one number',
        'Password must contain at least one special character',
      ]),
    );
  });

  it('rejects a missing password', async () => {
    await expect(registerPasswordErrors(undefined)).resolves.toContain(
      'Password is required',
    );
  });

  it('applies to the new password when resetting', async () => {
    const messages = await messagesFor(
      ResetPasswordDto,
      { email: 'user@example.com', resetToken, newPassword: 'weakpass1' },
      'newPassword',
    );

    expect(messages).toEqual(
      expect.arrayContaining([
        'New password must contain at least one uppercase letter',
        'New password must contain at least one special character',
      ]),
    );
  });

  it('applies to the new password but not the current one when changing', async () => {
    const payload = {
      currentPassword: 'oldweakpass',
      newPassword: 'weakpass1',
    };

    await expect(
      messagesFor(ChangePasswordDto, payload, 'currentPassword'),
    ).resolves.toEqual([]);
    await expect(
      messagesFor(ChangePasswordDto, payload, 'newPassword'),
    ).resolves.toContain(
      'New password must contain at least one uppercase letter',
    );
  });

  it('does not apply to login so accounts created before the rule can still sign in', async () => {
    await expect(
      messagesFor(
        LoginDto,
        { email: 'user@example.com', password: 'oldweakpass' },
        'password',
      ),
    ).resolves.toEqual([]);
  });
});
