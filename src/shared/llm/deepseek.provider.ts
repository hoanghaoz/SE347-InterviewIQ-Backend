import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BaseLlmVendorProvider } from './base-llm-vendor.provider';
import {
  DEFAULT_DEEPSEEK_BASE_URL,
  DEFAULT_DEEPSEEK_MODEL,
  readLlmTimeoutMs,
} from './llm.constants';
import { ILlmProvider } from './llm.provider';
import type {
  LlmProviderName,
  LlmRawCompletion,
  LlmTextRequest,
} from './llm.types';

interface DeepSeekChatResponse {
  choices?: { message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/** Thrown for a non-2xx answer; `status` lets mapLlmError pick the error code. */
class DeepSeekHttpError extends Error {
  constructor(
    readonly status: number,
    body: string,
  ) {
    super(`DeepSeek responded ${status}: ${body.slice(0, 300)}`);
    this.name = 'DeepSeekHttpError';
  }
}

/**
 * DeepSeek's JSON mode only guarantees syntactically valid JSON and needs the
 * word "JSON" in the prompt, so the schema is described in the system prompt.
 */
function buildJsonSystemPrompt(
  systemPrompt: string | undefined,
  schema: Record<string, unknown>,
): string {
  const instruction = `Respond with a single JSON object that conforms to this JSON Schema, and nothing else:\n${JSON.stringify(schema)}`;
  return systemPrompt ? `${systemPrompt}\n\n${instruction}` : instruction;
}

/**
 * DeepSeek speaks the OpenAI chat-completions protocol, so it is called with
 * plain fetch instead of pulling in another SDK. No retries here: a failing
 * vendor hands over to the fallback provider quickly.
 */
@Injectable()
export class DeepSeekProvider
  extends BaseLlmVendorProvider
  implements ILlmProvider
{
  protected readonly providerName: LlmProviderName = 'deepseek';
  protected readonly model: string;
  protected readonly logger = new Logger(DeepSeekProvider.name);
  private readonly apiKey: string | undefined;
  private readonly endpoint: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    super();
    this.apiKey = config.get<string>('DEEPSEEK_API_KEY') || undefined;
    this.model = config.get<string>('DEEPSEEK_MODEL') || DEFAULT_DEEPSEEK_MODEL;
    const baseUrl =
      config.get<string>('DEEPSEEK_BASE_URL') || DEFAULT_DEEPSEEK_BASE_URL;
    this.endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
    this.timeoutMs = readLlmTimeoutMs(config);
  }

  protected isConfigured(): boolean {
    return this.apiKey !== undefined;
  }

  protected async completeAsync(
    request: LlmTextRequest,
    jsonSchema?: Record<string, unknown>,
  ): Promise<LlmRawCompletion> {
    if (this.apiKey === undefined) {
      throw new Error('DeepSeek client is not configured');
    }

    const systemPrompt = jsonSchema
      ? buildJsonSystemPrompt(request.systemPrompt, jsonSchema)
      : request.systemPrompt;

    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
          { role: 'user', content: request.prompt },
        ],
        temperature: request.temperature,
        max_tokens: request.maxOutputTokens,
        ...(jsonSchema ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      throw new DeepSeekHttpError(response.status, await response.text());
    }

    const data = (await response.json()) as DeepSeekChatResponse;
    return {
      text: data.choices?.[0]?.message?.content ?? '',
      usage: {
        inputTokens: data.usage?.prompt_tokens,
        outputTokens: data.usage?.completion_tokens,
      },
    };
  }
}
