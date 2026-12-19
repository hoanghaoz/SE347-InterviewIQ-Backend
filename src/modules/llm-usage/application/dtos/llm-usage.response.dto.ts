/** Money is an estimate from the static price table in domain/llm-pricing.ts. */
export class LlmUsageTotalsDto {
  calls!: number;
  failedCalls!: number;
  inputTokens!: number;
  outputTokens!: number;
  /** Sum over priced calls only; see unpricedCalls. */
  estimatedCostUsd!: number;
  /** Successful calls whose model has no known price, so they add 0 to the cost. */
  unpricedCalls!: number;
}

export class LlmUsageBreakdownDto {
  /** Purpose label, or `provider/model` (`none` when every vendor failed). */
  key!: string;
  calls!: number;
  failedCalls!: number;
  inputTokens!: number;
  outputTokens!: number;
  estimatedCostUsd!: number;
}

export class LlmUsageDailyDto {
  /** UTC day, `YYYY-MM-DD`. */
  day!: string;
  calls!: number;
  inputTokens!: number;
  outputTokens!: number;
  estimatedCostUsd!: number;
}

export class LlmUsageSummaryDto {
  /** ISO timestamp, start of the first UTC day covered. */
  from!: string;
  /** ISO timestamp of the request time. */
  to!: string;
  days!: number;
  totals!: LlmUsageTotalsDto;
  /** Sorted by calls, descending. */
  byPurpose!: LlmUsageBreakdownDto[];
  /** Sorted by calls, descending. */
  byModel!: LlmUsageBreakdownDto[];
  /** One entry per day in range, oldest first, zero-filled. */
  daily!: LlmUsageDailyDto[];
}

export class LlmUsageUserDto {
  /** publicId */
  id!: string;
  email!: string;
  fullName!: string;
}

export class LlmUsageLogDto {
  id!: number;
  createdAt!: string;
  provider!: string | null;
  model!: string | null;
  purpose!: string;
  inputTokens!: number | null;
  outputTokens!: number | null;
  latencyMs!: number;
  success!: boolean;
  /** null when the call had no known user (or the account was deleted). */
  user!: LlmUsageUserDto | null;
  /** null when the call failed or the model has no known price. */
  estimatedCostUsd!: number | null;
}
