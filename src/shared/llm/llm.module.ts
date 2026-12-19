import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DeepSeekProvider } from './deepseek.provider';
import { GeminiProvider } from './gemini.provider';
import { GroqProvider } from './groq.provider';
import { LLM_PROVIDER_LOOKUP, type LlmProviderLookup } from './llm.constants';
import { ILlmProvider } from './llm.provider';
import { createFallbackLlmProvider } from './llm-provider.factory';
import { LlmCallerInterceptor } from './llm-caller.interceptor';
import { ILlmUsageRecorder } from './llm-usage-recorder';
import { PrismaLlmUsageRecorder } from './prisma-llm-usage-recorder';
import { UsageRecordingLlmProvider } from './usage-recording-llm.provider';

@Module({
  providers: [
    GeminiProvider,
    GroqProvider,
    DeepSeekProvider,
    { provide: APP_INTERCEPTOR, useClass: LlmCallerInterceptor },
    { provide: ILlmUsageRecorder, useClass: PrismaLlmUsageRecorder },
    {
      provide: ILlmProvider,
      useFactory: (
        config: ConfigService,
        gemini: GeminiProvider,
        groq: GroqProvider,
        deepseek: DeepSeekProvider,
        recorder: ILlmUsageRecorder,
      ): ILlmProvider =>
        new UsageRecordingLlmProvider(
          createFallbackLlmProvider(config, gemini, groq, deepseek),
          recorder,
        ),
      inject: [
        ConfigService,
        GeminiProvider,
        GroqProvider,
        DeepSeekProvider,
        ILlmUsageRecorder,
      ],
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
