import { Injectable, Logger } from '@nestjs/common';
import { err, ok, type Result } from 'neverthrow';
import { SessionStatus } from '../../../../generated/prisma/enums';
import type { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../shared/infrastructure/database/prisma.service';
import type { CvParsedData } from '../../cv/domain/types/cv-parsed-data.type';
import {
  InterviewSummary,
  QuestionEmotionItem,
  Score,
  ScoringResult,
} from '../domain/entities/scoring-job.entity';
import { normalizeEmotionSummary } from '../domain/types/emotion-summary.type';
import {
  IScoringRepository,
  type SessionOwnerInfo,
  type SessionScoringContext,
} from '../domain/repositories/scoring.repo.interface';
import { mapScoreToDomain, mapSummaryToDomain } from './scoring-mapper';

function extractCvParsedData(
  cvSnapshot: unknown,
  cv: { parsedData?: unknown } | null | undefined,
): CvParsedData | null {
  if (
    typeof cvSnapshot === 'object' &&
    cvSnapshot !== null &&
    !Array.isArray(cvSnapshot)
  ) {
    const snapshotRecord = cvSnapshot as Record<string, unknown>;
    if (
      typeof snapshotRecord.parsedData === 'object' &&
      snapshotRecord.parsedData !== null &&
      !Array.isArray(snapshotRecord.parsedData)
    ) {
      return snapshotRecord.parsedData as unknown as CvParsedData;
    }
  }

  if (
    cv &&
    typeof cv.parsedData === 'object' &&
    cv.parsedData !== null &&
    !Array.isArray(cv.parsedData)
  ) {
    return cv.parsedData as unknown as CvParsedData;
  }

  return null;
}

@Injectable()
export class ScoringRepository implements IScoringRepository {
  private readonly logger = new Logger(ScoringRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  async findSessionForScoring(
    sessionPublicId: string,
  ): Promise<Result<SessionScoringContext | null, Error>> {
    try {
      const session = await this.prisma.interviewSession.findUnique({
        where: { publicId: sessionPublicId, deletedAt: null },
        include: {
          cv: true,
          questions: {
            include: {
              answer: true,
            },
            orderBy: { orderIndex: 'asc' },
          },
        },
      });

      if (!session) {
        return ok(null);
      }

      const cvParsedData = extractCvParsedData(session.cvSnapshot, session.cv);

      const context: SessionScoringContext = {
        id: session.id,
        publicId: session.publicId,
        userId: session.userId,
        status: session.status,
        title: session.title,
        jobDescription: session.jobDescription ?? null,
        cvParsedData,
        questions: session.questions.map((q) => ({
          id: q.id,
          content: q.content,
          orderIndex: q.orderIndex,
          domain: q.domain,
          difficulty: q.difficulty,
          answer: q.answer
            ? {
                id: q.answer.id,
                transcript: q.answer.transcript,
                emotionSummary: q.answer.emotionSummary,
                durationSeconds: q.answer.durationSeconds ?? null,
              }
            : null,
        })),
      };

      return ok(context);
    } catch (error) {
      this.logger.error(
        `Failed to find session for scoring '${sessionPublicId}': ${(error as Error).message}`,
      );
      return err(new Error('Failed to find session for scoring.'));
    }
  }

  async updateSessionStatus(
    sessionId: number,
    status: SessionStatus,
  ): Promise<Result<void, Error>> {
    try {
      await this.prisma.interviewSession.update({
        where: { id: sessionId },
        data: { status },
      });
      return ok(undefined);
    } catch (error) {
      this.logger.error(
        `Failed to update session status for sessionId ${sessionId}: ${(error as Error).message}`,
      );
      return err(new Error('Failed to update session status.'));
    }
  }

  async saveScoringResult(
    sessionId: number,
    score: Score,
    summary: InterviewSummary,
  ): Promise<Result<void, Error>> {
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.score.upsert({
          where: { sessionId },
          create: {
            sessionId,
            contentScore: score.contentScore,
            relevanceScore: score.relevanceScore,
            confidenceScore: score.confidenceScore,
            overallScore: score.overallScore,
            scoredAt: score.scoredAt,
          },
          update: {
            contentScore: score.contentScore,
            relevanceScore: score.relevanceScore,
            confidenceScore: score.confidenceScore,
            overallScore: score.overallScore,
            scoredAt: score.scoredAt,
          },
        });

        await tx.interviewSummary.upsert({
          where: { sessionId },
          create: {
            sessionId,
            overallFeedback: summary.overallFeedback,
            strengths: summary.strengths as unknown as Prisma.InputJsonValue,
            improvements:
              summary.improvements as unknown as Prisma.InputJsonValue,
            scoringModel: summary.scoringModel,
            promptVersion: summary.promptVersion,
            generatedAt: summary.generatedAt,
          },
          update: {
            overallFeedback: summary.overallFeedback,
            strengths: summary.strengths as unknown as Prisma.InputJsonValue,
            improvements:
              summary.improvements as unknown as Prisma.InputJsonValue,
            scoringModel: summary.scoringModel,
            promptVersion: summary.promptVersion,
            generatedAt: summary.generatedAt,
          },
        });

        const updated = await tx.interviewSession.updateMany({
          where: {
            id: sessionId,
            status: {
              in: [SessionStatus.SUBMITTED, SessionStatus.SCORING],
            },
          },
          data: {
            status: SessionStatus.COMPLETED,
            completedAt: new Date(),
          },
        });

        if (updated.count !== 1) {
          throw new Error(
            `Session ${sessionId} is not in SUBMITTED or SCORING state.`,
          );
        }
      });

      return ok(undefined);
    } catch (error) {
      this.logger.error(
        `Failed to save scoring result for sessionId ${sessionId}: ${(error as Error).message}`,
      );
      return err(new Error('Failed to save scoring result.'));
    }
  }

  async markSessionFailed(
    sessionId: number,
    failureReason: string,
  ): Promise<Result<void, Error>> {
    try {
      await this.prisma.interviewSession.updateMany({
        where: {
          id: sessionId,
          status: {
            in: [SessionStatus.SUBMITTED, SessionStatus.SCORING],
          },
        },
        data: {
          status: SessionStatus.FAILED,
        },
      });
      this.logger.warn(
        `Session ${sessionId} marked as FAILED. Reason: ${failureReason}`,
      );
      return ok(undefined);
    } catch (error) {
      this.logger.error(
        `Failed to mark session ${sessionId} as FAILED: ${(error as Error).message}`,
      );
      return err(new Error('Failed to mark session as failed.'));
    }
  }

  async findSessionResult(
    sessionPublicId: string,
  ): Promise<Result<ScoringResult | null, Error>> {
    try {
      const session = await this.prisma.interviewSession.findUnique({
        where: { publicId: sessionPublicId, deletedAt: null },
        include: {
          score: true,
          interviewSummary: true,
          questions: {
            orderBy: { orderIndex: 'asc' },
            select: {
              publicId: true,
              orderIndex: true,
              domain: true,
              difficulty: true,
              answer: {
                select: {
                  durationSeconds: true,
                  emotionSummary: true,
                },
              },
            },
          },
        },
      });

      if (!session || !session.score || !session.interviewSummary) {
        return ok(null);
      }

      const score = mapScoreToDomain(session.score);
      const summary = mapSummaryToDomain(session.interviewSummary);
      const emotionTimeline: QuestionEmotionItem[] = (
        session.questions ?? []
      ).map((question) => ({
        questionPublicId: question.publicId,
        orderIndex: question.orderIndex,
        domain: String(question.domain),
        difficulty: String(question.difficulty),
        durationSeconds: question.answer?.durationSeconds ?? null,
        emotionSummary: normalizeEmotionSummary(
          question.answer?.emotionSummary,
        ),
      }));

      return ok(
        new ScoringResult(score, summary, session.publicId, emotionTimeline),
      );
    } catch (error) {
      this.logger.error(
        `Failed to find session result for '${sessionPublicId}': ${(error as Error).message}`,
      );
      return err(new Error('Failed to find session result.'));
    }
  }

  async getSessionOwnerUserId(
    sessionPublicId: string,
  ): Promise<Result<SessionOwnerInfo | null, Error>> {
    try {
      const session = await this.prisma.interviewSession.findUnique({
        where: {
          publicId: sessionPublicId,
          deletedAt: null,
        },
        select: {
          userId: true,
          status: true,
          user: {
            select: {
              publicId: true,
            },
          },
        },
      });

      if (!session) {
        return ok(null);
      }

      return ok({
        userId: session.userId,
        ownerPublicId: session.user.publicId,
        sessionStatus: session.status,
      });
    } catch (error) {
      this.logger.error(
        `Failed to get session owner for '${sessionPublicId}': ${(error as Error).message}`,
      );
      return err(new Error('Failed to get session owner.'));
    }
  }
}
