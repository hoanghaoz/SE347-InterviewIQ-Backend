jest.mock('pg-boss', () => ({
  __esModule: true,
  PgBoss: jest.fn(),
  default: jest.fn(),
}));

import { randomUUID } from 'node:crypto';
import * as http from 'node:http';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { err, ok, type Result } from 'neverthrow';
import type { Job } from 'pg-boss';
import request from 'supertest';
import type { App } from 'supertest/types';
import { SessionStatus } from '../generated/prisma/enums';
import { AuthController } from '../src/modules/authentication/api/auth.controller';
import { IAuthService } from '../src/modules/authentication/application/interfaces/auth.service.interface';
import { AuthService } from '../src/modules/authentication/application/services/auth.service';
import { IAccessTokenIssuer } from '../src/modules/authentication/domain/repositories/access-token-issuer.interface';
import { IEmailOtpStore } from '../src/modules/authentication/domain/repositories/email-otp-store.interface';
import { IEmailSender } from '../src/modules/authentication/domain/repositories/email-sender.interface';
import { IPasswordHasher } from '../src/modules/authentication/domain/repositories/password-hasher.interface';
import { IPasswordResetOtpStore } from '../src/modules/authentication/domain/repositories/password-reset-otp-store.interface';
import { IPasswordResetTokenStore } from '../src/modules/authentication/domain/repositories/password-reset-token-store.interface';
import { IPendingRegistrationStore } from '../src/modules/authentication/domain/repositories/pending-registration-store.interface';
import {
  CreateRefreshTokenData,
  IRefreshTokenRepository,
  RefreshTokenAlreadyRevokedError,
  RefreshTokenRecord,
} from '../src/modules/authentication/domain/repositories/refresh-token.repo.interface';
import { ITokenHasher } from '../src/modules/authentication/domain/repositories/token-hasher.interface';
import { BcryptPasswordHasher } from '../src/modules/authentication/infrastructure/bcrypt-password-hasher';
import { JwtAccessTokenIssuer } from '../src/modules/authentication/infrastructure/jwt-access-token-issuer';
import { RedisEmailOtpStore } from '../src/modules/authentication/infrastructure/redis-email-otp-store';
import { RedisPasswordResetOtpStore } from '../src/modules/authentication/infrastructure/redis-password-reset-otp-store';
import { RedisPasswordResetTokenStore } from '../src/modules/authentication/infrastructure/redis-password-reset-token-store';
import { RedisPendingRegistrationStore } from '../src/modules/authentication/infrastructure/redis-pending-registration-store';
import { Sha256TokenHasher } from '../src/modules/authentication/infrastructure/sha256-token-hasher';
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
import { Cv } from '../src/modules/cv/domain/entities/cv.entity';
import { ParseStatus } from '../src/modules/cv/domain/enums/cv.enum';
import {
  CvFileAlreadySavedError,
  CvLimitReachedError,
  ICvManagementRepository,
  StartParseOutcome,
} from '../src/modules/cv/domain/repositories/cv-management.repo.interface';
import {
  AuthorizeUserCvResult,
  CvSnapshot,
  ICvRepository,
} from '../src/modules/cv/domain/repositories/cv.repo.interface';
import { LlmCvParser } from '../src/modules/cv/infrastructure/llm-cv-parser';
import { InterviewHistoryController } from '../src/modules/interview-history/api/interview-history.controller';
import { IHistoryInsightService } from '../src/modules/interview-history/application/interfaces/history-insight.service.interface';
import { IInterviewHistoryService } from '../src/modules/interview-history/application/interfaces/interview-history.service.interface';
import { IInterviewStatsService } from '../src/modules/interview-history/application/interfaces/interview-stats.service.interface';
import { InterviewHistoryService } from '../src/modules/interview-history/application/services/interview-history.service';
import { InterviewStatsService } from '../src/modules/interview-history/application/services/interview-stats.service';
import {
  IInterviewHistoryRepository,
  InterviewHistoryDetailData,
  InterviewHistoryPage,
} from '../src/modules/interview-history/domain/repositories/interview-history.repo.interface';
import {
  IInterviewStatsRepository,
  InterviewStatsData,
} from '../src/modules/interview-history/domain/repositories/interview-stats.repo.interface';
import { InterviewAnswerController } from '../src/modules/interview/api/interview-answer.controller';
import { InterviewController } from '../src/modules/interview/api/interview.controller';
import { IInterviewAnswerService } from '../src/modules/interview/application/interfaces/interview-answer.service.interface';
import {
  IInterviewVideoStorage,
  InterviewVideoSignedUpload,
  UploadedInterviewVideo,
} from '../src/modules/interview/application/interfaces/interview-video-storage.interface';
import { IInterviewService } from '../src/modules/interview/application/interfaces/interview.service.interface';
import { InterviewAnswerService } from '../src/modules/interview/application/services/interview-answer.service';
import { InterviewService } from '../src/modules/interview/application/services/interview.service';
import { Interview } from '../src/modules/interview/domain/entities/interview.entity';
import { DELETABLE_SESSION_STATUSES } from '../src/modules/interview/domain/constants/interview-session.constants';
import { CommonSessionStatus } from '../src/modules/interview/domain/enums/interview-enum';
import { InterviewDeleteConflictError } from '../src/modules/interview/domain/errors/interview-domain.error';
import {
  AuthorizedInterviewQuestion,
  IInterviewAnswerRepository,
  SavedInterviewAnswer,
  SaveInterviewAnswerData,
} from '../src/modules/interview/domain/repositories/interview-answer.repo.interface';
import {
  IInterviewRepository,
  InterviewSessionAuthorizeResult,
  InterviewSessionData,
  SubmitInterviewSessionData,
} from '../src/modules/interview/domain/repositories/interview.repo.interface';
import type { AnswerEmotionSummary } from '../src/modules/interview/domain/types/answer-emotion-summary.type';
import { QuestionGenerationController } from '../src/modules/question-generation/api/question-generation.controller';
import { IQuestionGenerationService } from '../src/modules/question-generation/application/interfaces/question-generation.service.interface';
import { IQuestionGenerator } from '../src/modules/question-generation/application/interfaces/question-generator.interface';
import { QuestionGenerationService } from '../src/modules/question-generation/application/services/question-generation.service';
import {
  QuestionDifficulty,
  QuestionDomain,
} from '../src/modules/question-generation/domain/enums/question.enum';
import {
  QuestionNotInSessionError,
  QuestionSetLockedError,
} from '../src/modules/question-generation/domain/errors/question-generation.error';
import {
  GeneratedQuestion,
  GenerationContext,
  IQuestionGenerationRepository,
  QuestionReplacement,
  SessionQuestions,
  StoredQuestion,
} from '../src/modules/question-generation/domain/repositories/question-generation.repo.interface';
import { LlmQuestionGenerator } from '../src/modules/question-generation/infrastructure/llm-question-generator';
import { ScoringController } from '../src/modules/scoring/api/scoring.controller';
import { ScoringJobData } from '../src/modules/scoring/application/dtos/scoring.request.dto';
import { IScoringEventBus } from '../src/modules/scoring/application/interfaces/scoring-event.interface';
import { IScoringLlmProvider } from '../src/modules/scoring/application/interfaces/scoring-llm.interface';
import { IScoringQueue } from '../src/modules/scoring/application/interfaces/scoring.queue.interface';
import { IScoringService } from '../src/modules/scoring/application/interfaces/scoring.service.interface';
import { ScoringService } from '../src/modules/scoring/application/services/scoring.service';
import {
  InterviewSummary,
  Score,
  ScoringResult,
} from '../src/modules/scoring/domain/entities/scoring-job.entity';
import {
  IScoringRepository,
  SessionOwnerInfo,
  SessionScoringContext,
} from '../src/modules/scoring/domain/repositories/scoring.repo.interface';
import { normalizeEmotionSummary } from '../src/modules/scoring/domain/types/emotion-summary.type';
import { ScoringLlmAdapter } from '../src/modules/scoring/infrastructure/adapters/scoring-llm.adapter';
import { ScoringEventBusService } from '../src/modules/scoring/infrastructure/events/scoring-event-bus.service';
import { PG_BOSS_TOKEN } from '../src/modules/scoring/infrastructure/queue/pg-boss.provider';
import { ScoringQueueService } from '../src/modules/scoring/infrastructure/queue/scoring-queue.service';
import { ScoringWorkerService } from '../src/modules/scoring/infrastructure/queue/scoring-worker.service';
import { IUserRepository } from '../src/modules/user/domain/repositories/user.repo.interface';
import { AllExceptionsFilter } from '../src/shared/common/exceptions.filter';
import { JwtAuthGuard } from '../src/shared/common/jwt.guard';
import { PageResult, PaginationRequest } from '../src/shared/common/pagination';
import { createValidationPipe } from '../src/shared/common/validation-pipe.factory';
import { RolesGuard } from '../src/shared/decorators/roles.guard';
import { RedisService } from '../src/shared/infrastructure/redis/redis.service';
import { ILlmProvider } from '../src/shared/llm/llm.provider';
import type { LlmJsonRequest } from '../src/shared/llm/llm.types';
import { InMemoryUserRepository } from './support/in-memory-user.repository';

