import { randomUUID } from 'crypto';
import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { err, ok, type Result } from 'neverthrow';
import request from 'supertest';
import type { App } from 'supertest/types';
import { CvController } from '../src/modules/cv/api/cv.controller';
import {
  CvSignedUpload,
  CvStoredFile,
  ICvFileStorage,
} from '../src/modules/cv/application/interfaces/cv-file-storage.interface';
import { ICvParser } from '../src/modules/cv/application/interfaces/cv-parser.interface';
import { ICvTextExtractor } from '../src/modules/cv/application/interfaces/cv-text-extractor.interface';
import { ICvService } from '../src/modules/cv/application/interfaces/cv.service.interface';
import { CvService } from '../src/modules/cv/application/services/cv.service';
import {
  Cv,
  MAX_CVS_PER_USER,
} from '../src/modules/cv/domain/entities/cv.entity';
import {
  ParseFailureReason,
  ParseStatus,
} from '../src/modules/cv/domain/enums/cv.enum';
import {
  CvFileAlreadySavedError,
  CvLimitReachedError,
  ICvManagementRepository,
  StartParseOutcome,
} from '../src/modules/cv/domain/repositories/cv-management.repo.interface';
import { LlmCvParser } from '../src/modules/cv/infrastructure/llm-cv-parser';
import { CommonUserRole } from '../src/shared/common/commonEnum';
import { AppError, ErrorCode } from '../src/shared/common/errorCode';
import { AllExceptionsFilter } from '../src/shared/common/exceptions.filter';
import { JwtAuthGuard } from '../src/shared/common/jwt.guard';
import { createValidationPipe } from '../src/shared/common/validation-pipe.factory';
import { RolesGuard } from '../src/shared/decorators/roles.guard';
import { ILlmProvider } from '../src/shared/llm/llm.provider';

const JWT_SECRET = 'cv-e2e-secret';
const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';

const sampleCvText =
  'Nguyen Van A. Senior Backend Engineer with 4 years of experience in TypeScript, NestJS, PostgreSQL, Redis, and Docker.';

const validLlmParsedData = {
  summary: 'Backend Engineer có 4 năm kinh nghiệm NestJS và PostgreSQL.',
  skills: {
    languages: ['TypeScript', 'SQL'],
    frameworks: ['NestJS'],
    databases: ['PostgreSQL', 'Redis'],
    tools: ['Docker'],
  },
  experiences: [
    {
      company: 'MockMate Tech',
      position: 'Backend Engineer',
      startDate: '2023-01',
      endDate: null,
      description: 'Thiết kế REST API và worker chấm điểm AI.',
      technologies: ['TypeScript', 'NestJS'],
    },
  ],
  education: [
    {
      institution: 'UIT',
      degree: 'Kỹ sư Phần mềm',
      graduationYear: 2024,
    },
  ],
  projects: [
    {
      name: 'MockMate AI',
      description: 'Nền tảng luyện phỏng vấn AI',
      role: 'Backend Developer',
      technologies: ['NestJS', 'PostgreSQL'],
    },
  ],
};

class InMemoryCvManagementRepository implements ICvManagementRepository {
  readonly users = new Map<string, number>([
    [userId, 1],
    [otherUserId, 2],
  ]);
  readonly cvs = new Map<string, Cv>();
  private nextId = 1;

  reset(): void {
    this.cvs.clear();
    this.nextId = 1;
  }

  getUserIdByPublicId(
    userPublicId: string,
  ): Promise<Result<number | null, Error>> {
    return Promise.resolve(ok(this.users.get(userPublicId) ?? null));
  }

