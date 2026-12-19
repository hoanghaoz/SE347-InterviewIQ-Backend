import type { LlmProviderName } from './llm.types';

/**
 * One finished call through ILlmProvider, after fallback. Holds no prompt and no
 * output: only who answered, for what, and how many tokens it cost.
 */
export type LlmUsageEntry = {
  /** Vendor that answered; null when every vendor failed. */
  readonly provider: LlmProviderName | null;
  readonly model: string | null;
  /** The request's `purpose`, or 'unknown' when the caller gave none. */
  readonly purpose: string;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly latencyMs: number;
  readonly success: boolean;
  /**
   * publicId of the user the call was made for, read from the LLM caller context
   * (see llm-caller-context.ts); null when there is no signed-in user.
   */
  readonly userPublicId: string | null;
};

/**
 * Persists LLM usage for the admin cost page. Implementations must never throw
 * into the caller's flow: a failed write is logged and dropped.
 */
export abstract class ILlmUsageRecorder {
  abstract record(entry: LlmUsageEntry): Promise<void>;
}
