import { err, ok } from 'neverthrow';
import { ErrorCode } from '../../../../shared/common/errorCode';
import { recordMetrics } from '../../../../shared/telemetry/metric-recorder.testing';
import {
  Cv,
  MAX_CVS_PER_USER,
  type CvGetParams,
} from '../../domain/entities/cv.entity';
import type { CvParsedData } from '../../domain/types/cv-parsed-data.type';
import { ParseFailureReason, ParseStatus } from '../../domain/enums/cv.enum';
import {
  CvFileAlreadySavedError,
  CvLimitReachedError,
  ICvManagementRepository,
} from '../../domain/repositories/cv-management.repo.interface';
import { ICvFileStorage } from '../interfaces/cv-file-storage.interface';
import { ICvParser } from '../interfaces/cv-parser.interface';
import { ICvTextExtractor } from '../interfaces/cv-text-extractor.interface';
import { CvService } from './cv.service';

describe('CvService', () => {
  const userPublicId = '11111111-1111-4111-8111-111111111111';
  const ownFileId = `cvs/${userPublicId}/file-1`;

  const repo = {
    getUserIdByPublicId: jest.fn<
      ReturnType<ICvManagementRepository['getUserIdByPublicId']>,
      Parameters<ICvManagementRepository['getUserIdByPublicId']>
    >(),
    createCv: jest.fn<
      ReturnType<ICvManagementRepository['createCv']>,
      Parameters<ICvManagementRepository['createCv']>
    >(),
    getCvsByUser: jest.fn<
      ReturnType<ICvManagementRepository['getCvsByUser']>,
      Parameters<ICvManagementRepository['getCvsByUser']>
    >(),
    getCvByPublicId: jest.fn<
      ReturnType<ICvManagementRepository['getCvByPublicId']>,
      Parameters<ICvManagementRepository['getCvByPublicId']>
    >(),
    tryStartParse: jest.fn<
      ReturnType<ICvManagementRepository['tryStartParse']>,
      Parameters<ICvManagementRepository['tryStartParse']>
    >(),
    saveParseResult: jest.fn<
      ReturnType<ICvManagementRepository['saveParseResult']>,
      Parameters<ICvManagementRepository['saveParseResult']>
    >(),
    saveParsedData: jest.fn<
      ReturnType<ICvManagementRepository['saveParsedData']>,
      Parameters<ICvManagementRepository['saveParsedData']>
    >(),
    replaceFile: jest.fn<
      ReturnType<ICvManagementRepository['replaceFile']>,
      Parameters<ICvManagementRepository['replaceFile']>
    >(),
    deleteCv: jest.fn<
      ReturnType<ICvManagementRepository['deleteCv']>,
      Parameters<ICvManagementRepository['deleteCv']>
    >(),
  };
  const storage = {
    createSignedUpload: jest.fn<
      ReturnType<ICvFileStorage['createSignedUpload']>,
      Parameters<ICvFileStorage['createSignedUpload']>
    >(),
    getFile: jest.fn<
      ReturnType<ICvFileStorage['getFile']>,
      Parameters<ICvFileStorage['getFile']>
    >(),
    createViewUrl: jest.fn<
      ReturnType<ICvFileStorage['createViewUrl']>,
      Parameters<ICvFileStorage['createViewUrl']>
    >(),
    downloadFile: jest.fn<
      ReturnType<ICvFileStorage['downloadFile']>,
      Parameters<ICvFileStorage['downloadFile']>
    >(),
    deleteFile: jest.fn<
      ReturnType<ICvFileStorage['deleteFile']>,
      Parameters<ICvFileStorage['deleteFile']>
    >(),
  };
  const extractor = {
    extractTextAsync: jest.fn<
      ReturnType<ICvTextExtractor['extractTextAsync']>,
      Parameters<ICvTextExtractor['extractTextAsync']>
    >(),
  };
  const parser = {
    parseAsync: jest.fn<
      ReturnType<ICvParser['parseAsync']>,
      Parameters<ICvParser['parseAsync']>
    >(),
  };
  const service = new CvService(repo, storage, extractor, parser);

  const cvText = 'Nguyen Van A. Backend developer. Skills: TypeScript, NestJS.';
  const parsedData: CvParsedData = {
    summary: 'Backend developer.',
    skills: {
      languages: ['TypeScript'],
      frameworks: ['NestJS'],
      databases: [],
      tools: [],
    },
    experiences: [],
    education: [],
    projects: [],
  };
  const editRequest = {
    ...parsedData,
    summary: 'Edited by the user.',
  } as Parameters<CvService['updateParsedDataAsync']>[2];

  // A CV as the repository returns it after saving (group A filled by the DB).
  const savedCv = (overrides: Partial<CvGetParams> = {}): Cv =>
    Cv.getCv({
      id: 7,
      publicId: '22222222-2222-4222-8222-222222222222',
      userId: 1,
      fileName: 'cv.pdf',
      fileUrl: 'https://res.cloudinary.com/demo/image/upload/v1/cvs/x.pdf',
      cloudinaryPublicId: ownFileId,
      fileSize: 1000,
      rawText: null,
      parsedData: null,
      parseStatus: ParseStatus.PENDING,
      parserVersion: null,
      isActive: true,
      createdAt: new Date('2026-09-28T10:00:00.000Z'),
      updatedAt: new Date('2026-09-28T10:00:00.000Z'),
      ...overrides,
    });

  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('createSignedParamsAsync', () => {
    it("signs a file id under the user's own prefix", async () => {
      storage.createSignedUpload.mockImplementation((id) =>
        ok({
          uploadUrl: 'u',
          apiKey: 'k',
          timestamp: 1,
          signature: 's',
          cloudinaryPublicId: id,
          allowedFormats: 'pdf',
          assetFolder: 'f',
        }),
      );

      const result = await service.createSignedParamsAsync(userPublicId);

      if (result.isErr()) throw result.error;
      expect(result.value.cloudinaryPublicId).toMatch(
        new RegExp(`^cvs/${userPublicId}/`),
      );
    });

    it('hides storage signing errors behind a generic 500', async () => {
      storage.createSignedUpload.mockReturnValue(
        err(new Error('cloudinary secret')),
      );

      const result = await service.createSignedParamsAsync(userPublicId);

      if (result.isOk()) throw new Error('expected an error');
      expect(result.error.code).toBe(ErrorCode.InternalServerError);
      expect(result.error.message).toBe('Failed to prepare the upload');
      expect(result.error.message).not.toContain('cloudinary secret');
    });
  });

  describe('createCvAsync', () => {
    it("rejects a file id outside the user's prefix without calling storage", async () => {
      const result = await service.createCvAsync(userPublicId, {
        fileName: 'cv.pdf',
        cloudinaryPublicId: 'cvs/someone-else/file-1',
      });

      expect(result.isErr() && result.error.code).toBe(ErrorCode.BadRequest);
      expect(storage.getFile).not.toHaveBeenCalled();
    });

    it('rejects a file that is not on the storage', async () => {
      storage.getFile.mockResolvedValue(ok(null));

      const result = await service.createCvAsync(userPublicId, {
        fileName: 'cv.pdf',
        cloudinaryPublicId: ownFileId,
      });

      expect(result.isErr() && result.error.code).toBe(ErrorCode.BadRequest);
    });

    it('rejects a non-PDF file and removes it from the storage', async () => {
      storage.getFile.mockResolvedValue(
        ok({ url: 'https://x', bytes: 1000, format: 'png' }),
      );
      storage.deleteFile.mockResolvedValue(ok(undefined));

      const result = await service.createCvAsync(userPublicId, {
        fileName: 'cv.pdf',
        cloudinaryPublicId: ownFileId,
      });

      expect(result.isErr() && result.error.code).toBe(ErrorCode.BadRequest);
      expect(storage.deleteFile).toHaveBeenCalledWith(ownFileId);
    });

    it('still answers 400 when removing the rejected file fails', async () => {
      storage.getFile.mockResolvedValue(
        ok({ url: 'https://x', bytes: 1000, format: 'png' }),
      );
      storage.deleteFile.mockResolvedValue(err(new Error('storage down')));

      const result = await service.createCvAsync(userPublicId, {
        fileName: 'cv.pdf',
        cloudinaryPublicId: ownFileId,
      });

      expect(result.isErr() && result.error.code).toBe(ErrorCode.BadRequest);
    });

    it('uses the real size from storage, so a file over 5 MB is rejected', async () => {
      storage.getFile.mockResolvedValue(
        ok({ url: 'https://x', bytes: 6 * 1024 * 1024, format: 'pdf' }),
      );
      repo.getUserIdByPublicId.mockResolvedValue(ok(1));
      storage.deleteFile.mockResolvedValue(ok(undefined));

      const result = await service.createCvAsync(userPublicId, {
        fileName: 'cv.pdf',
        cloudinaryPublicId: ownFileId,
      });

      expect(result.isErr() && result.error.code).toBe(ErrorCode.BadRequest);
      expect(repo.createCv).not.toHaveBeenCalled();
      expect(storage.deleteFile).toHaveBeenCalledWith(ownFileId);
    });

    it('saves with the per-user limit, and answers 429 and removes the file when it is reached', async () => {
      storage.getFile.mockResolvedValue(
        ok({ url: 'https://x', bytes: 1000, format: 'pdf' }),
      );
      repo.getUserIdByPublicId.mockResolvedValue(ok(1));
      repo.createCv.mockResolvedValue(err(new CvLimitReachedError()));
      storage.deleteFile.mockResolvedValue(ok(undefined));

      const result = await service.createCvAsync(userPublicId, {
        fileName: 'cv.pdf',
        cloudinaryPublicId: ownFileId,
      });

      expect(result.isErr() && result.error.code).toBe(
        ErrorCode.TooManyRequests,
      );
      expect(repo.createCv.mock.calls[0][1]).toBe(MAX_CVS_PER_USER);
      expect(storage.deleteFile).toHaveBeenCalledWith(ownFileId);
    });

    it('saves a PENDING CV with the storage URL and size', async () => {
      storage.getFile.mockResolvedValue(
        ok({ url: 'https://stored.pdf', bytes: 1000, format: 'pdf' }),
      );
      repo.getUserIdByPublicId.mockResolvedValue(ok(1));
      repo.createCv.mockResolvedValue(ok(savedCv()));

      const result = await service.createCvAsync(userPublicId, {
        fileName: 'cv.pdf',
        cloudinaryPublicId: ownFileId,
      });

      if (result.isErr()) throw result.error;
      const created = repo.createCv.mock.calls[0][0];
      expect(created.fileUrl).toBe('https://stored.pdf');
      expect(created.fileSize).toBe(1000);
      expect(created.cloudinaryPublicId).toBe(ownFileId);
      expect(created.parseStatus).toBe(ParseStatus.PENDING);
      expect(result.value.createdAt).toBe('2026-09-28T10:00:00.000Z');
      // The storage id stays internal: it is not part of the API response.
      expect(result.value).not.toHaveProperty('cloudinaryPublicId');
    });

    it('returns 409 when the same file is saved twice', async () => {
      storage.getFile.mockResolvedValue(
        ok({ url: 'https://stored.pdf', bytes: 1000, format: 'pdf' }),
      );
      repo.getUserIdByPublicId.mockResolvedValue(ok(1));
      repo.createCv.mockResolvedValue(err(new CvFileAlreadySavedError()));

      const result = await service.createCvAsync(userPublicId, {
        fileName: 'cv.pdf',
        cloudinaryPublicId: ownFileId,
      });

      expect(result.isErr() && result.error.code).toBe(ErrorCode.Conflict);
      // The file belongs to the CV saved by the first request: it must stay.
      expect(storage.deleteFile).not.toHaveBeenCalled();
    });

    it('hides database errors behind a generic 500', async () => {
      storage.getFile.mockResolvedValue(
        ok({ url: 'https://x', bytes: 1000, format: 'pdf' }),
      );
      repo.getUserIdByPublicId.mockResolvedValue(
        err(new Error('database secret')),
      );

      const result = await service.createCvAsync(userPublicId, {
        fileName: 'cv.pdf',
        cloudinaryPublicId: ownFileId,
      });

      if (result.isOk()) throw new Error('expected an error');
      expect(result.error.code).toBe(ErrorCode.InternalServerError);
      expect(result.error.message).not.toContain('database secret');
    });

    it('hides storage lookup errors behind a generic 500', async () => {
      storage.getFile.mockResolvedValue(err(new Error('cloudinary secret')));

      const result = await service.createCvAsync(userPublicId, {
        fileName: 'cv.pdf',
        cloudinaryPublicId: ownFileId,
      });

      if (result.isOk()) throw new Error('expected an error');
      expect(result.error.code).toBe(ErrorCode.InternalServerError);
      expect(result.error.message).toBe('Failed to read the uploaded file');
      expect(result.error.message).not.toContain('cloudinary secret');
      expect(repo.getUserIdByPublicId).not.toHaveBeenCalled();
    });

    it('returns 401 when the user no longer exists', async () => {
      storage.getFile.mockResolvedValue(
        ok({ url: 'https://x', bytes: 1000, format: 'pdf' }),
      );
      repo.getUserIdByPublicId.mockResolvedValue(ok(null));

      const result = await service.createCvAsync(userPublicId, {
        fileName: 'cv.pdf',
        cloudinaryPublicId: ownFileId,
      });

      if (result.isOk()) throw new Error('expected an error');
      expect(result.error.code).toBe(ErrorCode.Unauthorized);
      expect(result.error.message).toBe('User no longer exists');
      expect(repo.createCv).not.toHaveBeenCalled();
      expect(storage.deleteFile).not.toHaveBeenCalled();
    });

    it.each([
      ['a 0-byte PDF', { fileName: 'cv.pdf', bytes: 0 }],
      ['a blank file name', { fileName: '   ', bytes: 1000 }],
    ])(
      'rejects %s and discards the uploaded file',
      async (_label, { fileName, bytes }) => {
        storage.getFile.mockResolvedValue(
          ok({ url: 'https://x', bytes, format: 'pdf' }),
        );
        repo.getUserIdByPublicId.mockResolvedValue(ok(1));
        storage.deleteFile.mockResolvedValue(ok(undefined));

        const result = await service.createCvAsync(userPublicId, {
          fileName,
          cloudinaryPublicId: ownFileId,
        });

        expect(result.isErr() && result.error.code).toBe(ErrorCode.BadRequest);
        expect(repo.createCv).not.toHaveBeenCalled();
        expect(storage.deleteFile).toHaveBeenCalledWith(ownFileId);
      },
    );

    it('hides repository create errors behind a generic 500 without deleting the file', async () => {
      storage.getFile.mockResolvedValue(
        ok({ url: 'https://x', bytes: 1000, format: 'pdf' }),
      );
      repo.getUserIdByPublicId.mockResolvedValue(ok(1));
      repo.createCv.mockResolvedValue(err(new Error('database secret')));

      const result = await service.createCvAsync(userPublicId, {
        fileName: 'cv.pdf',
        cloudinaryPublicId: ownFileId,
      });

      if (result.isOk()) throw new Error('expected an error');
      expect(result.error.code).toBe(ErrorCode.InternalServerError);
      expect(result.error.message).toBe('Failed to create CV');
      expect(result.error.message).not.toContain('database secret');
      expect(storage.deleteFile).not.toHaveBeenCalled();
    });
  });

  describe('getCvsAsync', () => {
    it('returns CV summaries in order without exposing rawText or cloudinaryPublicId', async () => {
      const first = savedCv({
        parseStatus: ParseStatus.COMPLETED,
        parsedData,
        rawText: cvText,
      });
      const second = savedCv({
        publicId: '33333333-3333-4333-8333-333333333333',
        fileName: 'second.pdf',
        fileSize: 2048,
        parseStatus: ParseStatus.PENDING,
        isActive: false,
      });
      repo.getCvsByUser.mockResolvedValue(ok([first, second]));

      const result = await service.getCvsAsync(userPublicId);

      if (result.isErr()) throw result.error;
      expect(repo.getCvsByUser).toHaveBeenCalledWith(userPublicId);
      expect(result.value).toEqual([
        {
          publicId: '22222222-2222-4222-8222-222222222222',
          fileName: 'cv.pdf',
          fileSize: 1000,
          parseStatus: ParseStatus.COMPLETED,
          isActive: true,
          createdAt: '2026-09-28T10:00:00.000Z',
        },
        {
          publicId: '33333333-3333-4333-8333-333333333333',
          fileName: 'second.pdf',
          fileSize: 2048,
          parseStatus: ParseStatus.PENDING,
          isActive: false,
          createdAt: '2026-09-28T10:00:00.000Z',
        },
      ]);
      for (const item of result.value) {
        expect(item).not.toHaveProperty('rawText');
        expect(item).not.toHaveProperty('cloudinaryPublicId');
        expect(item).not.toHaveProperty('parsedData');
        expect(item).not.toHaveProperty('fileUrl');
      }
    });

    it('hides database errors behind a generic 500', async () => {
      repo.getCvsByUser.mockResolvedValue(err(new Error('database secret')));

      const result = await service.getCvsAsync(userPublicId);

      if (result.isOk()) throw new Error('expected an error');
      expect(result.error.code).toBe(ErrorCode.InternalServerError);
      expect(result.error.message).toBe('Failed to load CVs');
      expect(result.error.message).not.toContain('database secret');
    });
  });

  describe('getCvAsync', () => {
    const cvId = '22222222-2222-4222-8222-222222222222';

    it('returns the full CV response when owned by the user and hides internal fields', async () => {
      repo.getCvByPublicId.mockResolvedValue(
        ok(
          savedCv({
            parseStatus: ParseStatus.COMPLETED,
            parsedData,
            rawText: cvText,
          }),
        ),
      );

      const result = await service.getCvAsync(userPublicId, cvId);

      if (result.isErr()) throw result.error;
      expect(repo.getCvByPublicId).toHaveBeenCalledWith(userPublicId, cvId);
      expect(result.value).toEqual({
        publicId: cvId,
        fileName: 'cv.pdf',
        fileUrl: 'https://res.cloudinary.com/demo/image/upload/v1/cvs/x.pdf',
        fileSize: 1000,
        parseStatus: ParseStatus.COMPLETED,
        parsedData,
        isActive: true,
        createdAt: '2026-09-28T10:00:00.000Z',
        updatedAt: '2026-09-28T10:00:00.000Z',
      });
      expect(result.value).not.toHaveProperty('cloudinaryPublicId');
      expect(result.value).not.toHaveProperty('rawText');
    });

    it('returns 404 when the CV is missing or owned by someone else', async () => {
      repo.getCvByPublicId.mockResolvedValue(ok(null));

      const result = await service.getCvAsync(userPublicId, 'any-id');

      expect(result.isErr() && result.error.code).toBe(ErrorCode.NotFound);
    });

    it('hides database errors behind a generic 500', async () => {
      repo.getCvByPublicId.mockResolvedValue(err(new Error('database secret')));

      const result = await service.getCvAsync(userPublicId, cvId);

      if (result.isOk()) throw new Error('expected an error');
      expect(result.error.code).toBe(ErrorCode.InternalServerError);
      expect(result.error.message).toBe('Failed to load CV');
      expect(result.error.message).not.toContain('database secret');
    });
  });

  describe('getCvFileUrlAsync', () => {
    const cvId = '22222222-2222-4222-8222-222222222222';

    it('signs a link for the file stored with the CV', async () => {
      repo.getCvByPublicId.mockResolvedValue(ok(savedCv()));
      storage.createViewUrl.mockReturnValue(ok('https://signed.example/view'));

      const result = await service.getCvFileUrlAsync(userPublicId, cvId);

      expect(result._unsafeUnwrap()).toEqual({
        url: 'https://signed.example/view',
      });
      expect(repo.getCvByPublicId).toHaveBeenCalledWith(userPublicId, cvId);
      expect(storage.createViewUrl).toHaveBeenCalledWith(ownFileId);
    });

    it("signs nothing for a missing or someone else's CV (404)", async () => {
      repo.getCvByPublicId.mockResolvedValue(ok(null));

      const result = await service.getCvFileUrlAsync(userPublicId, cvId);

      expect(result.isErr() && result.error.code).toBe(ErrorCode.NotFound);
      expect(storage.createViewUrl).not.toHaveBeenCalled();
    });

    it('hides database and storage errors behind a 500', async () => {
      repo.getCvByPublicId.mockResolvedValue(err(new Error('db secret')));
      const dbFailure = await service.getCvFileUrlAsync(userPublicId, cvId);

      repo.getCvByPublicId.mockResolvedValue(ok(savedCv()));
      storage.createViewUrl.mockReturnValue(err(new Error('no api secret')));
      const storageFailure = await service.getCvFileUrlAsync(
        userPublicId,
        cvId,
      );

      for (const result of [dbFailure, storageFailure]) {
        if (result.isOk()) throw new Error('expected an error');
        expect(result.error.code).toBe(ErrorCode.InternalServerError);
        expect(result.error.message).not.toContain('secret');
      }
    });
  });

  describe('parseCvAsync', () => {
    const cvId = '22222222-2222-4222-8222-222222222222';
    const pdfBytes = new Uint8Array([37, 80, 68, 70]);

    const happyPath = () => {
      repo.tryStartParse.mockResolvedValue(
        ok({ status: 'started', cv: savedCv() }),
      );
      storage.downloadFile.mockResolvedValue(ok(pdfBytes));
      extractor.extractTextAsync.mockResolvedValue(ok(cvText));
      parser.parseAsync.mockResolvedValue(
        ok({ parsedData, parserVersion: 'cv-v1/model' }),
      );
      repo.saveParseResult.mockImplementation((cv) => Promise.resolve(ok(cv)));
    };

    const savedStatus = (): ParseStatus =>
      repo.saveParseResult.mock.calls[0][0].parseStatus;

    it('returns 404 when the CV is missing or owned by someone else', async () => {
      repo.tryStartParse.mockResolvedValue(ok({ status: 'not_found' }));

      const result = await service.parseCvAsync(userPublicId, cvId);

      expect(result._unsafeUnwrapErr().code).toBe(ErrorCode.NotFound);
      expect(storage.downloadFile).not.toHaveBeenCalled();
    });

    it('returns 409 when the CV is already parsed or being parsed', async () => {
      repo.tryStartParse.mockResolvedValue(ok({ status: 'not_parsable' }));

      const result = await service.parseCvAsync(userPublicId, cvId);

      expect(result._unsafeUnwrapErr().code).toBe(ErrorCode.Conflict);
      expect(storage.downloadFile).not.toHaveBeenCalled();
      expect(repo.saveParseResult).not.toHaveBeenCalled();
    });

    it('hides a database error behind a generic 500', async () => {
      repo.tryStartParse.mockResolvedValue(err(new Error('connection lost')));

      const result = await service.parseCvAsync(userPublicId, cvId);

      const error = result._unsafeUnwrapErr();
      expect(error.code).toBe(ErrorCode.InternalServerError);
      expect(error.message).not.toContain('connection lost');
    });

    it('claims the CV with a stale limit in the past', async () => {
      happyPath();
      const before = Date.now();

      await service.parseCvAsync(userPublicId, cvId);

      const [user, cv, staleBefore] = repo.tryStartParse.mock.calls[0];
      expect([user, cv]).toEqual([userPublicId, cvId]);
      expect(staleBefore.getTime()).toBeLessThan(before);
    });

    it('downloads, extracts, parses and saves the CV as COMPLETED', async () => {
      happyPath();

      const result = await service.parseCvAsync(userPublicId, cvId);

      const dto = result._unsafeUnwrap();
      expect(dto.parseStatus).toBe(ParseStatus.COMPLETED);
      expect(dto.failureReason).toBeNull();
      expect(dto.parsedData).toEqual(parsedData);
      expect(storage.downloadFile).toHaveBeenCalledWith(ownFileId);
      expect(extractor.extractTextAsync).toHaveBeenCalledWith(pdfBytes);
      expect(parser.parseAsync).toHaveBeenCalledWith(cvText);
      const saved = repo.saveParseResult.mock.calls[0][0];
      expect(saved.rawText).toBe(cvText);
      expect(saved.parserVersion).toBe('cv-v1/model');
    });

    it('saves FAILED (and answers normally) when the file is gone from storage', async () => {
      happyPath();
      storage.downloadFile.mockResolvedValue(ok(null));

      const result = await service.parseCvAsync(userPublicId, cvId);

      expect(result._unsafeUnwrap().parseStatus).toBe(ParseStatus.FAILED);
      expect(result._unsafeUnwrap().failureReason).toBe(
        ParseFailureReason.FILE_UNAVAILABLE,
      );
      expect(savedStatus()).toBe(ParseStatus.FAILED);
      expect(parser.parseAsync).not.toHaveBeenCalled();
    });

    it('saves FAILED when the download itself fails', async () => {
      happyPath();
      storage.downloadFile.mockResolvedValue(err(new Error('timeout')));

      const result = await service.parseCvAsync(userPublicId, cvId);

      expect(result._unsafeUnwrap().parseStatus).toBe(ParseStatus.FAILED);
      expect(extractor.extractTextAsync).not.toHaveBeenCalled();
    });

    it('saves FAILED when the PDF cannot be read', async () => {
      happyPath();
      extractor.extractTextAsync.mockResolvedValue(err(new Error('bad pdf')));

      const result = await service.parseCvAsync(userPublicId, cvId);

      expect(result._unsafeUnwrap().parseStatus).toBe(ParseStatus.FAILED);
      expect(result._unsafeUnwrap().failureReason).toBe(
        ParseFailureReason.FILE_UNREADABLE,
      );
      expect(parser.parseAsync).not.toHaveBeenCalled();
    });

    it('saves FAILED for a scanned PDF with almost no text, without calling the LLM', async () => {
      happyPath();
      extractor.extractTextAsync.mockResolvedValue(ok('  \n  12  \n '));

      const result = await service.parseCvAsync(userPublicId, cvId);

      expect(result._unsafeUnwrap().parseStatus).toBe(ParseStatus.FAILED);
      expect(result._unsafeUnwrap().failureReason).toBe(
        ParseFailureReason.NO_TEXT,
      );
      expect(parser.parseAsync).not.toHaveBeenCalled();
    });

    it('saves FAILED when the LLM or its output is unusable', async () => {
      happyPath();
      parser.parseAsync.mockResolvedValue(err(new Error('LLM unavailable')));

      const result = await service.parseCvAsync(userPublicId, cvId);

      const dto = result._unsafeUnwrap();
      expect(dto.parseStatus).toBe(ParseStatus.FAILED);
      expect(dto.parsedData).toBeNull();
      expect(dto.failureReason).toBe(ParseFailureReason.AI_FAILED);
    });

    it('turns an unexpected exception into FAILED instead of leaving PROCESSING', async () => {
      happyPath();
      storage.downloadFile.mockRejectedValue(new Error('boom'));

      const result = await service.parseCvAsync(userPublicId, cvId);

      expect(result._unsafeUnwrap().parseStatus).toBe(ParseStatus.FAILED);
      expect(savedStatus()).toBe(ParseStatus.FAILED);
    });

    it('turns a non-Error unexpected throw into FAILED with AI_FAILED reason', async () => {
      happyPath();
      storage.downloadFile.mockRejectedValue('non-error boom');

      const result = await service.parseCvAsync(userPublicId, cvId);

      const dto = result._unsafeUnwrap();
      expect(dto.parseStatus).toBe(ParseStatus.FAILED);
      expect(dto.failureReason).toBe(ParseFailureReason.AI_FAILED);
      expect(savedStatus()).toBe(ParseStatus.FAILED);
    });

    it('returns 500 when the final state cannot be saved', async () => {
      happyPath();
      repo.saveParseResult.mockResolvedValue(err(new Error('db down')));

      const result = await service.parseCvAsync(userPublicId, cvId);

      expect(result._unsafeUnwrapErr().code).toBe(
        ErrorCode.InternalServerError,
      );
    });

    describe('telemetry', () => {
      let recorded: ReturnType<typeof recordMetrics>;

      beforeEach(() => {
        recorded = recordMetrics();
      });

      afterEach(() => {
        recorded.stop();
      });

      it('counts a parsed CV and times every pipeline step', async () => {
        happyPath();

        await service.parseCvAsync(userPublicId, cvId);

        expect(recorded.named('cv.parse.outcome')[0].attributes).toEqual({
          outcome: 'parsed',
          step: 'none',
        });
        expect(
          recorded
            .named('cv.parse.duration')
            .map((metric) => [
              metric.attributes.step,
              metric.attributes.outcome,
            ]),
        ).toEqual([
          ['download', 'ok'],
          ['extract', 'ok'],
          ['parse', 'ok'],
          ['save', 'ok'],
        ]);
      });

      it.each([
        ['download', () => storage.downloadFile.mockResolvedValue(ok(null))],
        [
          'extract',
          () =>
            extractor.extractTextAsync.mockResolvedValue(err(new Error('x'))),
        ],
        [
          'text',
          () => extractor.extractTextAsync.mockResolvedValue(ok('  12  ')),
        ],
        [
          'parse',
          () => parser.parseAsync.mockResolvedValue(err(new Error('x'))),
        ],
      ])(
        'counts a failure at the %s step even though the request succeeds',
        async (step, breakStep) => {
          happyPath();
          breakStep();

          const result = await service.parseCvAsync(userPublicId, cvId);

          expect(result.isOk()).toBe(true);
          expect(recorded.named('cv.parse.outcome')[0].attributes).toEqual({
            outcome: 'failed',
            step,
          });
        },
      );
    });
  });

  describe('replaceCvFileAsync', () => {
    const cvId = '22222222-2222-4222-8222-222222222222';
    const newFileId = `cvs/${userPublicId}/file-2`;
    const request = { fileName: 'new.pdf', cloudinaryPublicId: newFileId };

    const happyPath = () => {
      repo.getCvByPublicId.mockResolvedValue(
        ok(
          savedCv({
            parseStatus: ParseStatus.COMPLETED,
            parsedData,
            rawText: cvText,
          }),
        ),
      );
      storage.getFile.mockResolvedValue(
        ok({ url: 'https://new.pdf', bytes: 2000, format: 'pdf' }),
      );
      storage.deleteFile.mockResolvedValue(ok(undefined));
      repo.replaceFile.mockImplementation((cv) => Promise.resolve(ok(cv)));
    };

    it('returns 404 when the CV is missing or owned by someone else', async () => {
      repo.getCvByPublicId.mockResolvedValue(ok(null));

      const result = await service.replaceCvFileAsync(
        userPublicId,
        cvId,
        request,
      );

      expect(result.isErr() && result.error.code).toBe(ErrorCode.NotFound);
      expect(storage.getFile).not.toHaveBeenCalled();
    });

    it('returns 409 while the CV is being parsed', async () => {
      happyPath();
      repo.getCvByPublicId.mockResolvedValue(
        ok(
          savedCv({
            parseStatus: ParseStatus.PROCESSING,
            updatedAt: new Date(),
          }),
        ),
      );

      const result = await service.replaceCvFileAsync(
        userPublicId,
        cvId,
        request,
      );

      expect(result.isErr() && result.error.code).toBe(ErrorCode.Conflict);
      expect(repo.replaceFile).not.toHaveBeenCalled();
    });

    it('points the CV at the new file, resets the parse and removes the old file', async () => {
      happyPath();

      const result = await service.replaceCvFileAsync(
        userPublicId,
        cvId,
        request,
      );

      const dto = result._unsafeUnwrap();
      expect(dto.parseStatus).toBe(ParseStatus.PENDING);
      expect(dto.parsedData).toBeNull();
      expect(dto.fileName).toBe('new.pdf');
      expect(dto.fileSize).toBe(2000);
      const [replaced, previousId] = repo.replaceFile.mock.calls[0];
      expect(replaced.cloudinaryPublicId).toBe(newFileId);
      expect(replaced.rawText).toBeNull();
      expect(previousId).toBe(ownFileId);
      expect(storage.deleteFile).toHaveBeenCalledWith(ownFileId);
    });

    it('rejects a non-PDF and removes only the new file', async () => {
      happyPath();
      storage.getFile.mockResolvedValue(
        ok({ url: 'https://x', bytes: 1000, format: 'png' }),
      );

      const result = await service.replaceCvFileAsync(
        userPublicId,
        cvId,
        request,
      );

      expect(result.isErr() && result.error.code).toBe(ErrorCode.BadRequest);
      expect(storage.deleteFile).toHaveBeenCalledTimes(1);
      expect(storage.deleteFile).toHaveBeenCalledWith(newFileId);
      expect(repo.replaceFile).not.toHaveBeenCalled();
    });

    it('rejects a file over 5 MB and removes only the new file', async () => {
      happyPath();
      storage.getFile.mockResolvedValue(
        ok({ url: 'https://x', bytes: 6 * 1024 * 1024, format: 'pdf' }),
      );

      const result = await service.replaceCvFileAsync(
        userPublicId,
        cvId,
        request,
      );

      expect(result.isErr() && result.error.code).toBe(ErrorCode.BadRequest);
      expect(storage.deleteFile).toHaveBeenCalledTimes(1);
      expect(storage.deleteFile).toHaveBeenCalledWith(newFileId);
    });

    it('returns 409 and keeps both files when the new file already has a CV', async () => {
      happyPath();
      repo.replaceFile.mockResolvedValue(err(new CvFileAlreadySavedError()));

      const result = await service.replaceCvFileAsync(
        userPublicId,
        cvId,
        request,
      );

      expect(result.isErr() && result.error.code).toBe(ErrorCode.Conflict);
      expect(storage.deleteFile).not.toHaveBeenCalled();
    });

    it('returns 409 and keeps both files when a parse or another replace got there first', async () => {
      happyPath();
      repo.replaceFile.mockResolvedValue(ok(null));

      const result = await service.replaceCvFileAsync(
        userPublicId,
        cvId,
        request,
      );

      expect(result.isErr() && result.error.code).toBe(ErrorCode.Conflict);
      expect(storage.deleteFile).not.toHaveBeenCalled();
    });

    it('hides a database error behind a generic 500', async () => {
      happyPath();
      repo.replaceFile.mockResolvedValue(err(new Error('database secret')));

      const result = await service.replaceCvFileAsync(
        userPublicId,
        cvId,
        request,
      );

      if (result.isOk()) throw new Error('expected an error');
      expect(result.error.code).toBe(ErrorCode.InternalServerError);
      expect(result.error.message).not.toContain('database secret');
    });

    it('hides lookup errors behind a generic 500 without calling storage', async () => {
      repo.getCvByPublicId.mockResolvedValue(err(new Error('database secret')));

      const result = await service.replaceCvFileAsync(
        userPublicId,
        cvId,
        request,
      );

      if (result.isOk()) throw new Error('expected an error');
      expect(result.error.code).toBe(ErrorCode.InternalServerError);
      expect(result.error.message).toBe('Failed to load CV');
      expect(result.error.message).not.toContain('database secret');
      expect(storage.getFile).not.toHaveBeenCalled();
    });

    it("rejects a replacement file outside the user's prefix", async () => {
      happyPath();

      const result = await service.replaceCvFileAsync(userPublicId, cvId, {
        fileName: 'new.pdf',
        cloudinaryPublicId: 'cvs/other-user/file-2',
      });

      expect(result.isErr() && result.error.code).toBe(ErrorCode.BadRequest);
      expect(storage.getFile).not.toHaveBeenCalled();
      expect(repo.replaceFile).not.toHaveBeenCalled();
    });

    it('allows replacing a CV stuck in stale PROCESSING state', async () => {
      happyPath();
      repo.getCvByPublicId.mockResolvedValue(
        ok(
          savedCv({
            parseStatus: ParseStatus.PROCESSING,
            updatedAt: new Date(Date.now() - 10 * 60 * 1000),
          }),
        ),
      );

      const result = await service.replaceCvFileAsync(
        userPublicId,
        cvId,
        request,
      );

      const dto = result._unsafeUnwrap();
      expect(dto.parseStatus).toBe(ParseStatus.PENDING);
      expect(repo.replaceFile).toHaveBeenCalled();
      expect(storage.deleteFile).toHaveBeenCalledWith(ownFileId);
    });

    it('does not delete the active file when replacing with the same cloudinaryPublicId', async () => {
      happyPath();

      const result = await service.replaceCvFileAsync(userPublicId, cvId, {
        fileName: 'renamed.pdf',
        cloudinaryPublicId: ownFileId,
      });

      const dto = result._unsafeUnwrap();
      expect(dto.fileName).toBe('renamed.pdf');
      expect(storage.deleteFile).not.toHaveBeenCalled();
    });
  });

  describe('deleteCvAsync', () => {
    const cvId = '22222222-2222-4222-8222-222222222222';

    it('returns 404 when the CV is missing or owned by someone else', async () => {
      repo.getCvByPublicId.mockResolvedValue(ok(null));

      const result = await service.deleteCvAsync(userPublicId, cvId);

      expect(result.isErr() && result.error.code).toBe(ErrorCode.NotFound);
      expect(storage.deleteFile).not.toHaveBeenCalled();
      expect(repo.deleteCv).not.toHaveBeenCalled();
    });

    it('hides lookup errors behind a generic 500', async () => {
      repo.getCvByPublicId.mockResolvedValue(err(new Error('database secret')));

      const result = await service.deleteCvAsync(userPublicId, cvId);

      if (result.isOk()) throw new Error('expected an error');
      expect(result.error.code).toBe(ErrorCode.InternalServerError);
      expect(result.error.message).toBe('Failed to load CV');
      expect(result.error.message).not.toContain('database secret');
      expect(storage.deleteFile).not.toHaveBeenCalled();
      expect(repo.deleteCv).not.toHaveBeenCalled();
    });

    it('returns 409 while the CV is being parsed', async () => {
      repo.getCvByPublicId.mockResolvedValue(
        ok(
          savedCv({
            parseStatus: ParseStatus.PROCESSING,
            updatedAt: new Date(),
          }),
        ),
      );

      const result = await service.deleteCvAsync(userPublicId, cvId);

      expect(result.isErr() && result.error.code).toBe(ErrorCode.Conflict);
      expect(storage.deleteFile).not.toHaveBeenCalled();
    });

    it('deletes a CV whose parse crashed long ago', async () => {
      repo.getCvByPublicId.mockResolvedValue(
        ok(
          savedCv({
            parseStatus: ParseStatus.PROCESSING,
            updatedAt: new Date(Date.now() - 10 * 60 * 1000),
          }),
        ),
      );
      storage.deleteFile.mockResolvedValue(ok(undefined));
      repo.deleteCv.mockResolvedValue(ok(undefined));

      const result = await service.deleteCvAsync(userPublicId, cvId);

      expect(result.isOk()).toBe(true);
    });

    it('removes the file from the storage first, then the row', async () => {
      repo.getCvByPublicId.mockResolvedValue(ok(savedCv()));
      storage.deleteFile.mockResolvedValue(ok(undefined));
      repo.deleteCv.mockResolvedValue(ok(undefined));

      const result = await service.deleteCvAsync(userPublicId, cvId);

      expect(result.isOk()).toBe(true);
      expect(storage.deleteFile).toHaveBeenCalledWith(ownFileId);
      expect(repo.deleteCv).toHaveBeenCalledWith(userPublicId, cvId);
      expect(storage.deleteFile.mock.invocationCallOrder[0]).toBeLessThan(
        repo.deleteCv.mock.invocationCallOrder[0],
      );
    });

    it('keeps the row (so the user can retry) when the storage fails', async () => {
      repo.getCvByPublicId.mockResolvedValue(ok(savedCv()));
      storage.deleteFile.mockResolvedValue(err(new Error('storage down')));

      const result = await service.deleteCvAsync(userPublicId, cvId);

      if (result.isOk()) throw new Error('expected an error');
      expect(result.error.code).toBe(ErrorCode.InternalServerError);
      expect(repo.deleteCv).not.toHaveBeenCalled();
    });

    it('hides a database error behind a generic 500', async () => {
      repo.getCvByPublicId.mockResolvedValue(ok(savedCv()));
      storage.deleteFile.mockResolvedValue(ok(undefined));
      repo.deleteCv.mockResolvedValue(err(new Error('database secret')));

      const result = await service.deleteCvAsync(userPublicId, cvId);

      if (result.isOk()) throw new Error('expected an error');
      expect(result.error.code).toBe(ErrorCode.InternalServerError);
      expect(result.error.message).not.toContain('database secret');
    });
  });

  describe('updateParsedDataAsync', () => {
    const cvId = '22222222-2222-4222-8222-222222222222';
    const parsedCv = (status: ParseStatus, data: CvParsedData | null): Cv =>
      savedCv({ parseStatus: status, parsedData: data });

    it('returns 404 when the CV is missing or owned by someone else', async () => {
      repo.getCvByPublicId.mockResolvedValue(ok(null));

      const result = await service.updateParsedDataAsync(
        userPublicId,
        cvId,
        editRequest,
      );

      expect(result._unsafeUnwrapErr().code).toBe(ErrorCode.NotFound);
      expect(repo.saveParsedData).not.toHaveBeenCalled();
    });

    it.each([ParseStatus.PENDING, ParseStatus.PROCESSING, ParseStatus.FAILED])(
      'returns 409 for a CV that is %s',
      async (status) => {
        repo.getCvByPublicId.mockResolvedValue(ok(parsedCv(status, null)));

        const result = await service.updateParsedDataAsync(
          userPublicId,
          cvId,
          editRequest,
        );

        expect(result._unsafeUnwrapErr().code).toBe(ErrorCode.Conflict);
        expect(repo.saveParsedData).not.toHaveBeenCalled();
      },
    );

    it('replaces the parsed data of a COMPLETED CV with the cleaned request', async () => {
      repo.getCvByPublicId.mockResolvedValue(
        ok(parsedCv(ParseStatus.COMPLETED, parsedData)),
      );
      repo.saveParsedData.mockImplementation((cv) => Promise.resolve(ok(cv)));

      const result = await service.updateParsedDataAsync(userPublicId, cvId, {
        ...editRequest,
        summary: '  Edited by the user.  ',
      });

      const dto = result._unsafeUnwrap();
      expect(dto.parsedData?.summary).toBe('Edited by the user.');
      expect(dto.parseStatus).toBe(ParseStatus.COMPLETED);
    });

    it('hides a database error behind a generic 500', async () => {
      repo.getCvByPublicId.mockResolvedValue(
        ok(parsedCv(ParseStatus.COMPLETED, parsedData)),
      );
      repo.saveParsedData.mockResolvedValue(err(new Error('db down')));

      const result = await service.updateParsedDataAsync(
        userPublicId,
        cvId,
        editRequest,
      );

      expect(result._unsafeUnwrapErr().code).toBe(
        ErrorCode.InternalServerError,
      );
    });

    it('hides lookup errors behind a generic 500', async () => {
      repo.getCvByPublicId.mockResolvedValue(err(new Error('database secret')));

      const result = await service.updateParsedDataAsync(
        userPublicId,
        cvId,
        editRequest,
      );

      const error = result._unsafeUnwrapErr();
      expect(error.code).toBe(ErrorCode.InternalServerError);
      expect(error.message).toBe('Failed to load CV');
      expect(error.message).not.toContain('database secret');
      expect(repo.saveParsedData).not.toHaveBeenCalled();
    });

    it('returns 400 when parsed data normalization fails', async () => {
      repo.getCvByPublicId.mockResolvedValue(
        ok(parsedCv(ParseStatus.COMPLETED, parsedData)),
      );

      const result = await service.updateParsedDataAsync(
        userPublicId,
        cvId,
        null as unknown as Parameters<CvService['updateParsedDataAsync']>[2],
      );

      const error = result._unsafeUnwrapErr();
      expect(error.code).toBe(ErrorCode.BadRequest);
      expect(error.message).toBe('Parsed data must be a JSON object');
      expect(repo.saveParsedData).not.toHaveBeenCalled();
    });
  });
});
