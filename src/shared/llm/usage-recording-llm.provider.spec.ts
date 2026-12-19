import { Logger } from '@nestjs/common';
import { err, ok } from 'neverthrow';
import { AppError, ErrorCode } from '../common/errorCode';
import type { LlmUsageEntry } from './llm-usage-recorder';
import { ILlmUsageRecorder } from './llm-usage-recorder';
import { ILlmProvider } from './llm.provider';
import type { LlmJsonResult, LlmTextResult } from './llm.types';
import { UsageRecordingLlmProvider } from './usage-recording-llm.provider';

describe('UsageRecordingLlmProvider', () => {
  const generateText = jest.fn<
    ReturnType<ILlmProvider['generateText']>,
    Parameters<ILlmProvider['generateText']>
  >();
  const generateJson = jest.fn();
  const inner = { generateText, generateJson } as unknown as ILlmProvider;
  const record = jest.fn<Promise<void>, [LlmUsageEntry]>();
  const recorder: ILlmUsageRecorder = { record };
  const provider = new UsageRecordingLlmProvider(inner, recorder);

  const textResult: LlmTextResult = {
    text: 'hello',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    latencyMs: 812,
    usage: { inputTokens: 120, outputTokens: 30 },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    record.mockResolvedValue(undefined);
  });

  it('is an ILlmProvider, so it can be bound to the ILlmProvider token', () => {
    expect(provider).toBeInstanceOf(ILlmProvider);
  });

  it('returns the inner text result untouched and records its usage', async () => {
    generateText.mockResolvedValue(ok(textResult));

    const result = await provider.generateText({
      prompt: 'hi',
      purpose: 'cv_parse',
    });

    expect(result._unsafeUnwrap()).toBe(textResult);
    expect(generateText).toHaveBeenCalledWith({
      prompt: 'hi',
      purpose: 'cv_parse',
    });
    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      purpose: 'cv_parse',
      inputTokens: 120,
      outputTokens: 30,
      latencyMs: 812,
      success: true,
    });
  });

  it('records a JSON call with the latency reported by the vendor', async () => {
    const jsonResult: LlmJsonResult<{ score: number }> = {
      data: { score: 7 },
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      latencyMs: 230,
      usage: { inputTokens: 900, outputTokens: 60 },
    };
    generateJson.mockResolvedValue(ok(jsonResult));

    const result = await provider.generateJson<{ score: number }>({
      prompt: 'score it',
      schema: { type: 'object' },
      purpose: 'scoring',
    });

    expect(result._unsafeUnwrap()).toBe(jsonResult);
    expect(record).toHaveBeenCalledWith({
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      purpose: 'scoring',
      inputTokens: 900,
      outputTokens: 60,
      latencyMs: 230,
      success: true,
    });
  });

  it('stores null tokens when the vendor reports no usage', async () => {
    generateText.mockResolvedValue(ok({ ...textResult, usage: undefined }));

    await provider.generateText({ prompt: 'hi', purpose: 'cv_parse' });

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ inputTokens: null, outputTokens: null }),
    );
  });

  it("labels a call without purpose as 'unknown'", async () => {
    generateText.mockResolvedValue(ok(textResult));

    await provider.generateText({ prompt: 'hi' });

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'unknown' }),
    );
  });

  it('records a failed call with no provider and returns the same error', async () => {
    const failure = new AppError(ErrorCode.InternalServerError, 'LLM down');
    generateText.mockResolvedValue(err(failure));

    const result = await provider.generateText({
      prompt: 'hi',
      purpose: 'question_generation',
    });

    expect(result._unsafeUnwrapErr()).toBe(failure);
    expect(record).toHaveBeenCalledTimes(1);
    const entry = record.mock.calls[0][0];
    expect(entry).toMatchObject({
      provider: null,
      model: null,
      purpose: 'question_generation',
      inputTokens: null,
      outputTokens: null,
      success: false,
    });
    expect(Number.isInteger(entry.latencyMs)).toBe(true);
    expect(entry.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('still returns the result when recording fails, and logs a warning', async () => {
    generateText.mockResolvedValue(ok(textResult));
    record.mockRejectedValue(new Error('db down'));
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    const result = await provider.generateText({
      prompt: 'hi',
      purpose: 'cv_parse',
    });

    expect(result._unsafeUnwrap()).toBe(textResult);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('never puts the prompt or the output in the recorded entry', async () => {
    generateText.mockResolvedValue(ok(textResult));

    await provider.generateText({
      prompt: 'secret CV text',
      systemPrompt: 'system',
      purpose: 'cv_parse',
    });

    const serialized = JSON.stringify(record.mock.calls[0][0]);
    expect(serialized).not.toContain('secret CV text');
    expect(serialized).not.toContain('hello');
  });
});
