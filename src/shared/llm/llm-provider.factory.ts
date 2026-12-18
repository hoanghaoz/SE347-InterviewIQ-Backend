import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DeepSeekProvider } from './deepseek.provider';
import { FallbackLlmProvider } from './fallback-llm.provider';
import type { GeminiProvider } from './gemini.provider';
import type { GroqProvider } from './groq.provider';
import type { ILlmProvider } from './llm.provider';
import type { LlmProviderName } from './llm.types';

const PROVIDER_NAMES: readonly LlmProviderName[] = [
  'gemini',
  'groq',
  'deepseek',
];

/** The vendor that takes over when the primary one fails. */
export const FALLBACK_PROVIDER: Record<LlmProviderName, LlmProviderName> = {
  gemini: 'groq',
  groq: 'gemini',
  deepseek: 'groq',
};

const API_KEY_VARIABLE: Record<LlmProviderName, string> = {
  gemini: 'GEMINI_API_KEY',
  groq: 'GROQ_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
};

const DISPLAY_NAME: Record<LlmProviderName, string> = {
  gemini: 'Gemini',
  groq: 'Groq',
  deepseek: 'DeepSeek',
};

function isProviderName(value: string): value is LlmProviderName {
  return (PROVIDER_NAMES as readonly string[]).includes(value);
}

export function resolvePrimaryProviderName(
  raw: string | undefined,
  logger: Logger,
): LlmProviderName {
  const value = raw?.trim().toLowerCase();

  if (value && isProviderName(value)) {
    return value;
  }

  if (value) {
    logger.warn(
      `Unknown LLM_PRIMARY_PROVIDER "${raw}"; falling back to "gemini"`,
    );
  }
  return 'gemini';
}

/** Builds the provider bound to the `ILlmProvider` DI token. */
export function createFallbackLlmProvider(
  config: ConfigService,
  gemini: GeminiProvider,
  groq: GroqProvider,
  deepseek: DeepSeekProvider,
): ILlmProvider {
  const logger = new Logger('LlmModule');
  const providers: Record<LlmProviderName, ILlmProvider> = {
    gemini,
    groq,
    deepseek,
  };

  const primaryName = resolvePrimaryProviderName(
    config.get<string>('LLM_PRIMARY_PROVIDER'),
    logger,
  );
  const secondaryName = FALLBACK_PROVIDER[primaryName];

  // Only the two vendors in use need a key; an unused one may stay empty.
  for (const name of [primaryName, secondaryName]) {
    if (!config.get<string>(API_KEY_VARIABLE[name])) {
      logger.warn(
        `${API_KEY_VARIABLE[name]} is not set; ${DISPLAY_NAME[name]} calls will fail`,
      );
    }
  }

  return new FallbackLlmProvider(
    providers[primaryName],
    providers[secondaryName],
  );
}