  createCv(cv: Cv, maxCvsPerUser: number): Promise<Result<Cv, Error>> {
    const duplicate = [...this.cvs.values()].some(
      (existing) => existing.cloudinaryPublicId === cv.cloudinaryPublicId,
    );
    if (duplicate) {
      return Promise.resolve(err(new CvFileAlreadySavedError()));
    }

    const userCount = [...this.cvs.values()].filter(
      (existing) => existing.userId === cv.userId,
    ).length;
    if (userCount >= maxCvsPerUser) {
      return Promise.resolve(err(new CvLimitReachedError()));
    }

    const now = new Date();
    const saved = Cv.getCv({
      id: this.nextId++,
      publicId: randomUUID(),
      userId: cv.userId,
      fileName: cv.fileName,
      fileUrl: cv.fileUrl,
      cloudinaryPublicId: cv.cloudinaryPublicId,
      fileSize: cv.fileSize,
      rawText: cv.rawText,
      parsedData: cv.parsedData,
      parseStatus: cv.parseStatus,
      parserVersion: cv.parserVersion,
      isActive: cv.isActive,
      createdAt: now,
      updatedAt: now,
    });
    this.cvs.set(saved.publicId!, saved);
    return Promise.resolve(ok(saved));
  }

  getCvsByUser(userPublicId: string): Promise<Result<Cv[], Error>> {
    const internalId = this.users.get(userPublicId);
    if (!internalId) {
      return Promise.resolve(ok([]));
    }
    const list = [...this.cvs.values()].filter(
      (cv) => cv.userId === internalId,
    );
    return Promise.resolve(ok(list));
  }

  getCvByPublicId(
    userPublicId: string,
    cvPublicId: string,
  ): Promise<Result<Cv | null, Error>> {
    const internalId = this.users.get(userPublicId);
    const cv = this.cvs.get(cvPublicId);
    if (!internalId || !cv || cv.userId !== internalId) {
      return Promise.resolve(ok(null));
    }
    return Promise.resolve(ok(cv));
  }

  tryStartParse(
    userPublicId: string,
    cvPublicId: string,
    staleBefore: Date,
  ): Promise<Result<StartParseOutcome, Error>> {
    const internalId = this.users.get(userPublicId);
    const cv = this.cvs.get(cvPublicId);
    if (!internalId || !cv || cv.userId !== internalId) {
      return Promise.resolve(ok({ status: 'not_found' }));
    }
    const isStaleProcessing =
      cv.parseStatus === ParseStatus.PROCESSING &&
      cv.updatedAt !== null &&
      cv.updatedAt < staleBefore;
    const canStart =
      cv.parseStatus === ParseStatus.PENDING ||
      cv.parseStatus === ParseStatus.FAILED ||
      isStaleProcessing;
    if (!canStart) {
      return Promise.resolve(ok({ status: 'not_parsable' }));
    }

    const processing = Cv.getCv({
      id: cv.id!,
      publicId: cv.publicId!,
      userId: cv.userId,
      fileName: cv.fileName,
      fileUrl: cv.fileUrl,
      cloudinaryPublicId: cv.cloudinaryPublicId,
      fileSize: cv.fileSize,
      rawText: cv.rawText,
      parsedData: cv.parsedData,
      parseStatus: ParseStatus.PROCESSING,
      parserVersion: cv.parserVersion,
      isActive: cv.isActive,
      createdAt: cv.createdAt!,
      updatedAt: new Date(),
    });
    this.cvs.set(cvPublicId, processing);
    return Promise.resolve(ok({ status: 'started', cv: processing }));
  }

  saveParseResult(cv: Cv): Promise<Result<Cv, Error>> {
    const updated = Cv.getCv({
      id: cv.id!,
      publicId: cv.publicId!,
      userId: cv.userId,
      fileName: cv.fileName,
      fileUrl: cv.fileUrl,
      cloudinaryPublicId: cv.cloudinaryPublicId,
      fileSize: cv.fileSize,
      rawText: cv.rawText,
      parsedData: cv.parsedData,
      parseStatus: cv.parseStatus,
      parserVersion: cv.parserVersion,
      isActive: cv.isActive,
      createdAt: cv.createdAt!,
      updatedAt: new Date(),
    });
    this.cvs.set(updated.publicId!, updated);
    return Promise.resolve(ok(updated));
  }

  saveParsedData(cv: Cv): Promise<Result<Cv, Error>> {
    return this.saveParseResult(cv);
  }

