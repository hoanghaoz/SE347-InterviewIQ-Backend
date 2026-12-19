import { Injectable, Logger } from '@nestjs/common';
import { err, ok, type Result } from 'neverthrow';
import { AppError, ErrorCode } from '../../../../shared/common/errorCode';
import { PageResult } from '../../../../shared/common/pagination';
import { estimateCostUsd } from '../../domain/llm-pricing';
import {
  ILlmUsageRepository,
  type LlmUsageGroupRow,
  type LlmUsageLogFilter,
} from '../../domain/repositories/llm-usage.repo.interface';
import type {
  LlmUsageLogsQueryDto,
  LlmUsageSummaryQueryDto,
} from '../dtos/llm-usage.request.dto';
import type {
  LlmUsageBreakdownDto,
  LlmUsageDailyDto,
  LlmUsageLogDto,
  LlmUsageSummaryDto,
} from '../dtos/llm-usage.response.dto';
import { ILlmUsageService } from '../interfaces/llm-usage.service.interface';

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

type Accumulator = Omit<LlmUsageBreakdownDto, 'key'>;

function emptyAccumulator(): Accumulator {
  return {
    calls: 0,
    failedCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: 0,
  };
}

function addRow(target: Accumulator, row: LlmUsageGroupRow, cost: number) {
  target.calls += row.calls;
  if (!row.success) target.failedCalls += row.calls;
  target.inputTokens += row.inputTokens;
  target.outputTokens += row.outputTokens;
  target.estimatedCostUsd += cost;
}

function toSortedBreakdown(
  groups: Map<string, Accumulator>,
): LlmUsageBreakdownDto[] {
  return [...groups.entries()]
    .map(([key, value]) => ({ key, ...value }))
    .sort((a, b) => b.calls - a.calls);
}

@Injectable()
export class LlmUsageService extends ILlmUsageService {
  private readonly logger = new Logger(LlmUsageService.name);

  constructor(private readonly repo: ILlmUsageRepository) {
    super();
  }

  async getSummaryAsync(
    query: LlmUsageSummaryQueryDto,
  ): Promise<Result<LlmUsageSummaryDto, AppError>> {
    const now = new Date();
    const from = new Date(
      startOfUtcDay(now).getTime() - (query.days - 1) * DAY_MS,
    );

    const rowsResult = await this.repo.groupUsage(
      from,
      now,
      query.userPublicId ? { userPublicId: query.userPublicId } : {},
    );
    if (rowsResult.isErr()) {
      return err(this.internalError('summary', rowsResult.error));
    }

    const totals = { ...emptyAccumulator(), unpricedCalls: 0 };
    const byPurpose = new Map<string, Accumulator>();
    const byModel = new Map<string, Accumulator>();
    const daily = new Map<string, LlmUsageDailyDto>();
    for (let i = 0; i < query.days; i++) {
      const day = new Date(from.getTime() + i * DAY_MS)
        .toISOString()
        .slice(0, 10);
      daily.set(day, {
        day,
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
      });
    }

    for (const row of rowsResult.value) {
      const price = row.success
        ? estimateCostUsd(row.model, row.inputTokens, row.outputTokens)
        : null;
      const cost = price ?? 0;
      if (row.success && price === null) totals.unpricedCalls += row.calls;

      addRow(totals, row, cost);
      const modelKey =
        row.provider === null
          ? 'none'
          : `${row.provider}/${row.model ?? 'unknown'}`;
      for (const [map, key] of [
        [byPurpose, row.purpose],
        [byModel, modelKey],
      ] as const) {
        const entry = map.get(key) ?? emptyAccumulator();
        addRow(entry, row, cost);
        map.set(key, entry);
      }

      const day = daily.get(row.day);
      if (day) {
        day.calls += row.calls;
        day.inputTokens += row.inputTokens;
        day.outputTokens += row.outputTokens;
        day.estimatedCostUsd += cost;
      }
    }

    return ok({
      from: from.toISOString(),
      to: now.toISOString(),
      days: query.days,
      totals,
      byPurpose: toSortedBreakdown(byPurpose),
      byModel: toSortedBreakdown(byModel),
      daily: [...daily.values()],
    });
  }

  async listLogsAsync(
    query: LlmUsageLogsQueryDto,
  ): Promise<Result<PageResult<LlmUsageLogDto>, AppError>> {
    const filter: LlmUsageLogFilter = {
      ...(query.purpose ? { purpose: query.purpose } : {}),
      ...(query.success === undefined ? {} : { success: query.success }),
      ...(query.userPublicId ? { userPublicId: query.userPublicId } : {}),
    };

    const pageResult = await this.repo.listLogs(
      { pageNumber: query.pageNumber, pageSize: query.pageSize },
      filter,
    );
    if (pageResult.isErr()) {
      return err(this.internalError('logs', pageResult.error));
    }

    const { items, totalItems } = pageResult.value;
    const dtos: LlmUsageLogDto[] = items.map((row) => ({
      id: row.id,
      createdAt: row.createdAt.toISOString(),
      provider: row.provider,
      model: row.model,
      purpose: row.purpose,
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      latencyMs: row.latencyMs,
      success: row.success,
      user: row.user
        ? {
            id: row.user.publicId,
            email: row.user.email,
            fullName: row.user.fullName,
          }
        : null,
      estimatedCostUsd: row.success
        ? estimateCostUsd(row.model, row.inputTokens, row.outputTokens)
        : null,
    }));

    return ok(
      new PageResult(
        dtos,
        totalItems,
        query.pageNumber,
        query.pageNumber,
        query.pageSize,
      ),
    );
  }

  private internalError(what: string, cause: Error): AppError {
    this.logger.error(`Could not load LLM usage ${what}: ${cause.message}`);
    return new AppError(
      ErrorCode.InternalServerError,
      'Could not load LLM usage data',
    );
  }
}
