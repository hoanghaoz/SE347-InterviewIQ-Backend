import { HttpException, HttpStatus } from '@nestjs/common';
import {
  GUARDS_METADATA,
  HTTP_CODE_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { randomUUID } from 'crypto';
import { err, ok } from 'neverthrow';
import { CommonUserRole } from '../../../shared/common/commonEnum';
import { AppError, ErrorCode } from '../../../shared/common/errorCode';
import { JwtAuthGuard } from '../../../shared/common/jwt.guard';
import type { JwtPayload } from '../../../shared/common/jwt.payload.interface';
import { Roles } from '../../../shared/decorators/roles.decorator';
import { RolesGuard } from '../../../shared/decorators/roles.guard';
import {
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResendRegistrationOtpDto,
  ResetPasswordDto,
  VerifyPasswordResetOtpDto,
  VerifyRegistrationDto,
} from '../application/dtos/auth.request.dto';
import { IAuthService } from '../application/interfaces/auth.service.interface';
import { AuthController } from './auth.controller';

describe('AuthController', () => {
  const registerAsync = jest.fn<
    ReturnType<IAuthService['registerAsync']>,
    Parameters<IAuthService['registerAsync']>
  >();
  const resendRegistrationOtpAsync = jest.fn<
    ReturnType<IAuthService['resendRegistrationOtpAsync']>,
    Parameters<IAuthService['resendRegistrationOtpAsync']>
  >();
  const verifyRegistrationAsync = jest.fn<
    ReturnType<IAuthService['verifyRegistrationAsync']>,
    Parameters<IAuthService['verifyRegistrationAsync']>
  >();
  const loginAsync = jest.fn<
    ReturnType<IAuthService['loginAsync']>,
    Parameters<IAuthService['loginAsync']>
  >();
  const refreshAsync = jest.fn<
    ReturnType<IAuthService['refreshAsync']>,
    Parameters<IAuthService['refreshAsync']>
  >();
  const logoutAsync = jest.fn<
    ReturnType<IAuthService['logoutAsync']>,
    Parameters<IAuthService['logoutAsync']>
  >();
  const requestPasswordResetAsync = jest.fn<
    ReturnType<IAuthService['requestPasswordResetAsync']>,
    Parameters<IAuthService['requestPasswordResetAsync']>
  >();
  const verifyPasswordResetOtpAsync = jest.fn<
    ReturnType<IAuthService['verifyPasswordResetOtpAsync']>,
    Parameters<IAuthService['verifyPasswordResetOtpAsync']>
  >();
  const resetPasswordAsync = jest.fn<
    ReturnType<IAuthService['resetPasswordAsync']>,
    Parameters<IAuthService['resetPasswordAsync']>
  >();
  const changePasswordAsync = jest.fn<
    ReturnType<IAuthService['changePasswordAsync']>,
    Parameters<IAuthService['changePasswordAsync']>
  >();

  const authService: IAuthService = {
    registerAsync,
    resendRegistrationOtpAsync,
    verifyRegistrationAsync,
    loginAsync,
    refreshAsync,
    logoutAsync,
    requestPasswordResetAsync,
    verifyPasswordResetOtpAsync,
    resetPasswordAsync,
    changePasswordAsync,
  };

  let controller: AuthController;

  const email = 'user@mockmate.dev';
  const mockTokens = {
    accessToken: 'access.jwt.token',
    refreshToken: 'refresh.raw.token',
  };
  const mockUser: JwtPayload = {
    sub: randomUUID(),
    email,
    role: CommonUserRole.USER,
  };

  beforeEach(() => {
    jest.resetAllMocks();
    controller = new AuthController(authService);
  });

  describe('route metadata and guards', () => {
    const reflector = new Reflector();
    const prototype = AuthController.prototype as unknown as Record<
      string,
      (...args: never[]) => unknown
    >;
    const routeNames = Object.getOwnPropertyNames(prototype).filter(
      (name) =>
        name !== 'constructor' &&
        typeof prototype[name] === 'function' &&
        Reflect.hasMetadata(METHOD_METADATA, prototype[name]),
    );

    const publicRoutes = [
      'loginAsync',
      'logoutAsync',
      'refreshAsync',
      'registerAsync',
      'requestPasswordResetAsync',
      'resendRegistrationOtpAsync',
      'resetPasswordAsync',
      'verifyPasswordResetOtpAsync',
      'verifyRegistrationAsync',
    ];

    it('exposes all 10 authentication routes', () => {
      expect(routeNames.sort()).toEqual([
        'changePasswordAsync',
        'loginAsync',
        'logoutAsync',
        'refreshAsync',
        'registerAsync',
        'requestPasswordResetAsync',
        'resendRegistrationOtpAsync',
        'resetPasswordAsync',
        'verifyPasswordResetOtpAsync',
        'verifyRegistrationAsync',
      ]);
    });

    it('attaches @Roles([ADMIN, USER]) and JwtAuthGuard/RolesGuard on changePasswordAsync method only', () => {
      const handler = prototype.changePasswordAsync;

      expect(reflector.get(Roles, AuthController)).toBeUndefined();
      expect(reflector.get(Roles, handler)).toEqual([
        CommonUserRole.ADMIN,
        CommonUserRole.USER,
      ]);
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
        JwtAuthGuard,
        RolesGuard,
      ]);
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
        'password/change',
      );
    });

    it.each(publicRoutes)(
      '%s has no @Roles or @UseGuards metadata',
      (routeName) => {
        const handler = prototype[routeName];

        expect(reflector.get(Roles, handler)).toBeUndefined();
        expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
        expect(Reflect.hasMetadata(PATH_METADATA, handler)).toBe(true);
      },
    );

    it('uses HTTP 201 Created for verifyRegistrationAsync and HTTP 200 OK for all other routes', () => {
      expect(
        Reflect.getMetadata(
          HTTP_CODE_METADATA,
          prototype.verifyRegistrationAsync,
        ),
      ).toBe(HttpStatus.CREATED);

      for (const routeName of routeNames) {
        if (routeName === 'verifyRegistrationAsync') continue;
        expect(
          Reflect.getMetadata(HTTP_CODE_METADATA, prototype[routeName]),
        ).toBe(HttpStatus.OK);
      }
    });
  });

  describe('happy paths', () => {
    it('registerAsync returns 200 OK with the registered email', async () => {
      const request = {
        email,
        password: 'Str0ngPass!',
        fullName: 'Nguyen Van A',
      };
      registerAsync.mockResolvedValue(ok(undefined));

      const response = await controller.registerAsync(request);

      expect(registerAsync).toHaveBeenCalledWith(request);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toEqual({ email });
      expect(response.message).toBe('OTP has been sent to your email');
    });

    it('resendRegistrationOtpAsync returns 200 OK with the email', async () => {
      const request = { email };
      resendRegistrationOtpAsync.mockResolvedValue(ok(undefined));

      const response = await controller.resendRegistrationOtpAsync(request);

      expect(resendRegistrationOtpAsync).toHaveBeenCalledWith(request);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toEqual({ email });
      expect(response.message).toBe('OTP has been sent to your email');
    });

    it('verifyRegistrationAsync returns 201 Created with tokens', async () => {
      const request = { email, otp: '123456' };
      verifyRegistrationAsync.mockResolvedValue(ok(mockTokens));

      const response = await controller.verifyRegistrationAsync(request);

      expect(verifyRegistrationAsync).toHaveBeenCalledWith(request);
      expect(response.statusCode).toBe(HttpStatus.CREATED);
      expect(response.success).toBe(true);
      expect(response.data).toEqual(mockTokens);
      expect(response.message).toBe('Account created successfully');
    });

    it('loginAsync returns 200 OK with tokens', async () => {
      const request = { email, password: 'Str0ngPass!' };
      loginAsync.mockResolvedValue(ok(mockTokens));

      const response = await controller.loginAsync(request);

      expect(loginAsync).toHaveBeenCalledWith(request);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toEqual(mockTokens);
      expect(response.message).toBe('Login successful');
    });

    it('refreshAsync returns 200 OK with rotated tokens', async () => {
      const request = { refreshToken: 'old-refresh-token' };
      refreshAsync.mockResolvedValue(ok(mockTokens));

      const response = await controller.refreshAsync(request);

      expect(refreshAsync).toHaveBeenCalledWith(request);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toEqual(mockTokens);
      expect(response.message).toBe('Token refreshed successfully');
    });

    it('logoutAsync returns 200 OK with null data', async () => {
      const request = { refreshToken: 'current-refresh-token' };
      logoutAsync.mockResolvedValue(ok(undefined));

      const response = await controller.logoutAsync(request);

      expect(logoutAsync).toHaveBeenCalledWith(request);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toBeNull();
      expect(response.message).toBe('Logout successful');
    });

    it('requestPasswordResetAsync returns 200 OK with anti-enumeration message', async () => {
      const request = { email };
      requestPasswordResetAsync.mockResolvedValue(ok(undefined));

      const response = await controller.requestPasswordResetAsync(request);

      expect(requestPasswordResetAsync).toHaveBeenCalledWith(request);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toBeNull();
      expect(response.message).toBe(
        'If the email is registered, an OTP has been sent',
      );
    });

    it('verifyPasswordResetOtpAsync returns 200 OK with reset token', async () => {
      const request = { email, otp: '654321' };
      verifyPasswordResetOtpAsync.mockResolvedValue(
        ok({ resetToken: 'one-time-reset-token' }),
      );

      const response = await controller.verifyPasswordResetOtpAsync(request);

      expect(verifyPasswordResetOtpAsync).toHaveBeenCalledWith(request);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toEqual({ resetToken: 'one-time-reset-token' });
      expect(response.message).toBe('OTP verified successfully');
    });

    it('resetPasswordAsync returns 200 OK with null data', async () => {
      const request = {
        email,
        resetToken: 'one-time-reset-token',
        newPassword: 'N3wStr0ngPass!',
      };
      resetPasswordAsync.mockResolvedValue(ok(undefined));

      const response = await controller.resetPasswordAsync(request);

      expect(resetPasswordAsync).toHaveBeenCalledWith(request);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toBeNull();
      expect(response.message).toBe('Password reset successfully');
    });

    it('changePasswordAsync passes user.sub (UUID) and returns 200 OK', async () => {
      const request = {
        currentPassword: 'Str0ngPass!',
        newPassword: 'N3wStr0ngPass!',
      };
      changePasswordAsync.mockResolvedValue(ok(undefined));

      const response = await controller.changePasswordAsync(mockUser, request);

      expect(changePasswordAsync).toHaveBeenCalledWith(mockUser.sub, request);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toBeNull();
      expect(response.message).toBe(
        'Password changed successfully, please log in again',
      );
    });
  });

  describe('error mapping via toHttpException', () => {
    it.each([
      {
        name: 'registerAsync',
        appError: new AppError(ErrorCode.Conflict, 'Email already registered'),
        expectedStatus: HttpStatus.CONFLICT,
        invoke: () => {
          registerAsync.mockResolvedValue(
            err(new AppError(ErrorCode.Conflict, 'Email already registered')),
          );
          return controller.registerAsync({
            email,
            password: 'Str0ngPass!',
            fullName: 'Nguyen Van A',
          });
        },
      },
      {
        name: 'resendRegistrationOtpAsync',
        appError: new AppError(
          ErrorCode.TooManyRequests,
          'Please wait before requesting a new OTP',
        ),
        expectedStatus: HttpStatus.TOO_MANY_REQUESTS,
        invoke: () => {
          resendRegistrationOtpAsync.mockResolvedValue(
            err(
              new AppError(
                ErrorCode.TooManyRequests,
                'Please wait before requesting a new OTP',
              ),
            ),
          );
          return controller.resendRegistrationOtpAsync({ email });
        },
      },
      {
        name: 'verifyRegistrationAsync',
        appError: new AppError(ErrorCode.BadRequest, 'Invalid or expired OTP'),
        expectedStatus: HttpStatus.BAD_REQUEST,
        invoke: () => {
          verifyRegistrationAsync.mockResolvedValue(
            err(new AppError(ErrorCode.BadRequest, 'Invalid or expired OTP')),
          );
          return controller.verifyRegistrationAsync({ email, otp: '000000' });
        },
      },
      {
        name: 'loginAsync',
        appError: new AppError(
          ErrorCode.Unauthorized,
          'Invalid email or password',
        ),
        expectedStatus: HttpStatus.UNAUTHORIZED,
        invoke: () => {
          loginAsync.mockResolvedValue(
            err(
              new AppError(ErrorCode.Unauthorized, 'Invalid email or password'),
            ),
          );
          return controller.loginAsync({ email, password: 'wrong' });
        },
      },
      {
        name: 'refreshAsync',
        appError: new AppError(
          ErrorCode.Unauthorized,
          'Invalid or expired refresh token',
        ),
        expectedStatus: HttpStatus.UNAUTHORIZED,
        invoke: () => {
          refreshAsync.mockResolvedValue(
            err(
              new AppError(
                ErrorCode.Unauthorized,
                'Invalid or expired refresh token',
              ),
            ),
          );
          return controller.refreshAsync({ refreshToken: 'expired-token' });
        },
      },
      {
        name: 'logoutAsync',
        appError: new AppError(
          ErrorCode.InternalServerError,
          'Failed to log out',
        ),
        expectedStatus: HttpStatus.INTERNAL_SERVER_ERROR,
        invoke: () => {
          logoutAsync.mockResolvedValue(
            err(
              new AppError(ErrorCode.InternalServerError, 'Failed to log out'),
            ),
          );
          return controller.logoutAsync({ refreshToken: 'token' });
        },
      },
      {
        name: 'requestPasswordResetAsync',
        appError: new AppError(
          ErrorCode.InternalServerError,
          'Failed to send OTP email',
        ),
        expectedStatus: HttpStatus.INTERNAL_SERVER_ERROR,
        invoke: () => {
          requestPasswordResetAsync.mockResolvedValue(
            err(
              new AppError(
                ErrorCode.InternalServerError,
                'Failed to send OTP email',
              ),
            ),
          );
          return controller.requestPasswordResetAsync({ email });
        },
      },
      {
        name: 'verifyPasswordResetOtpAsync',
        appError: new AppError(
          ErrorCode.TooManyRequests,
          'Too many attempts, please request a new OTP',
        ),
        expectedStatus: HttpStatus.TOO_MANY_REQUESTS,
        invoke: () => {
          verifyPasswordResetOtpAsync.mockResolvedValue(
            err(
              new AppError(
                ErrorCode.TooManyRequests,
                'Too many attempts, please request a new OTP',
              ),
            ),
          );
          return controller.verifyPasswordResetOtpAsync({
            email,
            otp: '000000',
          });
        },
      },
      {
        name: 'resetPasswordAsync',
        appError: new AppError(
          ErrorCode.BadRequest,
          'Invalid or expired reset token, please request a new OTP',
        ),
        expectedStatus: HttpStatus.BAD_REQUEST,
        invoke: () => {
          resetPasswordAsync.mockResolvedValue(
            err(
              new AppError(
                ErrorCode.BadRequest,
                'Invalid or expired reset token, please request a new OTP',
              ),
            ),
          );
          return controller.resetPasswordAsync({
            email,
            resetToken: 'bad-token',
            newPassword: 'N3wStr0ngPass!',
          });
        },
      },
      {
        name: 'changePasswordAsync',
        appError: new AppError(
          ErrorCode.Unauthorized,
          'Current password is incorrect',
        ),
        expectedStatus: HttpStatus.UNAUTHORIZED,
        invoke: () => {
          changePasswordAsync.mockResolvedValue(
            err(
              new AppError(
                ErrorCode.Unauthorized,
                'Current password is incorrect',
              ),
            ),
          );
          return controller.changePasswordAsync(mockUser, {
            currentPassword: 'wrong',
            newPassword: 'N3wStr0ngPass!',
          });
        },
      },
    ])(
      '$name throws HttpException with status $expectedStatus and AppError payload',
      async ({ appError, expectedStatus, invoke }) => {
        try {
          await invoke();
          throw new Error('Expected HttpException to be thrown');
        } catch (error) {
          expect(error).toBeInstanceOf(HttpException);
          const httpError = error as HttpException;
          expect(httpError.getStatus()).toBe(expectedStatus);
          expect(httpError.getResponse()).toEqual({
            code: appError.code,
            message: appError.message,
          });
        }
      },
    );
  });

  describe('request DTO transforms', () => {
    it('trims and lowercases string inputs while preserving non-string inputs for validation', () => {
      const registerOk = plainToInstance(RegisterDto, {
        email: '  Alice@Example.COM  ',
        password: 'Str0ngPass!',
        fullName: '  Nguyen Van A  ',
      });
      expect(registerOk.email).toBe('alice@example.com');
      expect(registerOk.fullName).toBe('Nguyen Van A');

      const registerRaw = plainToInstance(RegisterDto, {
        email: 123,
        fullName: null,
      });
      expect(registerRaw.email).toBe(123);
      expect(registerRaw.fullName).toBeNull();

      const verifyReg = plainToInstance(VerifyRegistrationDto, {
        email: '  Bob@Example.COM ',
        otp: ' 012345 ',
      });
      expect(verifyReg.email).toBe('bob@example.com');
      expect(verifyReg.otp).toBe('012345');
      const verifyRegRaw = plainToInstance(VerifyRegistrationDto, {
        email: 99,
        otp: 123456,
      });
      expect(verifyRegRaw.email).toBe(99);
      expect(verifyRegRaw.otp).toBe(123456);

      expect(
        plainToInstance(ResendRegistrationOtpDto, { email: '  C@D.COM ' })
          .email,
      ).toBe('c@d.com');
      expect(
        plainToInstance(ResendRegistrationOtpDto, { email: 42 }).email,
      ).toBe(42);

      expect(plainToInstance(LoginDto, { email: '  U@V.COM ' }).email).toBe(
        'u@v.com',
      );
      expect(plainToInstance(LoginDto, { email: false }).email).toBe(false);

      expect(
        plainToInstance(ForgotPasswordDto, { email: '  F@G.COM ' }).email,
      ).toBe('f@g.com');
      expect(plainToInstance(ForgotPasswordDto, { email: 0 }).email).toBe(0);

      const verifyReset = plainToInstance(VerifyPasswordResetOtpDto, {
        email: '  R@S.COM ',
        otp: ' 654321 ',
      });
      expect(verifyReset.email).toBe('r@s.com');
      expect(verifyReset.otp).toBe('654321');
      const verifyResetRaw = plainToInstance(VerifyPasswordResetOtpDto, {
        email: null,
        otp: 654321,
      });
      expect(verifyResetRaw.email).toBeNull();
      expect(verifyResetRaw.otp).toBe(654321);

      expect(
        plainToInstance(ResetPasswordDto, { email: '  X@Y.COM ' }).email,
      ).toBe('x@y.com');
      expect(plainToInstance(ResetPasswordDto, { email: 1 }).email).toBe(1);
    });
  });
});