  replaceFile(
    cv: Cv,
    previousCloudinaryPublicId: string,
    staleBefore: Date,
  ): Promise<Result<Cv | null, Error>> {
    const existing = this.cvs.get(cv.publicId!);
    if (
      !existing ||
      existing.cloudinaryPublicId !== previousCloudinaryPublicId ||
      existing.isBeingParsed(staleBefore)
    ) {
      return Promise.resolve(ok(null));
    }
    const duplicate = [...this.cvs.values()].some(
      (item) =>
        item.publicId !== cv.publicId &&
        item.cloudinaryPublicId === cv.cloudinaryPublicId,
    );
    if (duplicate) {
      return Promise.resolve(err(new CvFileAlreadySavedError()));
    }
    const updated = Cv.getCv({
      id: cv.id!,
      publicId: cv.publicId!,
      userId: cv.userId,
      fileName: cv.fileName,
      fileUrl: cv.fileUrl,
      cloudinaryPublicId: cv.cloudinaryPublicId,
      fileSize: cv.fileSize,
      rawText: cv.rawText,
      parsedData: cv.parsedData,
      parseStatus: cv.parseStatus,
      parserVersion: cv.parserVersion,
      isActive: cv.isActive,
      createdAt: cv.createdAt!,
      updatedAt: new Date(),
    });
    this.cvs.set(updated.publicId!, updated);
    return Promise.resolve(ok(updated));
  }

  deleteCv(
    userPublicId: string,
    cvPublicId: string,
  ): Promise<Result<void, Error>> {
    const internalId = this.users.get(userPublicId);
    const cv = this.cvs.get(cvPublicId);
    if (internalId && cv && cv.userId === internalId) {
      this.cvs.delete(cvPublicId);
    }
    return Promise.resolve(ok(undefined));
  }
}

class FakeCvFileStorage implements ICvFileStorage {
  readonly files = new Map<
    string,
    CvStoredFile & { bytesContent: Uint8Array | null }
  >();
  readonly deletedIds: string[] = [];
  readonly signedViewIds: string[] = [];
  failNextViewUrl = false;

  reset(): void {
    this.files.clear();
    this.deletedIds.length = 0;
    this.signedViewIds.length = 0;
    this.failNextViewUrl = false;
  }

  putPdf(
    cloudinaryPublicId: string,
    overrides: Partial<CvStoredFile & { bytesContent: Uint8Array | null }> = {},
  ): void {
    this.files.set(cloudinaryPublicId, {
      url: `https://res.cloudinary.com/demo/image/upload/v1/${cloudinaryPublicId}.pdf`,
      bytes: 2048,
      format: 'pdf',
      bytesContent: new Uint8Array([37, 80, 68, 70]),
      ...overrides,
    });
  }

  createSignedUpload(
    cloudinaryPublicId: string,
  ): Result<CvSignedUpload, Error> {
    return ok({
      assetFolder: 'cvs',
      uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload',
      apiKey: 'fake-key',
      timestamp: 1_760_000_000,
      signature: 'fake-signature',
      cloudinaryPublicId,
      allowedFormats: 'pdf',
    });
  }

  getFile(
    cloudinaryPublicId: string,
  ): Promise<Result<CvStoredFile | null, Error>> {
    const file = this.files.get(cloudinaryPublicId);
    if (!file) {
      return Promise.resolve(ok(null));
    }
    return Promise.resolve(
      ok({ url: file.url, bytes: file.bytes, format: file.format }),
    );
  }

  createViewUrl(cloudinaryPublicId: string): Result<string, Error> {
    this.signedViewIds.push(cloudinaryPublicId);
    if (this.failNextViewUrl) {
      this.failNextViewUrl = false;
      return err(new Error('Cloudinary signing secret missing'));
    }
    return ok(
      `https://api.cloudinary.com/v1_1/demo/image/download?public_id=${encodeURIComponent(cloudinaryPublicId)}&expires_at=1760000300&signature=fake-view-sig`,
    );
  }

  downloadFile(
    cloudinaryPublicId: string,
  ): Promise<Result<Uint8Array | null, Error>> {
    const file = this.files.get(cloudinaryPublicId);
    return Promise.resolve(ok(file?.bytesContent ?? null));
  }

  deleteFile(cloudinaryPublicId: string): Promise<Result<void, Error>> {
    this.deletedIds.push(cloudinaryPublicId);
    this.files.delete(cloudinaryPublicId);
    return Promise.resolve(ok(undefined));
  }
}

type SuccessEnvelope<T> = {
  statusCode: number;
  success: boolean;
  data: T;
  message: string;
  timestamp: string;
};