const JWT_SECRET = 'system-workflow-e2e-secret';

const testConfig: Record<string, string> = {
  JWT_SECRET,
  JWT_ACCESS_EXPIRES_IN: '900',
  JWT_REFRESH_EXPIRES_IN: '604800',
  SCORING_WORKER_PACING_MS: '0',
  SCORING_JOB_RETRY_LIMIT: '3',
};

class InMemoryRedis {
  readonly store = new Map<string, string>();
  readonly ttls = new Map<string, number>();

  reset(): void {
    this.store.clear();
    this.ttls.clear();
  }

  get(key: string): Promise<string | null> {
    return Promise.resolve(this.store.get(key) ?? null);
  }
  set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    this.store.set(key, value);
    if (ttlSeconds) this.ttls.set(key, ttlSeconds);
    else this.ttls.delete(key);
    return Promise.resolve();
  }
  del(key: string): Promise<void> {
    this.store.delete(key);
    this.ttls.delete(key);
    return Promise.resolve();
  }
  ttl(key: string): Promise<number> {
    if (!this.store.has(key)) return Promise.resolve(-2);
    return Promise.resolve(this.ttls.get(key) ?? -1);
  }
  incrementWithTtl(key: string): Promise<number> {
    const next = Number(this.store.get(key) ?? '0') + 1;
    this.store.set(key, String(next));
    return Promise.resolve(next);
  }
}

class InMemoryRefreshTokenRepository implements IRefreshTokenRepository {
  private readonly tokens: Array<
    CreateRefreshTokenData & { id: number; revokedAt: Date | null }
  > = [];

  reset(): void {
    this.tokens.length = 0;
  }

  createRefreshToken(
    data: CreateRefreshTokenData,
  ): Promise<Result<void, Error>> {
    this.tokens.push({ ...data, id: this.tokens.length + 1, revokedAt: null });
    return Promise.resolve(ok(undefined));
  }

  getRefreshTokenByHash(
    tokenHash: string,
  ): Promise<Result<RefreshTokenRecord | null, Error>> {
    const found = this.tokens.find((t) => t.tokenHash === tokenHash);
    if (!found) return Promise.resolve(ok(null));
    return Promise.resolve(
      ok({
        id: found.id,
        userId: found.userId,
        expiresAt: found.expiresAt,
        revokedAt: found.revokedAt,
      }),
    );
  }

  rotateRefreshToken(
    oldTokenId: number,
    newToken: CreateRefreshTokenData,
  ): Promise<Result<void, Error>> {
    const found = this.tokens.find(
      (t) => t.id === oldTokenId && t.revokedAt === null,
    );
    if (!found)
      return Promise.resolve(err(new RefreshTokenAlreadyRevokedError()));
    found.revokedAt = new Date();
    this.tokens.push({
      ...newToken,
      id: this.tokens.length + 1,
      revokedAt: null,
    });
    return Promise.resolve(ok(undefined));
  }

  revokeAllRefreshTokensForUser(userId: number): Promise<Result<void, Error>> {
    for (const token of this.tokens) {
      if (token.userId === userId && token.revokedAt === null) {
        token.revokedAt = new Date();
      }
    }
    return Promise.resolve(ok(undefined));
  }

  revokeRefreshTokenByHash(tokenHash: string): Promise<Result<void, Error>> {
    for (const token of this.tokens) {
      if (token.tokenHash === tokenHash && token.revokedAt === null) {
        token.revokedAt = new Date();
      }
    }
    return Promise.resolve(ok(undefined));
  }
}

class CapturingEmailSender implements IEmailSender {
  readonly otps = new Map<string, string>();

  reset(): void {
    this.otps.clear();
  }

  sendOtp(to: string, otp: string): Promise<Result<void, Error>> {
    this.otps.set(to, otp);
    return Promise.resolve(ok(undefined));
  }

  sendPasswordResetOtp(to: string, otp: string): Promise<Result<void, Error>> {
    this.otps.set(to, otp);
    return Promise.resolve(ok(undefined));
  }
}

type StoredAnswerRecord = {
  publicId: string;
  videoUrl: string;
  transcript: string;
  durationSeconds: number;
  emotionSummary: AnswerEmotionSummary | null;
  createdAt: Date;
  updatedAt: Date;
};

type StoredSessionRecord = {
  id: number;
  publicId: string;
  userId: number;
  ownerPublicId: string;
  cvId: number | null;
  cvPublicId: string | null;
  cvSnapshot: CvSnapshot | null;
  title: string;
  jobDescription: string | null;
  status: CommonSessionStatus;
  totalQuestions: number;
  durationSeconds: number | null;
  startedAt: Date | null;
  submittedAt: Date | null;
  completedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  questions: StoredQuestion[];
  answers: Map<string, StoredAnswerRecord>;
  score: Score | null;
  summary: InterviewSummary | null;
};

