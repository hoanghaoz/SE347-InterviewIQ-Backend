import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DeepSeekProvider } from './deepseek.provider';
import { FallbackLlmProvider } from './fallback-llm.provider';
import { GeminiProvider } from './gemini.provider';
import { GroqProvider } from './groq.provider';
import { LLM_PROVIDER_LOOKUP, type LlmProviderLookup } from './llm.constants';
import { LlmModule } from './llm.module';
import { ILlmUsageRecorder } from './llm-usage-recorder';
import { UsageRecordingLlmProvider } from './usage-recording-llm.provider';
import { ILlmProvider } from './llm.provider';

jest.mock('../infrastructure/database/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

describe('LlmModule', () => {
  it('binds ILlmProvider to the usage-recording fallback provider and exposes the lookup', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ GEMINI_API_KEY: 'g', GROQ_API_KEY: 'q' })],
        }),
        LlmModule,
      ],
    })
      .overrideProvider(ILlmUsageRecorder)
      .useValue({ record: jest.fn() })
      .compile();

    const provider = moduleRef.get(ILlmProvider);
    const lookup = moduleRef.get<LlmProviderLookup>(LLM_PROVIDER_LOOKUP);

    expect(provider).toBeInstanceOf(UsageRecordingLlmProvider);
    expect((provider as unknown as { inner: unknown }).inner).toBeInstanceOf(
      FallbackLlmProvider,
    );
    expect(lookup.gemini).toBeInstanceOf(GeminiProvider);
    expect(lookup.groq).toBeInstanceOf(GroqProvider);
    expect(lookup.deepseek).toBeInstanceOf(DeepSeekProvider);
  });
});