type ErrorEnvelope = {
  statusCode: number;
  success: boolean;
  code: ErrorCode;
  message: string;
  errors?: Array<{ field: string; messages: string[] }>;
  path: string;
  timestamp: string;
};

describe('CvController (e2e)', () => {
  let app: INestApplication<App>;
  let userToken: string;
  let otherUserToken: string;
  let invalidRoleToken: string;

  const repo = new InMemoryCvManagementRepository();
  const storage = new FakeCvFileStorage();
  const extractTextAsync = jest.fn();
  const generateJson = jest.fn();

  const authHeader = (token = userToken) => ({
    Authorization: `Bearer ${token}`,
  });

  const createUploadedCv = async (
    fileName = 'resume.pdf',
    token = userToken,
    owner = userId,
  ): Promise<{ cvPublicId: string; cloudinaryPublicId: string }> => {
    const signedRes = await request(app.getHttpServer())
      .post('/api/cvs/signed-params')
      .set(authHeader(token))
      .expect(200);
    const signedBody = signedRes.body as SuccessEnvelope<{
      cloudinaryPublicId: string;
    }>;
    const cloudinaryPublicId = signedBody.data.cloudinaryPublicId;
    expect(cloudinaryPublicId.startsWith(`cvs/${owner}/`)).toBe(true);
    storage.putPdf(cloudinaryPublicId);

    const createRes = await request(app.getHttpServer())
      .post('/api/cvs')
      .set(authHeader(token))
      .send({ fileName, cloudinaryPublicId })
      .expect(201);
    const createBody = createRes.body as SuccessEnvelope<{ publicId: string }>;
    return { cvPublicId: createBody.data.publicId, cloudinaryPublicId };
  };

  beforeEach(async () => {
    repo.reset();
    storage.reset();
    extractTextAsync.mockReset();
    generateJson.mockReset();

    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: JWT_SECRET })],
      controllers: [CvController],
      providers: [
        JwtAuthGuard,
        RolesGuard,
        { provide: ICvService, useClass: CvService },
        { provide: ICvManagementRepository, useValue: repo },
        { provide: ICvFileStorage, useValue: storage },
        { provide: ICvTextExtractor, useValue: { extractTextAsync } },
        { provide: ICvParser, useClass: LlmCvParser },
        {
          provide: ILlmProvider,
          useValue: { generateJson, generateText: jest.fn() },
        },
      ],
    }).compile();

    const jwtService = moduleRef.get(JwtService);
    userToken = jwtService.sign({ sub: userId, role: CommonUserRole.USER });
    otherUserToken = jwtService.sign({
      sub: otherUserId,
      role: CommonUserRole.USER,
    });
    invalidRoleToken = jwtService.sign({ sub: userId, role: 'GUEST' });

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  describe('Auth guards across /api/cvs', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/cvs')
        .expect(401);
      const body = res.body as ErrorEnvelope;
      expect(body).toMatchObject({
        statusCode: 401,
        success: false,
        code: ErrorCode.Unauthorized,
        path: '/api/cvs',
      });
    });

    it('rejects tokens with disallowed role with 403', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/cvs/signed-params')
        .set(authHeader(invalidRoleToken))
        .expect(403);
      const body = res.body as ErrorEnvelope;
      expect(body).toMatchObject({
        statusCode: 403,
        success: false,
        code: ErrorCode.Forbidden,
      });
    });
  });

  describe('POST /api/cvs/signed-params and POST /api/cvs', () => {
    it('signs upload params and creates a PENDING CV without leaking internal fields', async () => {
      const signedRes = await request(app.getHttpServer())
        .post('/api/cvs/signed-params')
        .set(authHeader())
        .expect(200);
      const signed = signedRes.body as SuccessEnvelope<CvSignedUpload>;
      expect(signed.success).toBe(true);
      expect(signed.data.allowedFormats).toBe('pdf');
      expect(signed.data.cloudinaryPublicId).toMatch(
        new RegExp(`^cvs/${userId}/`),
      );

      storage.putPdf(signed.data.cloudinaryPublicId);

      const createRes = await request(app.getHttpServer())
        .post('/api/cvs')
        .set(authHeader())
        .send({
          fileName: 'backend-cv.pdf',
          cloudinaryPublicId: signed.data.cloudinaryPublicId,
        })
        .expect(201);
      const created = createRes.body as SuccessEnvelope<
        Record<string, unknown>
      >;
      expect(created.statusCode).toBe(201);
      expect(created.success).toBe(true);
      expect(created.data.parseStatus).toBe(ParseStatus.PENDING);
      expect(created.data.fileName).toBe('backend-cv.pdf');
      expect(created.data).not.toHaveProperty('id');
      expect(created.data).not.toHaveProperty('cloudinaryPublicId');
      expect(created.data).not.toHaveProperty('rawText');
    });

    it('validates CreateCvRequestDto and returns structured 400 errors', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/cvs')
        .set(authHeader())
        .send({ fileName: '', cloudinaryPublicId: '' })
        .expect(400);
      const body = res.body as ErrorEnvelope;
      expect(body.code).toBe(ErrorCode.BadRequest);
      expect(body.message).toBe('Request validation failed');
      expect(body.errors?.map((e) => e.field).sort()).toEqual([
        'cloudinaryPublicId',
        'fileName',
      ]);
    });

    it('rejects files outside caller prefix and oversized (>5MB) PDFs (cleaning up oversized files)', async () => {
      await request(app.getHttpServer())
        .post('/api/cvs')
        .set(authHeader())
        .send({
          fileName: 'stolen.pdf',
          cloudinaryPublicId: `cvs/${otherUserId}/file-1`,
        })
        .expect(400);

      const bigId = `cvs/${userId}/big-file`;
      storage.putPdf(bigId, { bytes: 6 * 1024 * 1024 });

      await request(app.getHttpServer())
        .post('/api/cvs')
        .set(authHeader())
        .send({ fileName: 'big.pdf', cloudinaryPublicId: bigId })
        .expect(400);
      expect(storage.deletedIds).toContain(bigId);
    });

    it('returns 409 on duplicate cloudinaryPublicId and keeps the stored file', async () => {
      const { cloudinaryPublicId } = await createUploadedCv('first.pdf');

      const res = await request(app.getHttpServer())
        .post('/api/cvs')
        .set(authHeader())
        .send({ fileName: 'dup.pdf', cloudinaryPublicId })
        .expect(409);
      const body = res.body as ErrorEnvelope;
      expect(body.code).toBe(ErrorCode.Conflict);
      expect(storage.deletedIds).not.toContain(cloudinaryPublicId);
    });

    it('enforces MAX_CVS_PER_USER (10) with 429 and discards the 11th uploaded file', async () => {
      for (let i = 0; i < MAX_CVS_PER_USER; i++) {
        await createUploadedCv(`cv-${i + 1}.pdf`);
      }

      const eleventhId = `cvs/${userId}/cv-11`;
      storage.putPdf(eleventhId);

      const res = await request(app.getHttpServer())
        .post('/api/cvs')
        .set(authHeader())
        .send({ fileName: 'cv-11.pdf', cloudinaryPublicId: eleventhId })
        .expect(429);
      const body = res.body as ErrorEnvelope;
      expect(body.code).toBe(ErrorCode.TooManyRequests);
      expect(storage.deletedIds).toContain(eleventhId);
    });
  });

  describe('GET /api/cvs and GET /api/cvs/:id', () => {
    it('lists only the caller CVs and enforces UUID validation and ownership on GET /:id', async () => {
      const { cvPublicId } = await createUploadedCv('mine.pdf');
      await createUploadedCv('theirs.pdf', otherUserToken, otherUserId);

      const listRes = await request(app.getHttpServer())
        .get('/api/cvs')
        .set(authHeader())
        .expect(200);
      const listBody = listRes.body as SuccessEnvelope<
        Array<Record<string, unknown>>
      >;
      expect(listBody.data).toHaveLength(1);
      expect(listBody.data[0].publicId).toBe(cvPublicId);
      expect(listBody.data[0]).not.toHaveProperty('id');
      expect(listBody.data[0]).not.toHaveProperty('rawText');
      expect(listBody.data[0]).not.toHaveProperty('cloudinaryPublicId');

      const detailRes = await request(app.getHttpServer())
        .get(`/api/cvs/${cvPublicId}`)
        .set(authHeader())
        .expect(200);
      const detailBody = detailRes.body as SuccessEnvelope<
        Record<string, unknown>
      >;
      expect(detailBody.data.publicId).toBe(cvPublicId);
      expect(detailBody.data).not.toHaveProperty('id');

      await request(app.getHttpServer())
        .get('/api/cvs/not-a-uuid')
        .set(authHeader())
        .expect(400);

      await request(app.getHttpServer())
        .get(`/api/cvs/${cvPublicId}`)
        .set(authHeader(otherUserToken))
        .expect(404);
    });
  });

  describe('POST /api/cvs/:id/parse', () => {
    it('parses a PDF CV via LlmCvParser into COMPLETED and rejects re-parsing with 409', async () => {
      const { cvPublicId } = await createUploadedCv('parse-ok.pdf');
      extractTextAsync.mockResolvedValue(ok(sampleCvText));
      generateJson.mockResolvedValue(
        ok({
          provider: 'groq',
          model: 'gpt-oss-120b',
          latencyMs: 120,
          data: validLlmParsedData,
        }),
      );

      const res = await request(app.getHttpServer())
        .post(`/api/cvs/${cvPublicId}/parse`)
        .set(authHeader())
        .expect(200);
      const body = res.body as SuccessEnvelope<{
        parseStatus: ParseStatus;
        failureReason: ParseFailureReason | null;
        parsedData: typeof validLlmParsedData;
      }>;
      expect(body.data.parseStatus).toBe(ParseStatus.COMPLETED);
      expect(body.data.failureReason).toBeNull();
      expect(body.data.parsedData.skills.languages).toEqual([
        'TypeScript',
        'SQL',
      ]);
      expect(body.data.parsedData.projects[0].technologies).toEqual([
        'NestJS',
        'PostgreSQL',
      ]);

      await request(app.getHttpServer())
        .post(`/api/cvs/${cvPublicId}/parse`)
        .set(authHeader())
        .expect(409);
    });

    it('returns HTTP 200 with parseStatus FAILED and exact failureReason for all 4 failure steps', async () => {
      // 1. FILE_UNAVAILABLE
      const cv1 = await createUploadedCv('missing.pdf');
      storage.files.get(cv1.cloudinaryPublicId)!.bytesContent = null;
      const r1 = await request(app.getHttpServer())
        .post(`/api/cvs/${cv1.cvPublicId}/parse`)
        .set(authHeader())
        .expect(200);
      expect(
        (r1.body as SuccessEnvelope<{ failureReason: string }>).data
          .failureReason,
      ).toBe(ParseFailureReason.FILE_UNAVAILABLE);

      // 2. FILE_UNREADABLE
      const cv2 = await createUploadedCv('corrupt.pdf');
      extractTextAsync.mockResolvedValueOnce(err(new Error('bad pdf')));
      const r2 = await request(app.getHttpServer())
        .post(`/api/cvs/${cv2.cvPublicId}/parse`)
        .set(authHeader())
        .expect(200);
      expect(
        (r2.body as SuccessEnvelope<{ failureReason: string }>).data
          .failureReason,
      ).toBe(ParseFailureReason.FILE_UNREADABLE);

      // 3. NO_TEXT
      const cv3 = await createUploadedCv('scanned.pdf');
      extractTextAsync.mockResolvedValueOnce(ok('short'));
      const r3 = await request(app.getHttpServer())
        .post(`/api/cvs/${cv3.cvPublicId}/parse`)
        .set(authHeader())
        .expect(200);
      expect(
        (r3.body as SuccessEnvelope<{ failureReason: string }>).data
          .failureReason,
      ).toBe(ParseFailureReason.NO_TEXT);
      expect(generateJson).not.toHaveBeenCalled();

      // 4. AI_FAILED
      const cv4 = await createUploadedCv('ai-fail.pdf');
      extractTextAsync.mockResolvedValueOnce(ok(sampleCvText));
      generateJson.mockResolvedValueOnce(
        err(new AppError(ErrorCode.InternalServerError, 'LLM down')),
      );
      const r4 = await request(app.getHttpServer())
        .post(`/api/cvs/${cv4.cvPublicId}/parse`)
        .set(authHeader())
        .expect(200);
      expect(
        (r4.body as SuccessEnvelope<{ failureReason: string }>).data
          .failureReason,
      ).toBe(ParseFailureReason.AI_FAILED);
    });
  });

  describe('PATCH /api/cvs/:id/parsed-data', () => {
    it('updates parsedData on a COMPLETED CV, rejects PENDING with 409, and validates nested DTO fields without leaking rejected values', async () => {
      const { cvPublicId } = await createUploadedCv('editable.pdf');

      // Still PENDING -> 409
      await request(app.getHttpServer())
        .patch(`/api/cvs/${cvPublicId}/parsed-data`)
        .set(authHeader())
        .send(validLlmParsedData)
        .expect(409);

      // Parse first -> COMPLETED
      extractTextAsync.mockResolvedValueOnce(ok(sampleCvText));
      generateJson.mockResolvedValueOnce(
        ok({
          provider: 'groq',
          model: 'gpt-oss-120b',
          latencyMs: 50,
          data: validLlmParsedData,
        }),
      );
      await request(app.getHttpServer())
        .post(`/api/cvs/${cvPublicId}/parse`)
        .set(authHeader())
        .expect(200);

      // Invalid nested experience date -> 400 with nested field path and no leaked rejected value
      const badRes = await request(app.getHttpServer())
        .patch(`/api/cvs/${cvPublicId}/parsed-data`)
        .set(authHeader())
        .send({
          ...validLlmParsedData,
          experiences: [
            {
              company: 'MockMate',
              position: 'Dev',
              startDate: '2024/05',
              technologies: ['TypeScript'],
            },
          ],
        })
        .expect(400);
      const badBody = badRes.body as ErrorEnvelope;
      expect(badBody.code).toBe(ErrorCode.BadRequest);
      expect(badBody.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            field: 'experiences[0].startDate',
            messages: expect.arrayContaining([
              'startDate must be YYYY-MM',
            ]) as string[],
          }),
        ]),
      );
      expect(JSON.stringify(badBody)).not.toContain('2024/05');

      // Valid edit -> 200
      const okRes = await request(app.getHttpServer())
        .patch(`/api/cvs/${cvPublicId}/parsed-data`)
        .set(authHeader())
        .send({
          ...validLlmParsedData,
          summary: '  Edited backend summary.  ',
        })
        .expect(200);
      const okBody = okRes.body as SuccessEnvelope<{
        parsedData: { summary: string };
      }>;
      expect(okBody.data.parsedData.summary).toBe('Edited backend summary.');

      // A client that does not send projects[].technologies yet still gets []
      const legacyRes = await request(app.getHttpServer())
        .patch(`/api/cvs/${cvPublicId}/parsed-data`)
        .set(authHeader())
        .send({
          ...validLlmParsedData,
          projects: [{ name: 'MockMate AI', description: null, role: null }],
        })
        .expect(200);
      const legacyBody = legacyRes.body as SuccessEnvelope<{
        parsedData: { projects: { technologies: string[] }[] };
      }>;
      expect(legacyBody.data.parsedData.projects[0].technologies).toEqual([]);
    });
  });

  describe('PUT /api/cvs/:id/file and DELETE /api/cvs/:id', () => {
    it('replaces CV file (resetting parse state & removing old file), blocks active PROCESSING with 409, and deletes CV cleanly', async () => {
      const { cvPublicId, cloudinaryPublicId: oldFileId } =
        await createUploadedCv('old.pdf');

      const newFileId = `cvs/${userId}/new-file`;
      storage.putPdf(newFileId, { bytes: 4096 });

      const replaceRes = await request(app.getHttpServer())
        .put(`/api/cvs/${cvPublicId}/file`)
        .set(authHeader())
        .send({ fileName: 'new.pdf', cloudinaryPublicId: newFileId })
        .expect(200);
      const replaceBody = replaceRes.body as SuccessEnvelope<{
        fileName: string;
        parseStatus: ParseStatus;
        parsedData: unknown;
      }>;
      expect(replaceBody.data.fileName).toBe('new.pdf');
      expect(replaceBody.data.parseStatus).toBe(ParseStatus.PENDING);
      expect(replaceBody.data.parsedData).toBeNull();
      expect(storage.deletedIds).toContain(oldFileId);

      // Foreign user cannot replace or delete -> 404
      await request(app.getHttpServer())
        .put(`/api/cvs/${cvPublicId}/file`)
        .set(authHeader(otherUserToken))
        .send({
          fileName: 'hijack.pdf',
          cloudinaryPublicId: `cvs/${otherUserId}/x`,
        })
        .expect(404);
      await request(app.getHttpServer())
        .delete(`/api/cvs/${cvPublicId}`)
        .set(authHeader(otherUserToken))
        .expect(404);

      // Mark CV as actively PROCESSING -> both PUT /file and DELETE return 409
      const current = repo.cvs.get(cvPublicId)!;
      repo.cvs.set(
        cvPublicId,
        Cv.getCv({
          id: current.id!,
          publicId: current.publicId!,
          userId: current.userId,
          fileName: current.fileName,
          fileUrl: current.fileUrl,
          cloudinaryPublicId: current.cloudinaryPublicId,
          fileSize: current.fileSize,
          rawText: current.rawText,
          parsedData: current.parsedData,
          parseStatus: ParseStatus.PROCESSING,
          parserVersion: current.parserVersion,
          isActive: current.isActive,
          createdAt: current.createdAt!,
          updatedAt: new Date(),
        }),
      );
      await request(app.getHttpServer())
        .put(`/api/cvs/${cvPublicId}/file`)
        .set(authHeader())
        .send({ fileName: 'v3.pdf', cloudinaryPublicId: newFileId })
        .expect(409);
      await request(app.getHttpServer())
        .delete(`/api/cvs/${cvPublicId}`)
        .set(authHeader())
        .expect(409);

      // Restore to PENDING -> DELETE succeeds and subsequent GET returns 404
      repo.cvs.set(cvPublicId, current);
      const deleteRes = await request(app.getHttpServer())
        .delete(`/api/cvs/${cvPublicId}`)
        .set(authHeader())
        .expect(200);
      expect((deleteRes.body as SuccessEnvelope<null>).data).toBeNull();
      expect(storage.deletedIds).toContain(newFileId);

      await request(app.getHttpServer())
        .get(`/api/cvs/${cvPublicId}`)
        .set(authHeader())
        .expect(404);
    });
  });

  describe('GET /api/cvs/:id/file-url', () => {
    it('returns a short-lived signed view link for owner, blocks foreign/missing/invalid UUID, and hides storage errors', async () => {
      const { cvPublicId, cloudinaryPublicId } =
        await createUploadedCv('viewable.pdf');

      // Happy path -> 200 OK with signed URL
      const okRes = await request(app.getHttpServer())
        .get(`/api/cvs/${cvPublicId}/file-url`)
        .set(authHeader())
        .expect(200);
      const okBody = okRes.body as SuccessEnvelope<{ url: string }>;
      expect(okBody.message).toBe('File link created');
      expect(okBody.data.url).toContain('image/download');
      expect(okBody.data.url).toContain(encodeURIComponent(cloudinaryPublicId));

      // Invalid UUID -> 400
      await request(app.getHttpServer())
        .get('/api/cvs/not-a-uuid/file-url')
        .set(authHeader())
        .expect(400);

      // Foreign user -> 404 and must NOT sign a view link
      const signedCountBeforeForeign = storage.signedViewIds.length;
      await request(app.getHttpServer())
        .get(`/api/cvs/${cvPublicId}/file-url`)
        .set(authHeader(otherUserToken))
        .expect(404);
      expect(storage.signedViewIds).toHaveLength(signedCountBeforeForeign);

      // Unauthenticated -> 401
      await request(app.getHttpServer())
        .get(`/api/cvs/${cvPublicId}/file-url`)
        .expect(401);

      // Storage signing error -> 500 without leaking secret details
      storage.failNextViewUrl = true;
      const errRes = await request(app.getHttpServer())
        .get(`/api/cvs/${cvPublicId}/file-url`)
        .set(authHeader())
        .expect(500);
      expect(JSON.stringify(errRes.body)).not.toContain('secret');
    });
  });
});
