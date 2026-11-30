import { HttpException, HttpStatus } from '@nestjs/common';
import {
  GUARDS_METADATA,
  HTTP_CODE_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { randomUUID } from 'crypto';
import { err, ok } from 'neverthrow';
import { CommonUserRole } from '../../../shared/common/commonEnum';
import { AppError, ErrorCode } from '../../../shared/common/errorCode';
import { JwtAuthGuard } from '../../../shared/common/jwt.guard';
import type { JwtPayload } from '../../../shared/common/jwt.payload.interface';
import { Roles } from '../../../shared/decorators/roles.decorator';
import { RolesGuard } from '../../../shared/decorators/roles.guard';
import { ICvService } from '../application/interfaces/cv.service.interface';
import { ParseFailureReason, ParseStatus } from '../domain/enums/cv.enum';
import { CvController } from './cv.controller';

describe('CvController', () => {
  const reflector = new Reflector();
  const prototype = CvController.prototype as unknown as Record<
    string,
    unknown
  >;
  const routeNames = Object.getOwnPropertyNames(prototype).filter(
    (name) =>
      name !== 'constructor' &&
      typeof prototype[name] === 'function' &&
      Reflect.hasMetadata(METHOD_METADATA, prototype[name] as object),
  );

  const createSignedParamsAsync = jest.fn<
    ReturnType<ICvService['createSignedParamsAsync']>,
    Parameters<ICvService['createSignedParamsAsync']>
  >();
  const createCvAsync = jest.fn<
    ReturnType<ICvService['createCvAsync']>,
    Parameters<ICvService['createCvAsync']>
  >();
  const getCvsAsync = jest.fn<
    ReturnType<ICvService['getCvsAsync']>,
    Parameters<ICvService['getCvsAsync']>
  >();
  const getCvAsync = jest.fn<
    ReturnType<ICvService['getCvAsync']>,
    Parameters<ICvService['getCvAsync']>
  >();
  const getCvFileUrlAsync = jest.fn<
    ReturnType<ICvService['getCvFileUrlAsync']>,
    Parameters<ICvService['getCvFileUrlAsync']>
  >();
  const parseCvAsync = jest.fn<
    ReturnType<ICvService['parseCvAsync']>,
    Parameters<ICvService['parseCvAsync']>
  >();
  const replaceCvFileAsync = jest.fn<
    ReturnType<ICvService['replaceCvFileAsync']>,
    Parameters<ICvService['replaceCvFileAsync']>
  >();
  const deleteCvAsync = jest.fn<
    ReturnType<ICvService['deleteCvAsync']>,
    Parameters<ICvService['deleteCvAsync']>
  >();
  const updateParsedDataAsync = jest.fn<
    ReturnType<ICvService['updateParsedDataAsync']>,
    Parameters<ICvService['updateParsedDataAsync']>
  >();

  const cvService: ICvService = {
    createSignedParamsAsync,
    createCvAsync,
    getCvsAsync,
    getCvAsync,
    getCvFileUrlAsync,
    parseCvAsync,
    replaceCvFileAsync,
    deleteCvAsync,
    updateParsedDataAsync,
  };

  let controller: CvController;

  const mockUser: JwtPayload = {
    sub: randomUUID(),
    email: 'candidate@mockmate.dev',
    role: CommonUserRole.USER,
  };
  const cvId = '22222222-2222-4222-8222-222222222222';
  const createReq = {
    fileName: 'resume.pdf',
    cloudinaryPublicId: `cvs/${mockUser.sub}/file-1`,
  };
  const mockSignedParams = {
    uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload',
    apiKey: 'api-key',
    timestamp: 1700000000,
    signature: 'sig',
    cloudinaryPublicId: createReq.cloudinaryPublicId,
    allowedFormats: 'pdf',
    assetFolder: 'cvs',
  };
  const mockParsedData = {
    summary: 'Backend developer.',
    skills: {
      languages: ['TypeScript'],
      frameworks: ['NestJS'],
      databases: ['PostgreSQL'],
      tools: ['Docker'],
    },
    experiences: [],
    education: [],
    projects: [],
  };
  const mockCvResponse = {
    publicId: cvId,
    fileName: 'resume.pdf',
    fileUrl: 'https://res.cloudinary.com/demo/image/upload/v1/cvs/file-1.pdf',
    fileSize: 1024,
    parseStatus: ParseStatus.COMPLETED,
    parsedData: mockParsedData,
    isActive: true,
    createdAt: '2026-09-28T10:00:00.000Z',
    updatedAt: '2026-09-28T10:05:00.000Z',
  };
  const mockCvSummary = {
    publicId: cvId,
    fileName: 'resume.pdf',
    fileSize: 1024,
    parseStatus: ParseStatus.COMPLETED,
    isActive: true,
    createdAt: '2026-09-28T10:00:00.000Z',
  };
  const mockFileUrlResponse = {
    url: 'https://api.cloudinary.com/v1_1/demo/image/download?expires_at=1700000300&signature=sig',
  };
  const updateReq = mockParsedData as Parameters<
    ICvService['updateParsedDataAsync']
  >[2];

  beforeEach(() => {
    jest.resetAllMocks();
    controller = new CvController(cvService);
  });

  describe('route metadata and guards', () => {
    it('finds the 9 CV routes', () => {
      expect(routeNames.sort()).toEqual([
        'createCvAsync',
        'createSignedParamsAsync',
        'deleteCvAsync',
        'getCvAsync',
        'getCvFileUrlAsync',
        'getCvsAsync',
        'parseCvAsync',
        'replaceCvFileAsync',
        'updateParsedDataAsync',
      ]);
    });

    it('does not attach @Roles at class level', () => {
      expect(reflector.get(Roles, CvController)).toBeUndefined();
    });

    // RolesGuard reads @Roles from the handler (method). A class-level @Auth puts the
    // metadata on the class instead, and every request then fails with 403.
    it.each([
      'createCvAsync',
      'createSignedParamsAsync',
      'deleteCvAsync',
      'getCvAsync',
      'getCvFileUrlAsync',
      'getCvsAsync',
      'parseCvAsync',
      'replaceCvFileAsync',
      'updateParsedDataAsync',
    ])('%s has @Roles and JwtAuthGuard/RolesGuard on the method', (name) => {
      const handler = prototype[name] as (...args: never[]) => unknown;

      expect(reflector.get(Roles, handler)).toEqual([
        CommonUserRole.ADMIN,
        CommonUserRole.USER,
      ]);
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
        JwtAuthGuard,
        RolesGuard,
      ]);
      expect(Reflect.hasMetadata(PATH_METADATA, handler)).toBe(true);
    });

    it('declares expected @HttpCode metadata across all routes', () => {
      expect(
        Reflect.getMetadata(
          HTTP_CODE_METADATA,
          prototype.createCvAsync as object,
        ),
      ).toBe(HttpStatus.CREATED);

      for (const name of [
        'createSignedParamsAsync',
        'parseCvAsync',
        'replaceCvFileAsync',
        'deleteCvAsync',
        'updateParsedDataAsync',
      ]) {
        expect(
          Reflect.getMetadata(HTTP_CODE_METADATA, prototype[name] as object),
        ).toBe(HttpStatus.OK);
      }

      for (const name of ['getCvsAsync', 'getCvAsync', 'getCvFileUrlAsync']) {
        expect(
          Reflect.getMetadata(HTTP_CODE_METADATA, prototype[name] as object),
        ).toBeUndefined();
      }
    });
  });

  describe('happy paths', () => {
    it('createSignedParamsAsync returns 200 OK with signed params', async () => {
      createSignedParamsAsync.mockResolvedValue(ok(mockSignedParams));

      const response = await controller.createSignedParamsAsync(mockUser);

      expect(createSignedParamsAsync).toHaveBeenCalledWith(mockUser.sub);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toEqual(mockSignedParams);
      expect(response.message).toBe('Upload params signed');
    });

    it('createCvAsync returns 201 Created with created CV', async () => {
      createCvAsync.mockResolvedValue(ok(mockCvResponse));

      const response = await controller.createCvAsync(mockUser, createReq);

      expect(createCvAsync).toHaveBeenCalledWith(mockUser.sub, createReq);
      expect(response.statusCode).toBe(HttpStatus.CREATED);
      expect(response.success).toBe(true);
      expect(response.data).toEqual(mockCvResponse);
      expect(response.message).toBe('CV created successfully');
    });

    it('getCvsAsync returns 200 OK with CV summaries', async () => {
      getCvsAsync.mockResolvedValue(ok([mockCvSummary]));

      const response = await controller.getCvsAsync(mockUser);

      expect(getCvsAsync).toHaveBeenCalledWith(mockUser.sub);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toEqual([mockCvSummary]);
      expect(response.message).toBe('CVs retrieved successfully');
    });

    it('getCvAsync returns 200 OK with CV details', async () => {
      getCvAsync.mockResolvedValue(ok(mockCvResponse));

      const response = await controller.getCvAsync(mockUser, cvId);

      expect(getCvAsync).toHaveBeenCalledWith(mockUser.sub, cvId);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toEqual(mockCvResponse);
      expect(response.message).toBe('CV retrieved successfully');
    });

    it('getCvFileUrlAsync returns 200 OK with signed view link', async () => {
      getCvFileUrlAsync.mockResolvedValue(ok(mockFileUrlResponse));

      const response = await controller.getCvFileUrlAsync(mockUser, cvId);

      expect(getCvFileUrlAsync).toHaveBeenCalledWith(mockUser.sub, cvId);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toEqual(mockFileUrlResponse);
      expect(response.message).toBe('File link created');
    });

    it('parseCvAsync returns 200 OK for COMPLETED and FAILED parse outcomes', async () => {
      const completedPayload = { ...mockCvResponse, failureReason: null };
      parseCvAsync.mockResolvedValueOnce(ok(completedPayload));

      const completedResponse = await controller.parseCvAsync(mockUser, cvId);

      expect(parseCvAsync).toHaveBeenCalledWith(mockUser.sub, cvId);
      expect(completedResponse.statusCode).toBe(HttpStatus.OK);
      expect(completedResponse.success).toBe(true);
      expect(completedResponse.data).toEqual(completedPayload);
      expect(completedResponse.message).toBe('CV parsed successfully');

      const failedPayload = {
        ...mockCvResponse,
        parseStatus: ParseStatus.FAILED,
        parsedData: null,
        failureReason: ParseFailureReason.NO_TEXT,
      };
      parseCvAsync.mockResolvedValueOnce(ok(failedPayload));

      const failedResponse = await controller.parseCvAsync(mockUser, cvId);

      expect(failedResponse.statusCode).toBe(HttpStatus.OK);
      expect(failedResponse.data).toEqual(failedPayload);
    });

    it('replaceCvFileAsync returns 200 OK with updated CV', async () => {
      replaceCvFileAsync.mockResolvedValue(ok(mockCvResponse));

      const response = await controller.replaceCvFileAsync(
        mockUser,
        cvId,
        createReq,
      );

      expect(replaceCvFileAsync).toHaveBeenCalledWith(
        mockUser.sub,
        cvId,
        createReq,
      );
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toEqual(mockCvResponse);
      expect(response.message).toBe('CV file replaced');
    });

    it('deleteCvAsync returns 200 OK with null data', async () => {
      deleteCvAsync.mockResolvedValue(ok(undefined));

      const response = await controller.deleteCvAsync(mockUser, cvId);

      expect(deleteCvAsync).toHaveBeenCalledWith(mockUser.sub, cvId);
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toBeNull();
      expect(response.message).toBe('CV deleted');
    });

    it('updateParsedDataAsync returns 200 OK with updated CV', async () => {
      updateParsedDataAsync.mockResolvedValue(ok(mockCvResponse));

      const response = await controller.updateParsedDataAsync(
        mockUser,
        cvId,
        updateReq,
      );

      expect(updateParsedDataAsync).toHaveBeenCalledWith(
        mockUser.sub,
        cvId,
        updateReq,
      );
      expect(response.statusCode).toBe(HttpStatus.OK);
      expect(response.success).toBe(true);
      expect(response.data).toEqual(mockCvResponse);
      expect(response.message).toBe('Parsed data updated');
    });
  });

  describe('error mapping via toHttpException', () => {
    it.each([
      {
        name: 'createSignedParamsAsync',
        appError: new AppError(
          ErrorCode.InternalServerError,
          'Failed to prepare the upload',
        ),
        expectedStatus: HttpStatus.INTERNAL_SERVER_ERROR,
        invoke: () => {
          createSignedParamsAsync.mockResolvedValue(
            err(
              new AppError(
                ErrorCode.InternalServerError,
                'Failed to prepare the upload',
              ),
            ),
          );
          return controller.createSignedParamsAsync(mockUser);
        },
      },
      {
        name: 'createCvAsync',
        appError: new AppError(
          ErrorCode.TooManyRequests,
          'You can keep at most 10 CVs. Delete one before uploading another',
        ),
        expectedStatus: HttpStatus.TOO_MANY_REQUESTS,
        invoke: () => {
          createCvAsync.mockResolvedValue(
            err(
              new AppError(
                ErrorCode.TooManyRequests,
                'You can keep at most 10 CVs. Delete one before uploading another',
              ),
            ),
          );
          return controller.createCvAsync(mockUser, createReq);
        },
      },
      {
        name: 'getCvsAsync',
        appError: new AppError(
          ErrorCode.InternalServerError,
          'Failed to load CVs',
        ),
        expectedStatus: HttpStatus.INTERNAL_SERVER_ERROR,
        invoke: () => {
          getCvsAsync.mockResolvedValue(
            err(
              new AppError(ErrorCode.InternalServerError, 'Failed to load CVs'),
            ),
          );
          return controller.getCvsAsync(mockUser);
        },
      },
      {
        name: 'getCvAsync',
        appError: new AppError(ErrorCode.NotFound, 'CV not found'),
        expectedStatus: HttpStatus.NOT_FOUND,
        invoke: () => {
          getCvAsync.mockResolvedValue(
            err(new AppError(ErrorCode.NotFound, 'CV not found')),
          );
          return controller.getCvAsync(mockUser, cvId);
        },
      },
      {
        name: 'getCvFileUrlAsync',
        appError: new AppError(ErrorCode.NotFound, 'CV not found'),
        expectedStatus: HttpStatus.NOT_FOUND,
        invoke: () => {
          getCvFileUrlAsync.mockResolvedValue(
            err(new AppError(ErrorCode.NotFound, 'CV not found')),
          );
          return controller.getCvFileUrlAsync(mockUser, cvId);
        },
      },
      {
        name: 'parseCvAsync',
        appError: new AppError(
          ErrorCode.Conflict,
          'This CV is already parsed or is being parsed',
        ),
        expectedStatus: HttpStatus.CONFLICT,
        invoke: () => {
          parseCvAsync.mockResolvedValue(
            err(
              new AppError(
                ErrorCode.Conflict,
                'This CV is already parsed or is being parsed',
              ),
            ),
          );
          return controller.parseCvAsync(mockUser, cvId);
        },
      },
      {
        name: 'replaceCvFileAsync',
        appError: new AppError(ErrorCode.BadRequest, 'Invalid uploaded file'),
        expectedStatus: HttpStatus.BAD_REQUEST,
        invoke: () => {
          replaceCvFileAsync.mockResolvedValue(
            err(new AppError(ErrorCode.BadRequest, 'Invalid uploaded file')),
          );
          return controller.replaceCvFileAsync(mockUser, cvId, createReq);
        },
      },
      {
        name: 'deleteCvAsync',
        appError: new AppError(
          ErrorCode.Conflict,
          'This CV is being parsed, try again',
        ),
        expectedStatus: HttpStatus.CONFLICT,
        invoke: () => {
          deleteCvAsync.mockResolvedValue(
            err(
              new AppError(
                ErrorCode.Conflict,
                'This CV is being parsed, try again',
              ),
            ),
          );
          return controller.deleteCvAsync(mockUser, cvId);
        },
      },
      {
        name: 'updateParsedDataAsync',
        appError: new AppError(
          ErrorCode.Conflict,
          'Only a parsed CV can be edited',
        ),
        expectedStatus: HttpStatus.CONFLICT,
        invoke: () => {
          updateParsedDataAsync.mockResolvedValue(
            err(
              new AppError(
                ErrorCode.Conflict,
                'Only a parsed CV can be edited',
              ),
            ),
          );
          return controller.updateParsedDataAsync(mockUser, cvId, updateReq);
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
});
