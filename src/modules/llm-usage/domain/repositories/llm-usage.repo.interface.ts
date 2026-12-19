import type { Result } from 'neverthrow';
import type { PaginationRequest } from '../../../../shared/common/pagination';

/**
 * Usage summed per UTC day and per (purpose, provider, model, success).
 * The service turns these rows into totals, breakdowns and a daily series.
 */
export type LlmUsageGroupRow = {
  /** UTC calendar day, `YYYY-MM-DD`. */
  readonly day: string;
  readonly purpose: string;
  readonly provider: string | null;
  readonly model: string | null;
  readonly success: boolean;
  readonly calls: number;
  /** Sum of input tokens; rows without a number count as 0. */
  readonly inputTokens: number;
  readonly outputTokens: number;
};

/** Who made a call; null for calls without a known user. */
export type LlmUsageUserRef = {
  readonly publicId: string;
  readonly email: string;
  readonly fullName: string;
};

export type LlmUsageLogRow = {
  readonly id: number;
  readonly createdAt: Date;
  readonly provider: string | null;
  readonly model: string | null;
  readonly purpose: string;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly latencyMs: number;
  readonly success: boolean;
  readonly user: LlmUsageUserRef | null;
};

export type LlmUsageLogFilter = {
  readonly purpose?: string;
  readonly success?: boolean;
  /** Only calls made for this user. */
  readonly userPublicId?: string;
};

export type LlmUsageGroupFilter = {
  /** Only calls made for this user. */
  readonly userPublicId?: string;
};

export type LlmUsageLogPage = {
  readonly items: LlmUsageLogRow[];
  readonly totalItems: number;
};

export abstract class ILlmUsageRepository {
  /** Rows whose createdAt is in [from, to). */
  abstract groupUsage(
    from: Date,
    to: Date,
    filter: LlmUsageGroupFilter,
  ): Promise<Result<LlmUsageGroupRow[], Error>>;

  /** Newest first. */
  abstract listLogs(
    pagination: PaginationRequest,
    filter: LlmUsageLogFilter,
  ): Promise<Result<LlmUsageLogPage, Error>>;
}
