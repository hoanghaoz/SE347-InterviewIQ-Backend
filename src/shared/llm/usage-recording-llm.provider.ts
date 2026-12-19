import { Logger } from '@nestjs/common';
import type { Result } from 'neverthrow';
import type { AppError } from '../common/errorCode';
import type { LlmUsageEntry } from './llm-usage-recorder';
import { ILlmUsageRecorder } from './llm-usage-recorder';
import { getLlmCallerPublicId } from './llm-caller-context';
import { ILlmProvider } from './llm.provider';
import type {
  LlmJsonRequest,
  LlmJsonResult,
  LlmResultMeta,
  LlmTextRequest,
  LlmTextResult,
} from './llm.types';

/**
 * Decorator around the real provider: delegates, returns the inner result
 * untouched, then records one usage entry. Telemetry never breaks the call.
 */
export class UsageRecordingLlmProvider extends ILlmProvider {
  private readonly logger = new Logger(UsageRecordingLlmProvider.name);

  constructor(
    private readonly inner: ILlmProvider,
    private readonly recorder: ILlmUsageRecorder,
  ) {
    super();
  }

  generateText(
    request: LlmTextRequest,
  ): Promise<Result<LlmTextResult, AppError>> {
    return this.track(request, () => this.inner.generateText(request));
  }

  generateJson<T>(
    request: LlmJsonRequest,
  ): Promise<Result<LlmJsonResult<T>, AppError>> {
    return this.track(request, () => this.inner.generateJson<T>(request));
  }

  private async track<R extends LlmResultMeta>(
    request: LlmTextRequest,
    call: () => Promise<Result<R, AppError>>,
  ): Promise<Result<R, AppError>> {
    const startedAt = Date.now();
    const result = await call();
    const purpose = request.purpose ?? 'unknown';
    const userPublicId = getLlmCallerPublicId();

    const entry: LlmUsageEntry = result.isOk()
      ? {
          provider: result.value.provider,
          model: result.value.model,
          purpose,
          inputTokens: result.value.usage?.inputTokens ?? null,
          outputTokens: result.value.usage?.outputTokens ?? null,
          latencyMs: result.value.latencyMs,
          success: true,
          userPublicId,
        }
      : {
          provider: null,
          model: null,
          purpose,
          inputTokens: null,
          outputTokens: null,
          latencyMs: Math.max(0, Math.round(Date.now() - startedAt)),
          success: false,
          userPublicId,
        };

    try {
      await this.recorder.record(entry);
    } catch (error) {
      this.logger.warn(
        `Could not record LLM usage: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
    return result;
  }
}
