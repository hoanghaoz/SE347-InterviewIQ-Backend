import { Injectable, Logger } from '@nestjs/common';
import { err, ok, type Result } from 'neverthrow';
import type { PaginationRequest } from '../../../shared/common/pagination';
import { PrismaService } from '../../../shared/infrastructure/database/prisma.service';
import {
  ILlmUsageRepository,
  type LlmUsageGroupFilter,
  type LlmUsageGroupRow,
  type LlmUsageLogFilter,
  type LlmUsageLogPage,
} from '../domain/repositories/llm-usage.repo.interface';

type RawGroupRow = {
  day: string;
  purpose: string;
  provider: string | null;
  model: string | null;
  success: boolean;
  calls: bigint;
  input_tokens: bigint;
  output_tokens: bigint;
};

@Injectable()
export class LlmUsageRepository extends ILlmUsageRepository {
  private readonly logger = new Logger(LlmUsageRepository.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async groupUsage(
    from: Date,
    to: Date,
    filter: LlmUsageGroupFilter,
  ): Promise<Result<LlmUsageGroupRow[], Error>> {
    try {
      // Tagged templates only (always parameterized, never $queryRawUnsafe).
      const rows = filter.userPublicId
        ? await this.prisma.$queryRaw<RawGroupRow[]>`
        SELECT
          to_char((created_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day,
          purpose,
          provider,
          model,
          success,
          COUNT(*)::bigint AS calls,
          COALESCE(SUM(input_tokens), 0)::bigint AS input_tokens,
          COALESCE(SUM(output_tokens), 0)::bigint AS output_tokens
        FROM llm_usage_logs
        WHERE created_at >= ${from} AND created_at < ${to}
          AND user_id = (
            SELECT id FROM users WHERE public_id = ${filter.userPublicId}::uuid
          )
        GROUP BY 1, purpose, provider, model, success
        ORDER BY 1`
        : await this.prisma.$queryRaw<RawGroupRow[]>`
        SELECT
          to_char((created_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day,
          purpose,
          provider,
          model,
          success,
          COUNT(*)::bigint AS calls,
          COALESCE(SUM(input_tokens), 0)::bigint AS input_tokens,
          COALESCE(SUM(output_tokens), 0)::bigint AS output_tokens
        FROM llm_usage_logs
        WHERE created_at >= ${from} AND created_at < ${to}
        GROUP BY 1, purpose, provider, model, success
        ORDER BY 1`;
      return ok(
        rows.map((row) => ({
          day: row.day,
          purpose: row.purpose,
          provider: row.provider,
          model: row.model,
          success: row.success,
          calls: Number(row.calls),
          inputTokens: Number(row.input_tokens),
          outputTokens: Number(row.output_tokens),
        })),
      );
    } catch (error) {
      return err(this.toError('groupUsage', error));
    }
  }

  async listLogs(
    pagination: PaginationRequest,
    filter: LlmUsageLogFilter,
  ): Promise<Result<LlmUsageLogPage, Error>> {
    try {
      const where = {
        ...(filter.purpose === undefined ? {} : { purpose: filter.purpose }),
        ...(filter.success === undefined ? {} : { success: filter.success }),
        ...(filter.userPublicId === undefined
          ? {}
          : { user: { publicId: filter.userPublicId } }),
      };
      const [items, totalItems] = await Promise.all([
        this.prisma.llmUsageLog.findMany({
          where,
          include: {
            user: { select: { publicId: true, email: true, fullName: true } },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (pagination.pageNumber - 1) * pagination.pageSize,
          take: pagination.pageSize,
        }),
        this.prisma.llmUsageLog.count({ where }),
      ]);
      return ok({ items, totalItems });
    } catch (error) {
      return err(this.toError('listLogs', error));
    }
  }

  private toError(operation: string, error: unknown): Error {
    const cause = error instanceof Error ? error : new Error(String(error));
    this.logger.error(`${operation} failed: ${cause.message}`);
    return cause;
  }
}