class InMemoryPlatformStore
  implements
    ICvManagementRepository,
    ICvRepository,
    IInterviewRepository,
    IQuestionGenerationRepository,
    IInterviewAnswerRepository,
    IScoringRepository,
    IInterviewHistoryRepository,
    IInterviewStatsRepository
{
  readonly cvs = new Map<string, Cv>();
  readonly sessions = new Map<string, StoredSessionRecord>();
  private nextCvId = 1;
  private nextSessionId = 1;
  private nextScoreId = 1;

  constructor(private readonly userRepo: InMemoryUserRepository) {}

  reset(): void {
    this.cvs.clear();
    this.sessions.clear();
    this.nextCvId = 1;
    this.nextSessionId = 1;
    this.nextScoreId = 1;
  }

  private findUser(userPublicId: string) {
    return [...this.userRepo.users.values()].find(
      (u) => u.publicId === userPublicId,
    );
  }

  private findCvById(cvId: number | null): Cv | undefined {
    if (cvId === null) return undefined;
    return [...this.cvs.values()].find((cv) => cv.id === cvId);
  }

  // --- ICvManagementRepository & ICvRepository ---
  getUserIdByPublicId(
    userPublicId: string,
  ): Promise<Result<number | null, Error>> {
    return Promise.resolve(ok(this.findUser(userPublicId)?.id ?? null));
  }

  createCv(cv: Cv, maxCvsPerUser: number): Promise<Result<Cv, Error>> {
    if (
      [...this.cvs.values()].some(
        (c) => c.cloudinaryPublicId === cv.cloudinaryPublicId,
      )
    ) {
      return Promise.resolve(err(new CvFileAlreadySavedError()));
    }
    const count = [...this.cvs.values()].filter(
      (c) => c.userId === cv.userId,
    ).length;
    if (count >= maxCvsPerUser) {
      return Promise.resolve(err(new CvLimitReachedError()));
    }
    const now = new Date();
    const saved = Cv.getCv({
      id: this.nextCvId++,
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
    const user = this.findUser(userPublicId);
    if (!user) return Promise.resolve(ok([]));
    return Promise.resolve(
      ok([...this.cvs.values()].filter((c) => c.userId === user.id)),
    );
  }

  getCvByPublicId(
    userPublicId: string,
    cvPublicId: string,
  ): Promise<Result<Cv | null, Error>> {
    const user = this.findUser(userPublicId);
    const cv = this.cvs.get(cvPublicId);
    if (!user || !cv || cv.userId !== user.id) return Promise.resolve(ok(null));
    return Promise.resolve(ok(cv));
  }

  tryStartParse(
    userPublicId: string,
    cvPublicId: string,
    staleBefore: Date,
  ): Promise<Result<StartParseOutcome, Error>> {
    const user = this.findUser(userPublicId);
    const cv = this.cvs.get(cvPublicId);
    if (!user || !cv || cv.userId !== user.id) {
      return Promise.resolve(ok({ status: 'not_found' }));
    }
    if (
      cv.parseStatus === ParseStatus.COMPLETED ||
      cv.isBeingParsed(staleBefore)
    ) {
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

  replaceFile(cv: Cv): Promise<Result<Cv | null, Error>> {
    return this.saveParseResult(cv);
  }

  deleteCv(
    userPublicId: string,
    cvPublicId: string,
  ): Promise<Result<void, Error>> {
    const user = this.findUser(userPublicId);
    const cv = this.cvs.get(cvPublicId);
    if (user && cv && cv.userId === user.id) {
      this.cvs.delete(cvPublicId);
      // Match PostgreSQL ON DELETE SET NULL on interview_sessions.cv_id
      for (const session of this.sessions.values()) {
        if (session.cvId === cv.id) {
          session.cvId = null;
          session.cvPublicId = null;
        }
      }
    }
    return Promise.resolve(ok(undefined));
  }

  authorizeUserCv(
    userPublicId: string,
    cvPublicId: string,
  ): Promise<Result<AuthorizeUserCvResult | null, Error>> {
    const user = this.findUser(userPublicId);
    const cv = this.cvs.get(cvPublicId);
    if (!user || !cv || cv.userId !== user.id) {
      return Promise.resolve(ok(null));
    }
    return Promise.resolve(
      ok({
        cvId: cv.id!,
        userId: user.id,
        snapshot: {
          sourceCvPublicId: cv.publicId!,
          fileName: cv.fileName,
          fileUrl: cv.fileUrl,
          fileSize: cv.fileSize,
          rawText: cv.rawText,
          parsedData: cv.parsedData,
          parserVersion: cv.parserVersion,
        },
      }),
    );
  }

  // --- IInterviewRepository ---
  createInterviewSession(
    newSession: Interview,
  ): Promise<Result<string, Error>> {
    const owner = [...this.userRepo.users.values()].find(
      (u) => u.id === newSession.userId,
    );
    const cv = this.findCvById(newSession.cvId ?? null);
    const publicId = randomUUID();
    this.sessions.set(publicId, {
      id: this.nextSessionId++,
      publicId,
      userId: newSession.userId,
      ownerPublicId: owner!.publicId,
      cvId: newSession.cvId ?? null,
      cvPublicId: cv?.publicId ?? null,
      cvSnapshot: null,
      title: newSession.title,
      jobDescription: newSession.jobDescription ?? null,
      status: CommonSessionStatus.CREATED,
      totalQuestions: 0,
      durationSeconds: null,
      startedAt: null,
      submittedAt: null,
      completedAt: null,
      deletedAt: null,
      createdAt: new Date(),
      questions: [],
      answers: new Map(),
      score: null,
      summary: null,
    });
    return Promise.resolve(ok(publicId));
  }

  authorizeInterviewSession(
    sessionPublicId: string,
    userPublicId: string,
  ): Promise<Result<InterviewSessionAuthorizeResult | null, Error>> {
    const session = this.sessions.get(sessionPublicId);
    if (
      !session ||
      session.deletedAt !== null ||
      session.ownerPublicId !== userPublicId
    ) {
      return Promise.resolve(ok(null));
    }
    return Promise.resolve(
      ok({
        sessionId: session.id,
        userId: session.userId,
        cvId: session.cvId,
        status: session.status,
      }),
    );
  }

  startInterviewSession(
    userId: number,
    sessionId: number,
    startedAt: Date,
  ): Promise<Result<undefined, Error>> {
    const session = [...this.sessions.values()].find(
      (s) => s.id === sessionId && s.userId === userId,
    );
    if (!session) return Promise.resolve(err(new Error('Session not found')));
    session.status = CommonSessionStatus.IN_PROGRESS;
    session.startedAt = startedAt;
    return Promise.resolve(ok(undefined));
  }

  cancelStaleInProgressSessions(
    startedBefore: Date,
  ): Promise<Result<number, Error>> {
    let cancelled = 0;
    for (const session of this.sessions.values()) {
      if (
        session.status === CommonSessionStatus.IN_PROGRESS &&
        session.startedAt &&
        session.startedAt < startedBefore
      ) {
        session.status = CommonSessionStatus.CANCELLED;
        cancelled += 1;
      }
    }
    return Promise.resolve(ok(cancelled));
  }

  submitInterviewSession(
    sessionPublicId: string,
    data: SubmitInterviewSessionData,
  ): Promise<Result<undefined, Error>> {
    const session = this.sessions.get(sessionPublicId);
    if (!session) return Promise.resolve(err(new Error('Session not found')));
    session.status = CommonSessionStatus.SUBMITTED;
    session.cvSnapshot = data.cvSnapshot;
    session.totalQuestions = data.totalQuestions;
    session.durationSeconds = data.durationSeconds;
    session.submittedAt = data.submittedAt;
    return Promise.resolve(ok(undefined));
  }

  getInterviewSessions(
    userPublicId: string,
    pagination: PaginationRequest,
  ): Promise<Result<PageResult<InterviewSessionData>, Error>> {
    const list = [...this.sessions.values()]
      .filter((s) => s.ownerPublicId === userPublicId && s.deletedAt === null)
      .map((s) => ({
        sessionPublicId: s.publicId,
        title: s.title,
        cvPublicId: s.cvPublicId,
        status: s.status,
        totalQuestion: s.totalQuestions,
        jobDescription: s.jobDescription,
        createdAt: s.createdAt,
      }));
    return Promise.resolve(
      ok({
        items: list,
        pageNumber: pagination.pageNumber,
        pageSize: pagination.pageSize,
        totalPages: Math.max(1, Math.ceil(list.length / pagination.pageSize)),
      }),
    );
  }

  // --- IQuestionGenerationRepository ---
  getGenerationContext(
    sessionPublicId: string,
    userPublicId: string,
  ): Promise<Result<GenerationContext | null, Error>> {
    const session = this.sessions.get(sessionPublicId);
    if (
      !session ||
      session.deletedAt !== null ||
      session.ownerPublicId !== userPublicId
    ) {
      return Promise.resolve(ok(null));
    }
    const cv = this.findCvById(session.cvId);
    return Promise.resolve(
      ok({
        sessionId: session.id,
        status: session.status,
        jobDescription: session.jobDescription,
        parsedData: session.cvSnapshot?.parsedData ?? cv?.parsedData ?? null,
      }),
    );
  }

  replaceQuestions(
    sessionId: number,
    questions: GeneratedQuestion[],
  ): Promise<Result<StoredQuestion[], Error>> {
    const session = [...this.sessions.values()].find((s) => s.id === sessionId);
    if (session?.status !== CommonSessionStatus.CREATED) {
      return Promise.resolve(err(new QuestionSetLockedError()));
    }
    session.questions = questions.map((q) => ({
      ...q,
      publicId: randomUUID(),
    }));
    session.totalQuestions = session.questions.length;
    return Promise.resolve(ok(session.questions));
  }

  replaceQuestion(
    sessionId: number,
    questionPublicId: string,
    replacement: QuestionReplacement,
  ): Promise<Result<StoredQuestion[], Error>> {
    const session = [...this.sessions.values()].find((s) => s.id === sessionId);
    if (session?.status !== CommonSessionStatus.CREATED) {
      return Promise.resolve(err(new QuestionSetLockedError()));
    }
    const index = session.questions.findIndex(
      (q) => q.publicId === questionPublicId,
    );
    if (index === -1) {
      return Promise.resolve(err(new QuestionNotInSessionError()));
    }
    session.questions[index] = { ...session.questions[index], ...replacement };
    return Promise.resolve(ok(session.questions));
  }

  getSessionQuestions(
    sessionPublicId: string,
    userPublicId: string,
  ): Promise<Result<SessionQuestions | null, Error>> {
    const session = this.sessions.get(sessionPublicId);
    if (
      !session ||
      session.deletedAt !== null ||
      session.ownerPublicId !== userPublicId
    ) {
      return Promise.resolve(ok(null));
    }
    return Promise.resolve(
      ok({ sessionPublicId, questions: session.questions }),
    );
  }

  // --- IInterviewAnswerRepository ---
  getQuestionForUser(
    userPublicId: string,
    sessionPublicId: string,
    questionPublicId: string,
  ): Promise<Result<AuthorizedInterviewQuestion | null, Error>> {
    const session = this.sessions.get(sessionPublicId);
    if (
      !session ||
      session.deletedAt !== null ||
      session.ownerPublicId !== userPublicId
    ) {
      return Promise.resolve(ok(null));
    }
    const exists = session.questions.some(
      (q) => q.publicId === questionPublicId,
    );
    if (!exists) return Promise.resolve(ok(null));
    return Promise.resolve(ok({ status: session.status }));
  }

  saveAnswer(
    data: SaveInterviewAnswerData,
  ): Promise<Result<SavedInterviewAnswer, Error>> {
    const session = this.sessions.get(data.sessionPublicId);
    if (!session || session.ownerPublicId !== data.userPublicId) {
      return Promise.resolve(err(new Error('Session not found')));
    }
    const now = new Date();
    const record: StoredAnswerRecord = {
      publicId: randomUUID(),
      videoUrl: data.videoUrl,
      transcript: data.transcript,
      durationSeconds: data.durationSeconds,
      emotionSummary: data.emotionSummary,
      createdAt: now,
      updatedAt: now,
    };
    session.answers.set(data.questionPublicId, record);
    return Promise.resolve(
      ok({
        publicId: record.publicId,
        videoUrl: record.videoUrl,
        transcript: record.transcript,
        durationSeconds: record.durationSeconds,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
      }),
    );
  }

  // --- IScoringRepository ---
  findSessionForScoring(
    sessionPublicId: string,
  ): Promise<Result<SessionScoringContext | null, Error>> {
    const session = this.sessions.get(sessionPublicId);
    if (!session || session.deletedAt !== null)
      return Promise.resolve(ok(null));
    const cv = this.findCvById(session.cvId);
    return Promise.resolve(
      ok({
        id: session.id,
        publicId: session.publicId,
        userId: session.userId,
        status: session.status,
        title: session.title,
        jobDescription: session.jobDescription,
        cvParsedData: session.cvSnapshot?.parsedData ?? cv?.parsedData ?? null,
        questions: session.questions.map((q) => {
          const ans = session.answers.get(q.publicId);
          return {
            id: q.orderIndex,
            content: q.content,
            orderIndex: q.orderIndex,
            domain: q.domain,
            difficulty: q.difficulty,
            answer: ans
              ? {
                  transcript: ans.transcript,
                  emotionSummary: ans.emotionSummary,
                  durationSeconds: ans.durationSeconds,
                }
              : null,
          };
        }),
      }),
    );
  }

  updateSessionStatus(
    sessionId: number,
    status: SessionStatus,
  ): Promise<Result<void, Error>> {
    const session = [...this.sessions.values()].find((s) => s.id === sessionId);
    if (session) {
      session.status = status as unknown as CommonSessionStatus;
    }
    return Promise.resolve(ok(undefined));
  }

  saveScoringResult(
    sessionId: number,
    score: Score,
    summary: InterviewSummary,
  ): Promise<Result<void, Error>> {
    const session = [...this.sessions.values()].find((s) => s.id === sessionId);
    if (!session) return Promise.resolve(err(new Error('Session not found')));
    const scoreId = this.nextScoreId++;
    session.score = Score.getScore({
      id: scoreId,
      publicId: randomUUID(),
      sessionId,
      contentScore: score.contentScore,
      relevanceScore: score.relevanceScore,
      confidenceScore: score.confidenceScore,
      overallScore: score.overallScore,
      scoredAt: score.scoredAt,
      createdAt: score.scoredAt,
    });
    session.summary = InterviewSummary.getSummary({
      id: scoreId,
      publicId: randomUUID(),
      sessionId,
      overallFeedback: summary.overallFeedback,
      strengths: summary.strengths,
      improvements: summary.improvements,
      scoringModel: summary.scoringModel,
      promptVersion: summary.promptVersion,
      generatedAt: summary.generatedAt,
      createdAt: summary.generatedAt,
    });
    session.status = CommonSessionStatus.COMPLETED;
    session.completedAt = new Date();
    return Promise.resolve(ok(undefined));
  }

  markSessionFailed(sessionId: number): Promise<Result<void, Error>> {
    const session = [...this.sessions.values()].find((s) => s.id === sessionId);
    if (session) session.status = CommonSessionStatus.FAILED;
    return Promise.resolve(ok(undefined));
  }

  findSessionResult(
    sessionPublicId: string,
  ): Promise<Result<ScoringResult | null, Error>> {
    const session = this.sessions.get(sessionPublicId);
    if (
      !session ||
      session.deletedAt !== null ||
      !session.score ||
      !session.summary
    ) {
      return Promise.resolve(ok(null));
    }
    const timeline = session.questions.map((q) => {
      const ans = session.answers.get(q.publicId);
      return {
        questionPublicId: q.publicId,
        orderIndex: q.orderIndex,
        domain: q.domain,
        difficulty: q.difficulty,
        durationSeconds: ans?.durationSeconds ?? null,
        emotionSummary: normalizeEmotionSummary(ans?.emotionSummary),
      };
    });
    return Promise.resolve(
      ok(
        new ScoringResult(
          session.score,
          session.summary,
          sessionPublicId,
          timeline,
        ),
      ),
    );
  }

  getSessionOwnerUserId(
    sessionPublicId: string,
  ): Promise<Result<SessionOwnerInfo | null, Error>> {
    const session = this.sessions.get(sessionPublicId);
    if (!session || session.deletedAt !== null)
      return Promise.resolve(ok(null));
    return Promise.resolve(
      ok({
        userId: session.userId,
        ownerPublicId: session.ownerPublicId,
        sessionStatus: session.status,
      }),
    );
  }

  // --- IInterviewHistoryRepository & IInterviewStatsRepository ---
  getInterviewHistory(
    userPublicId: string,
  ): Promise<Result<InterviewHistoryPage, Error>> {
    const items = [...this.sessions.values()]
      .filter((s) => s.ownerPublicId === userPublicId && s.deletedAt === null)
      .map((s) => ({
        sessionPublicId: s.publicId,
        title: s.title,
        status: s.status,
        totalQuestions: s.totalQuestions,
        durationSeconds: s.durationSeconds,
        overallScore: s.score?.overallScore ?? null,
        cheatEventCount: 0,
        startedAt: s.startedAt,
        completedAt: s.completedAt,
        createdAt: s.createdAt,
      }));
    return Promise.resolve(ok({ items, totalItems: items.length }));
  }

  getInterviewDetail(
    userPublicId: string,
    sessionPublicId: string,
  ): Promise<Result<InterviewHistoryDetailData | null, Error>> {
    const session = this.sessions.get(sessionPublicId);
    if (
      !session ||
      session.deletedAt !== null ||
      session.ownerPublicId !== userPublicId
    ) {
      return Promise.resolve(ok(null));
    }
    const cv = this.findCvById(session.cvId);
    return Promise.resolve(
      ok({
        sessionPublicId: session.publicId,
        title: session.title,
        jobDescription: session.jobDescription,
        status: session.status,
        totalQuestions: session.totalQuestions,
        durationSeconds: session.durationSeconds,
        startedAt: session.startedAt,
        submittedAt: session.submittedAt,
        completedAt: session.completedAt,
        createdAt: session.createdAt,
        cv: cv ? { cvPublicId: cv.publicId!, fileName: cv.fileName } : null,
        cheatLogs: [],
        questions: session.questions.map((q) => {
          const ans = session.answers.get(q.publicId);
          return {
            questionPublicId: q.publicId,
            orderIndex: q.orderIndex,
            content: q.content,
            domain: q.domain,
            difficulty: q.difficulty,
            answer: ans
              ? {
                  videoUrl: ans.videoUrl,
                  durationSeconds: ans.durationSeconds,
                  transcript: ans.transcript,
                }
              : null,
          };
        }),
        score: session.score
          ? {
              contentScore: session.score.contentScore,
              relevanceScore: session.score.relevanceScore,
              confidenceScore: session.score.confidenceScore,
              overallScore: session.score.overallScore,
              scoredAt: session.score.scoredAt,
            }
          : null,
        summary: session.summary
          ? {
              overallFeedback: session.summary.overallFeedback,
              strengths: session.summary.strengths,
              improvements: session.summary.improvements,
            }
          : null,
      }),
    );
  }

  deleteInterview(
    userPublicId: string,
    sessionPublicId: string,
    deletedAt: Date,
  ): Promise<Result<boolean, Error>> {
    const session = this.sessions.get(sessionPublicId);
    if (
      !session ||
      session.deletedAt !== null ||
      session.ownerPublicId !== userPublicId
    ) {
      return Promise.resolve(ok(false));
    }
    if (!DELETABLE_SESSION_STATUSES.includes(session.status)) {
      return Promise.resolve(err(new InterviewDeleteConflictError()));
    }
    session.deletedAt = deletedAt;
    return Promise.resolve(ok(true));
  }

  getInterviewStats(
    userPublicId: string,
    _filter: unknown,
    recentLimit: number,
  ): Promise<Result<InterviewStatsData, Error>> {
    const completed = [...this.sessions.values()].filter(
      (s) =>
        s.ownerPublicId === userPublicId &&
        s.deletedAt === null &&
        s.status === CommonSessionStatus.COMPLETED &&
        s.score !== null,
    );
    if (completed.length === 0) {
      return Promise.resolve(
        ok({
          completedSessions: 0,
          answeredQuestions: 0,
          averages: null,
          best: null,
          recent: [],
        }),
      );
    }
    const answeredQuestions = completed.reduce(
      (total, s) =>
        total +
        [...s.answers.values()].filter((a) => a.transcript.trim().length > 0)
          .length,
      0,
    );
    const avg = (pick: (score: Score) => number) =>
      completed.reduce((sum, s) => sum + pick(s.score!), 0) / completed.length;
    const recent = completed.slice(0, recentLimit).map((s) => ({
      sessionPublicId: s.publicId,
      title: s.title,
      createdAt: s.createdAt,
      contentScore: s.score!.contentScore,
      relevanceScore: s.score!.relevanceScore,
      confidenceScore: s.score!.confidenceScore,
      overallScore: s.score!.overallScore,
    }));
    return Promise.resolve(
      ok({
        completedSessions: completed.length,
        answeredQuestions,
        averages: {
          contentScore: avg((s) => s.contentScore),
          relevanceScore: avg((s) => s.relevanceScore),
          confidenceScore: avg((s) => s.confidenceScore),
          overallScore: avg((s) => s.overallScore),
        },
        best: recent[0],
        recent,
      }),
    );
  }
}

class InMemoryPgBoss {
  readonly jobs = new Map<
    string,
    {
      id: string;
      data: ScoringJobData;
      state: string;
      createdOn: Date;
      completedOn: Date | null;
    }
  >();

  reset(): void {
    this.jobs.clear();
  }

  createQueue = jest.fn().mockResolvedValue(undefined);
  work = jest.fn().mockResolvedValue('worker-id');
  getQueueStats = jest.fn().mockResolvedValue([]);

  send = jest.fn((_queue: string, data: ScoringJobData): Promise<string> => {
    const id = randomUUID();
    this.jobs.set(id, {
      id,
      data,
      state: 'created',
      createdOn: new Date(),
      completedOn: null,
    });
    return Promise.resolve(id);
  });

  getJobById = jest.fn((_queue: string, jobId: string) => {
    return Promise.resolve(this.jobs.get(jobId) ?? null);
  });

  markCompleted(jobId: string): void {
    const job = this.jobs.get(jobId);
    if (job) {
      job.state = 'completed';
      job.completedOn = new Date();
    }
  }
}

class FakeCvFileStorage implements ICvFileStorage {
  readonly files = new Map<string, CvStoredFile>();

  reset(): void {
    this.files.clear();
  }

  putPdf(cloudinaryPublicId: string): void {
    this.files.set(cloudinaryPublicId, {
      url: `https://res.cloudinary.com/demo/image/upload/v1/${cloudinaryPublicId}.pdf`,
      bytes: 2048,
      format: 'pdf',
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
      signature: 'fake-sig',
      cloudinaryPublicId,
      allowedFormats: 'pdf',
    });
  }

  getFile(
    cloudinaryPublicId: string,
  ): Promise<Result<CvStoredFile | null, Error>> {
    return Promise.resolve(ok(this.files.get(cloudinaryPublicId) ?? null));
  }

  createViewUrl(cloudinaryPublicId: string): Result<string, Error> {
    return ok(
      `https://api.cloudinary.com/v1_1/demo/image/download?public_id=${encodeURIComponent(cloudinaryPublicId)}&signature=fake-sig`,
    );
  }

  downloadFile(
    cloudinaryPublicId: string,
  ): Promise<Result<Uint8Array | null, Error>> {
    return Promise.resolve(
      ok(
        this.files.has(cloudinaryPublicId)
          ? new Uint8Array([37, 80, 68, 70])
          : null,
      ),
    );
  }

  deleteFile(cloudinaryPublicId: string): Promise<Result<void, Error>> {
    this.files.delete(cloudinaryPublicId);
    return Promise.resolve(ok(undefined));
  }
}

class FakeInterviewVideoStorage implements IInterviewVideoStorage {
  readonly videos = new Map<string, UploadedInterviewVideo>();

  reset(): void {
    this.videos.clear();
  }

  putVideo(cloudinaryPublicId: string): void {
    this.videos.set(cloudinaryPublicId, {
      url: `https://res.cloudinary.com/demo/video/upload/v1/${cloudinaryPublicId}.webm`,
      bytes: 500_000,
      format: 'webm',
      durationSeconds: 45,
      width: 1280,
      height: 720,
    });
  }

  createSignedUpload(
    cloudinaryPublicId: string,
  ): Result<InterviewVideoSignedUpload, Error> {
    return ok({
      uploadUrl: 'https://api.cloudinary.com/v1_1/demo/video/upload',
      apiKey: 'fake-key',
      timestamp: 1_760_000_000,
      signature: 'fake-sig',
      cloudinaryPublicId,
      resourceType: 'video',
      allowedFormats: 'webm,mp4',
      overwrite: false,
      maxFileSizeBytes: 50 * 1024 * 1024,
      assetFolder: 'InterviewIQ/video',
    });
  }

  getVideo(
    cloudinaryPublicId: string,
  ): Promise<Result<UploadedInterviewVideo | null, Error>> {
    return Promise.resolve(ok(this.videos.get(cloudinaryPublicId) ?? null));
  }
}

type SuccessEnvelope<T> = {
  statusCode: number;
  success: boolean;
  data: T;
  message: string;
  timestamp: string;
};

describe('Cross-Module System Workflow (e2e)', () => {
  let app: INestApplication<App>;
  let workerService: ScoringWorkerService;

  const redis = new InMemoryRedis();
  const userRepo = new InMemoryUserRepository();
  const refreshTokenRepo = new InMemoryRefreshTokenRepository();
  const emailSender = new CapturingEmailSender();
  const store = new InMemoryPlatformStore(userRepo);
  const pgBoss = new InMemoryPgBoss();
  const cvStorage = new FakeCvFileStorage();
  const videoStorage = new FakeInterviewVideoStorage();
  const extractTextAsync = jest.fn();
  const generateJson = jest.fn();

  const registerAndVerify = async (
    email: string,
    fullName: string,
  ): Promise<string> => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password: 'Str0ngPassword1!', fullName })
      .expect(200);

    const otp = emailSender.otps.get(email);
    expect(otp).toMatch(/^\d{6}$/);

    const verifyRes = await request(app.getHttpServer())
      .post('/api/auth/register/verify')
      .send({ email, otp })
      .expect(201);
    const body = verifyRes.body as SuccessEnvelope<{
      accessToken: string;
      refreshToken: string;
    }>;
    return body.data.accessToken;
  };

  const uploadAndParseCv = async (token: string): Promise<string> => {
    const signedRes = await request(app.getHttpServer())
      .post('/api/cvs/signed-params')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const cloudinaryPublicId = (
      signedRes.body as SuccessEnvelope<{ cloudinaryPublicId: string }>
    ).data.cloudinaryPublicId;
    cvStorage.putPdf(cloudinaryPublicId);

    const createRes = await request(app.getHttpServer())
      .post('/api/cvs')
      .set('Authorization', `Bearer ${token}`)
      .send({ fileName: 'candidate-cv.pdf', cloudinaryPublicId })
      .expect(201);
    const cvPublicId = (createRes.body as SuccessEnvelope<{ publicId: string }>)
      .data.publicId;

    await request(app.getHttpServer())
      .post(`/api/cvs/${cvPublicId}/parse`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    return cvPublicId;
  };

  const configureLlmResponses = () => {
    generateJson.mockImplementation((req: LlmJsonRequest) => {
      if (req.purpose === 'cv_parse') {
        return Promise.resolve(
          ok({
            provider: 'groq' as const,
            model: 'gpt-oss-120b',
            latencyMs: 110,
            data: {
              summary: 'Backend Engineer có kinh nghiệm NestJS và PostgreSQL.',
              skills: {
                languages: ['TypeScript', 'SQL'],
                frameworks: ['NestJS'],
                databases: ['PostgreSQL'],
                tools: ['Docker'],
              },
              experiences: [
                {
                  company: 'MockMate Tech',
                  position: 'Backend Engineer',
                  startDate: '2024-01',
                  endDate: null,
                  description: 'Phát triển REST API và pg-boss worker.',
                  technologies: ['TypeScript', 'NestJS', 'PostgreSQL'],
                },
              ],
              education: [],
              projects: [],
            },
          }),
        );
      }

      if (req.purpose === 'question_generation') {
        return Promise.resolve(
          ok({
            provider: 'gemini' as const,
            model: 'gemini-3.8-flash',
            latencyMs: 210,
            data: {
              questions: [
                {
                  content:
                    'Giải thích cơ chế Dependency Injection trong NestJS.',
                  domain: QuestionDomain.TECHNICAL,
                  difficulty: QuestionDifficulty.MEDIUM,
                },
                {
                  content: 'Kể về một lần bạn tối ưu truy vấn PostgreSQL chậm.',
                  domain: QuestionDomain.BEHAVIORAL,
                  difficulty: QuestionDifficulty.MEDIUM,
                },
                {
                  content:
                    'Thiết kế hàng đợi chấm điểm bất đồng bộ với pg-boss.',
                  domain: QuestionDomain.SITUATIONAL,
                  difficulty: QuestionDifficulty.HARD,
                },
              ],
            },
          }),
        );
      }

      return Promise.resolve(
        ok({
          provider: 'gemini' as const,
          model: 'gemini-3.8-flash',
          latencyMs: 320,
          data: {
            contentScore: 8.5,
            relevanceScore: 8.0,
            confidenceScore: 7.5,
            overallFeedback:
              'Ứng viên trả lời đúng trọng tâm, nắm chắc kiến thức NestJS và PostgreSQL.',
            strengths: [
              {
                category: 'TECHNICAL_KNOWLEDGE',
                title: 'Nền tảng Backend vững',
                description: 'Giải thích rõ DI, index và hàng đợi bất đồng bộ.',
              },
            ],
            improvements: [
              {
                category: 'COMMUNICATION',
                title: 'Bổ sung số liệu đo lường',
                description: 'Nên nêu rõ latency trước và sau khi tối ưu.',
                suggestion: 'Áp dụng mô hình STAR kèm con số cụ thể.',
              },
            ],
          },
        }),
      );
    });
  };

  beforeEach(async () => {
    redis.reset();
    userRepo.users.clear();
    refreshTokenRepo.reset();
    emailSender.reset();
    store.reset();
    pgBoss.reset();
    cvStorage.reset();
    videoStorage.reset();
    extractTextAsync.mockReset();
    generateJson.mockReset();

    extractTextAsync.mockResolvedValue(
      ok(
        'Candidate Backend Engineer skilled in TypeScript, NestJS, PostgreSQL, Redis, Docker, and asynchronous queue processing.',
      ),
    );
    configureLlmResponses();

    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: JWT_SECRET })],
      controllers: [
        AuthController,
        CvController,
        InterviewController,
        InterviewAnswerController,
        QuestionGenerationController,
        ScoringController,
        InterviewHistoryController,
      ],
      providers: [
        JwtAuthGuard,
        RolesGuard,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string, defaultValue?: unknown) =>
              testConfig[key] ?? defaultValue,
            getOrThrow: (key: string) => {
              const value = testConfig[key];
              if (value === undefined) {
                throw new Error(`Missing test config key: ${key}`);
              }
              return value;
            },
          },
        },
        { provide: RedisService, useValue: redis },
        { provide: IUserRepository, useValue: userRepo },
        { provide: IPasswordHasher, useClass: BcryptPasswordHasher },
        { provide: IEmailSender, useValue: emailSender },
        {
          provide: IPendingRegistrationStore,
          useClass: RedisPendingRegistrationStore,
        },
        { provide: IEmailOtpStore, useClass: RedisEmailOtpStore },
        {
          provide: IPasswordResetOtpStore,
          useClass: RedisPasswordResetOtpStore,
        },
        {
          provide: IPasswordResetTokenStore,
          useClass: RedisPasswordResetTokenStore,
        },
        { provide: IAccessTokenIssuer, useClass: JwtAccessTokenIssuer },
        { provide: ITokenHasher, useClass: Sha256TokenHasher },
        { provide: IRefreshTokenRepository, useValue: refreshTokenRepo },
        { provide: IAuthService, useClass: AuthService },
        { provide: ICvManagementRepository, useValue: store },
        { provide: ICvRepository, useValue: store },
        { provide: ICvFileStorage, useValue: cvStorage },
        { provide: ICvTextExtractor, useValue: { extractTextAsync } },
        { provide: ICvParser, useClass: LlmCvParser },
        { provide: ICvService, useClass: CvService },
        { provide: IInterviewRepository, useValue: store },
        { provide: IInterviewService, useClass: InterviewService },
        { provide: IInterviewAnswerRepository, useValue: store },
        { provide: IInterviewVideoStorage, useValue: videoStorage },
        { provide: IInterviewAnswerService, useClass: InterviewAnswerService },
        { provide: IQuestionGenerationRepository, useValue: store },
        { provide: IQuestionGenerator, useClass: LlmQuestionGenerator },
        {
          provide: IQuestionGenerationService,
          useClass: QuestionGenerationService,
        },
        { provide: PG_BOSS_TOKEN, useValue: pgBoss },
        { provide: IScoringQueue, useClass: ScoringQueueService },
        { provide: IScoringRepository, useValue: store },
        { provide: IScoringEventBus, useClass: ScoringEventBusService },
        { provide: IScoringLlmProvider, useClass: ScoringLlmAdapter },
        { provide: IScoringService, useClass: ScoringService },
        ScoringWorkerService,
        { provide: IInterviewHistoryRepository, useValue: store },
        {
          provide: IInterviewHistoryService,
          useClass: InterviewHistoryService,
        },
        { provide: IInterviewStatsRepository, useValue: store },
        { provide: IInterviewStatsService, useClass: InterviewStatsService },
        {
          provide: IHistoryInsightService,
          useValue: {
            getInsightAsync: jest.fn(),
            generateInsightAsync: jest.fn(),
          },
        },
        {
          provide: ILlmProvider,
          useValue: { generateJson, generateText: jest.fn() },
        },
      ],
    }).compile();

    workerService = moduleRef.get(ScoringWorkerService);
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('Scenario 1: executes full candidate journey across Auth -> CV -> Interview -> QuestionGen -> Answers -> Submit -> SSE Scoring -> Result & History/Stats', async () => {
    // 1. Register + OTP Verify
    const token = await registerAndVerify(
      'candidate@mockmate.dev',
      'Nguyen Van A',
    );

    // 2. Upload + Parse + Edit CV
    const cvPublicId = await uploadAndParseCv(token);
    await request(app.getHttpServer())
      .patch(`/api/cvs/${cvPublicId}/parsed-data`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        summary: 'Senior Backend Engineer chuyên NestJS và PostgreSQL.',
        skills: {
          languages: ['TypeScript', 'SQL'],
          frameworks: ['NestJS'],
          databases: ['PostgreSQL'],
          tools: ['Docker'],
        },
        experiences: [],
        education: [],
        projects: [],
      })
      .expect(200);

    // 3. Create Session + Generate 3 Questions + Start Session
    const createSessionRes = await request(app.getHttpServer())
      .post('/api/interview-session')
      .set('Authorization', `Bearer ${token}`)
      .send({
        cvPublicId,
        title: 'Backend Engineer Mock Interview',
        jobDescription: 'NestJS, PostgreSQL, pg-boss, TypeScript',
      })
      .expect(201);
    const sessionPublicId = (
      createSessionRes.body as SuccessEnvelope<{ publicId: string }>
    ).data.publicId;

    const genRes = await request(app.getHttpServer())
      .post(`/api/interview-session/${sessionPublicId}/questions/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ count: 3 })
      .expect(200);
    const questions = (
      genRes.body as SuccessEnvelope<{
        questions: Array<{ publicId: string; orderIndex: number }>;
      }>
    ).data.questions;
    expect(questions).toHaveLength(3);

    await request(app.getHttpServer())
      .post(`/api/interview-session/${sessionPublicId}/start`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    // 4. Upload video + Save answers with emotionSummary for all 3 questions
    for (const q of questions) {
      const vidSignRes = await request(app.getHttpServer())
        .post(
          `/api/interview-session/${sessionPublicId}/questions/${q.publicId}/answer/signed-params`,
        )
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      const vidPublicId = (
        vidSignRes.body as SuccessEnvelope<{ cloudinaryPublicId: string }>
      ).data.cloudinaryPublicId;
      videoStorage.putVideo(vidPublicId);

      await request(app.getHttpServer())
        .put(
          `/api/interview-session/${sessionPublicId}/questions/${q.publicId}/answer`,
        )
        .set('Authorization', `Bearer ${token}`)
        .send({
          cloudinaryPublicId: vidPublicId,
          transcript: `Câu trả lời chi tiết cho câu hỏi số ${q.orderIndex}.`,
          emotionSummary: {
            sampleIntervalMs: 2000,
            sampleCount: 10,
            validSampleCount: 10,
            distribution: { positive: 0.7, neutral: 0.3 },
            gazeAwayRatio: 0.05,
            dominant: 'positive',
            timeline: [{ t: 2, state: 'positive', gazeAway: false }],
          },
        })
        .expect(200);
    }

    // 5. Submit session -> 202 Accepted + enqueued scoring job
    const submitRes = await request(app.getHttpServer())
      .post(`/api/interview-session/${sessionPublicId}/submit`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        cvPublicId,
        totalQuestions: 3,
        durationSeconds: 135,
      })
      .expect(202);
    const submitData = (
      submitRes.body as SuccessEnvelope<{
        sessionPublicId: string;
        jobId: string;
        status: string;
      }>
    ).data;
    expect(submitData.sessionPublicId).toBe(sessionPublicId);
    expect(submitData.status).toBe('QUEUED');

    const queuedJobRes = await request(app.getHttpServer())
      .get(`/api/scoring/jobs/${submitData.jobId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(
      (queuedJobRes.body as SuccessEnvelope<{ status: string }>).data.status,
    ).toBe('QUEUED');

    // 6. Open live SSE stream + run real ScoringWorkerService on the enqueued job
    const storedJob = pgBoss.jobs.get(submitData.jobId)!;
    await app.listen(0);
    const server = app.getHttpServer() as unknown as http.Server;
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Unexpected HTTP server address');
    }

    const rawSse = await new Promise<string>((resolve, reject) => {
      const req = http.get(
        {
          hostname: '127.0.0.1',
          port: address.port,
          path: '/api/scoring/stream',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'text/event-stream',
          },
        },
        (res) => {
          expect(res.statusCode).toBe(200);
          expect(res.headers['content-type']).toContain('text/event-stream');
          expect(res.headers['x-accel-buffering']).toBe('no');

          let buffer = '';
          res.on('data', (chunk: Buffer) => {
            buffer += chunk.toString('utf8');
            if (buffer.includes('answer-scored')) {
              req.destroy();
              resolve(buffer);
            }
          });
          res.on('error', reject);

          void workerService
            .handleJob({
              id: storedJob.id,
              name: 'scoring-jobs',
              data: storedJob.data,
              retrycount: 0,
              retrylimit: 3,
            } as unknown as Job<ScoringJobData>)
            .then(() => pgBoss.markCompleted(storedJob.id))
            .catch(reject);
        },
      );
      req.on('error', reject);
    });

    expect(rawSse).toContain('event: job-update');
    expect(rawSse).toContain('"type":"answer-scored"');
    expect(rawSse).toContain(`"sessionId":"${sessionPublicId}"`);
    expect(rawSse).toContain('"overallScore":8.1');

    // 7. Verify Scoring Job, Result, History List, History Detail & Stats contracts
    const completedJobRes = await request(app.getHttpServer())
      .get(`/api/scoring/jobs/${submitData.jobId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(
      (completedJobRes.body as SuccessEnvelope<{ status: string }>).data.status,
    ).toBe('COMPLETED');

    const resultRes = await request(app.getHttpServer())
      .get(`/api/scoring/sessions/${sessionPublicId}/result`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const resultData = (
      resultRes.body as SuccessEnvelope<{
        scores: { overallScore: number };
        summary: { strengths: unknown[] };
        emotionTimeline: unknown[];
      }>
    ).data;
    expect(resultData.scores.overallScore).toBe(8.1);
    expect(resultData.summary.strengths).toHaveLength(1);
    expect(resultData.emotionTimeline).toHaveLength(3);

    const historyRes = await request(app.getHttpServer())
      .get('/api/interviews')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const historyItems = (
      historyRes.body as SuccessEnvelope<{
        items: Array<{ status: string; overallScore: number }>;
      }>
    ).data.items;
    expect(historyItems).toHaveLength(1);
    expect(historyItems[0]).toMatchObject({
      status: CommonSessionStatus.COMPLETED,
      overallScore: 8.1,
    });

    const detailRes = await request(app.getHttpServer())
      .get(`/api/interviews/${sessionPublicId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const detailData = (
      detailRes.body as SuccessEnvelope<{
        questions: Array<{ answer: { transcript: string } | null }>;
        score: { overallScore: number } | null;
      }>
    ).data;
    expect(detailData.questions).toHaveLength(3);
    expect(detailData.questions[0].answer?.transcript).toContain('câu hỏi số');
    expect(detailData.score?.overallScore).toBe(8.1);

    const statsRes = await request(app.getHttpServer())
      .get('/api/interviews/stats')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const statsData = (
      statsRes.body as SuccessEnvelope<{
        completedSessions: number;
        answeredQuestions: number;
        averages: { overallScore: number };
      }>
    ).data;
    expect(statsData.completedSessions).toBe(1);
    expect(statsData.answeredQuestions).toBe(3);
    expect(statsData.averages.overallScore).toBe(8.1);
  });

  it('Scenario 2: enforces cross-user IDOR isolation and preserves cv_snapshot scoring after source CV deletion', async () => {
    const tokenA = await registerAndVerify('user-a@mockmate.dev', 'User A');
    const tokenB = await registerAndVerify('user-b@mockmate.dev', 'User B');

    const cvIdA = await uploadAndParseCv(tokenA);

    // User B cannot read User A's CV -> 404
    await request(app.getHttpServer())
      .get(`/api/cvs/${cvIdA}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    // User A creates, generates questions, starts, answers 1 question, and submits
    const sessionRes = await request(app.getHttpServer())
      .post('/api/interview-session')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        cvPublicId: cvIdA,
        title: 'Snapshot Isolation Session',
        jobDescription: 'Backend NestJS role',
      })
      .expect(201);
    const sessionIdA = (
      sessionRes.body as SuccessEnvelope<{ publicId: string }>
    ).data.publicId;

    const genRes = await request(app.getHttpServer())
      .post(`/api/interview-session/${sessionIdA}/questions/generate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ count: 3 })
      .expect(200);
    const firstQuestionId = (
      genRes.body as SuccessEnvelope<{
        questions: Array<{ publicId: string }>;
      }>
    ).data.questions[0].publicId;

    await request(app.getHttpServer())
      .post(`/api/interview-session/${sessionIdA}/start`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const signVidRes = await request(app.getHttpServer())
      .post(
        `/api/interview-session/${sessionIdA}/questions/${firstQuestionId}/answer/signed-params`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    const vidId = (
      signVidRes.body as SuccessEnvelope<{ cloudinaryPublicId: string }>
    ).data.cloudinaryPublicId;
    videoStorage.putVideo(vidId);

    await request(app.getHttpServer())
      .put(
        `/api/interview-session/${sessionIdA}/questions/${firstQuestionId}/answer`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        cloudinaryPublicId: vidId,
        transcript: 'Tôi đã triển khai hệ thống NestJS và PostgreSQL.',
      })
      .expect(200);

    const submitRes = await request(app.getHttpServer())
      .post(`/api/interview-session/${sessionIdA}/submit`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ cvPublicId: cvIdA, totalQuestions: 3, durationSeconds: 60 })
      .expect(202);
    const jobIdA = (submitRes.body as SuccessEnvelope<{ jobId: string }>).data
      .jobId;

    // User A deletes their CV BEFORE worker runs -> cv_snapshot must keep scoring intact!
    await request(app.getHttpServer())
      .delete(`/api/cvs/${cvIdA}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const storedJob = pgBoss.jobs.get(jobIdA)!;
    await workerService.handleJob({
      id: storedJob.id,
      name: 'scoring-jobs',
      data: storedJob.data,
      retrycount: 0,
      retrylimit: 3,
    } as unknown as Job<ScoringJobData>);
    pgBoss.markCompleted(jobIdA);

    // User A gets full scored result despite CV deletion
    const resultResA = await request(app.getHttpServer())
      .get(`/api/scoring/sessions/${sessionIdA}/result`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(
      (resultResA.body as SuccessEnvelope<{ scores: { overallScore: number } }>)
        .data.scores.overallScore,
    ).toBe(8.1);

    // User B is blocked from User A's session history, scoring job, and scoring result
    await request(app.getHttpServer())
      .get(`/api/interviews/${sessionIdA}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/scoring/jobs/${jobIdA}/status`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/scoring/sessions/${sessionIdA}/result`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);
  });

  it('Scenario 3: blocks deleting IN_PROGRESS sessions (409), allows soft-deleting COMPLETED sessions (200), and hides them across history & scoring', async () => {
    const tokenA = await registerAndVerify(
      'soft-delete-a@mockmate.dev',
      'Soft Delete A',
    );
    const tokenB = await registerAndVerify(
      'soft-delete-b@mockmate.dev',
      'Soft Delete B',
    );
    const cvId = await uploadAndParseCv(tokenA);

    // Create & start an IN_PROGRESS session -> DELETE must return 409
    const activeRes = await request(app.getHttpServer())
      .post('/api/interview-session')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        cvPublicId: cvId,
        title: 'Active Session Cannot Be Deleted',
        jobDescription: 'Backend NestJS role',
      })
      .expect(201);
    const activeSessionId = (
      activeRes.body as SuccessEnvelope<{ publicId: string }>
    ).data.publicId;

    await request(app.getHttpServer())
      .post(`/api/interview-session/${activeSessionId}/start`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/interviews/${activeSessionId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(409);

    // Submit & score -> session becomes COMPLETED -> User B gets 404, User A soft-deletes -> 200
    const submitRes = await request(app.getHttpServer())
      .post(`/api/interview-session/${activeSessionId}/submit`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ cvPublicId: cvId, totalQuestions: 1, durationSeconds: 15 })
      .expect(202);
    const jobId = (submitRes.body as SuccessEnvelope<{ jobId: string }>).data
      .jobId;
    const storedJob = pgBoss.jobs.get(jobId)!;
    await workerService.handleJob({
      id: storedJob.id,
      name: 'scoring-jobs',
      data: storedJob.data,
      retrycount: 0,
      retrylimit: 3,
    } as unknown as Job<ScoringJobData>);
    pgBoss.markCompleted(jobId);

    // User B cannot delete User A's session -> 404
    await request(app.getHttpServer())
      .delete(`/api/interviews/${activeSessionId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    // User A soft-deletes COMPLETED session -> 200
    await request(app.getHttpServer())
      .delete(`/api/interviews/${activeSessionId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    // Re-deleting or reading history/scoring/stats must hide the soft-deleted session
    await request(app.getHttpServer())
      .delete(`/api/interviews/${activeSessionId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/interviews/${activeSessionId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/scoring/sessions/${activeSessionId}/result`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(404);

    const historyRes = await request(app.getHttpServer())
      .get('/api/interviews')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(
      (historyRes.body as SuccessEnvelope<{ items: unknown[] }>).data.items,
    ).toHaveLength(0);

    const statsRes = await request(app.getHttpServer())
      .get('/api/interviews/stats')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(
      (statsRes.body as SuccessEnvelope<{ completedSessions: number }>).data
        .completedSessions,
    ).toBe(0);
  });
});
