import { Logger } from '@nestjs/common';
import type { PrismaService } from '../infrastructure/database/prisma.service';
import type { LlmUsageEntry } from './llm-usage-recorder';
import { PrismaLlmUsageRecorder } from './prisma-llm-usage-recorder';

jest.mock('../infrastructure/database/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

describe('PrismaLlmUsageRecorder', () => {
  const create = jest.fn();
  const prisma = { llmUsageLog: { create } } as unknown as PrismaService;
  const recorder = new PrismaLlmUsageRecorder(prisma);
  const entry: LlmUsageEntry = {
    provider: 'gemini',
    model: 'm',
    purpose: 'cv_parse',
    inputTokens: 1,
    outputTokens: 2,
    latencyMs: 3,
    success: true,
  };

  beforeEach(() => jest.clearAllMocks());

  it('writes one row with the entry fields', async () => {
    create.mockResolvedValue({});
    await recorder.record(entry);
    expect(create).toHaveBeenCalledWith({ data: { ...entry } });
  });

  it('swallows and logs a write error', async () => {
    create.mockRejectedValue(new Error('db down'));
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    await expect(recorder.record(entry)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
