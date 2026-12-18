import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeepSeekProvider } from './deepseek.provider';
import { GeminiProvider } from './gemini.provider';
import { GroqProvider } from './groq.provider';
import { LLM_PROVIDER_LOOKUP, type LlmProviderLookup } from './llm.constants';
import { ILlmProvider } from './llm.provider';
import { createFallbackLlmProvider } from './llm-provider.factory';

@Module({
  providers: [
    GeminiProvider,
    GroqProvider,
    DeepSeekProvider,
    {
      provide: ILlmProvider,
      useFactory: createFallbackLlmProvider,
      inject: [ConfigService, GeminiProvider, GroqProvider, DeepSeekProvider],
    },
    {
      provide: LLM_PROVIDER_LOOKUP,
      useFactory: (
        gemini: GeminiProvider,
        groq: GroqProvider,
        deepseek: DeepSeekProvider,
      ): LlmProviderLookup => ({ gemini, groq, deepseek }),
      inject: [GeminiProvider, GroqProvider, DeepSeekProvider],
    },
  ],
  exports: [ILlmProvider, LLM_PROVIDER_LOOKUP],
})
export class LlmModule {}
