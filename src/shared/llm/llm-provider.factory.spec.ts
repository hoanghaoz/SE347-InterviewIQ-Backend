import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { err, ok } from 'neverthrow';
import { AppError, ErrorCode } from '../common/errorCode';
import type { DeepSeekProvider } from './deepseek.provider';
import type { GeminiProvider } from './gemini.provider';
import type { GroqProvider } from './groq.provider';
import {
  createFallbackLlmProvider,
  resolvePrimaryProviderName,
} from './llm-provider.factory';
import type { LlmProviderName, LlmTextResult } from './llm.types';

const makeConfig = (values: Record<string, string>): ConfigService =>
  ({ get: (key: string) => values[key] }) as unknown as ConfigService;

const makeFake = (provider: LlmProviderName) => ({
  generateText: jest.fn().mockResolvedValue(
    ok({
      text: 'x',
      provider,
      model: 'm',
      latencyMs: 1,
    } satisfies LlmTextResult),
  ),
  generateJson: jest.fn(),
});

describe('resolvePrimaryProviderName', () => {
  let warn: jest.SpyInstance;
  const logger = new Logger('test');

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('defaults to gemini without warning when unset', () => {
    expect(resolvePrimaryProviderName(undefined, logger)).toBe('gemini');
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['gemini', 'gemini'],
    ['groq', 'groq'],
    [' GROQ ', 'groq'],
    ['Gemini', 'gemini'],
    ['deepseek', 'deepseek'],
    ['DeepSeek', 'deepseek'],
  ])('accepts "%s"', (raw, expected) => {
    expect(resolvePrimaryProviderName(raw, logger)).toBe(expected);
  });

  it('falls back to gemini and warns for an unknown value', () => {
    expect(resolvePrimaryProviderName('openai', logger)).toBe('gemini');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('openai'));
  });
});

describe('createFallbackLlmProvider', () => {
  const gemini = makeFake('gemini');
  const groq = makeFake('groq');
  const deepseek = makeFake('deepseek');
  const asProviders = () =>
    [
      gemini as unknown as GeminiProvider,
      groq as unknown as GroqProvider,
      deepseek as unknown as DeepSeekProvider,
    ] as const;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    gemini.generateText.mockClear();
    groq.generateText.mockClear();
    deepseek.generateText.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uses gemini first by default', async () => {
    const [g, q, d] = asProviders();
    const provider = createFallbackLlmProvider(
      makeConfig({ GEMINI_API_KEY: 'a', GROQ_API_KEY: 'b' }),
      g,
      q,
      d,
    );

    await provider.generateText({ prompt: 'hi' });

    expect(gemini.generateText).toHaveBeenCalledTimes(1);
    expect(groq.generateText).not.toHaveBeenCalled();
  });

  it('uses groq first when LLM_PRIMARY_PROVIDER=groq', async () => {
    const [g, q, d] = asProviders();
    const provider = createFallbackLlmProvider(
      makeConfig({
        LLM_PRIMARY_PROVIDER: 'groq',
        GEMINI_API_KEY: 'a',
        GROQ_API_KEY: 'b',
      }),
      g,
      q,
      d,
    );

    await provider.generateText({ prompt: 'hi' });

    expect(groq.generateText).toHaveBeenCalledTimes(1);
    expect(gemini.generateText).not.toHaveBeenCalled();
  });

  it('uses deepseek first and groq as the fallback when LLM_PRIMARY_PROVIDER=deepseek', async () => {
    deepseek.generateText.mockResolvedValueOnce(
      err(new AppError(ErrorCode.InternalServerError, 'down')),
    );
    const [g, q, d] = asProviders();
    const provider = createFallbackLlmProvider(
      makeConfig({
        LLM_PRIMARY_PROVIDER: 'deepseek',
        DEEPSEEK_API_KEY: 'c',
        GROQ_API_KEY: 'b',
      }),
      g,
      q,
      d,
    );

    const result = await provider.generateText({ prompt: 'hi' });

    expect(deepseek.generateText).toHaveBeenCalledTimes(1);
    expect(groq.generateText).toHaveBeenCalledTimes(1);
    expect(gemini.generateText).not.toHaveBeenCalled();
    expect(result._unsafeUnwrap().provider).toBe('groq');
  });

  it('only warns about the keys of the providers in use', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const [g, q, d] = asProviders();

    createFallbackLlmProvider(
      makeConfig({ LLM_PRIMARY_PROVIDER: 'deepseek', GROQ_API_KEY: 'b' }),
      g,
      q,
      d,
    );

    const messages = warn.mock.calls.map((call) => String(call[0]));
    expect(messages).toEqual([
      'DEEPSEEK_API_KEY is not set; DeepSeek calls will fail',
    ]);
  });

  it('warns about each missing API key', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const [g, q, d] = asProviders();

    createFallbackLlmProvider(makeConfig({}), g, q, d);

    const messages = warn.mock.calls.map((call) => String(call[0]));
    expect(messages.some((m) => m.includes('GEMINI_API_KEY'))).toBe(true);
    expect(messages.some((m) => m.includes('GROQ_API_KEY'))).toBe(true);
  });

  it('does not warn when both keys are set', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const [g, q, d] = asProviders();

    createFallbackLlmProvider(
      makeConfig({ GEMINI_API_KEY: 'a', GROQ_API_KEY: 'b' }),
      g,
      q,
      d,
    );

    expect(warn).not.toHaveBeenCalled();
  });
});
