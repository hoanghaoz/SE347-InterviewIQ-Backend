import { Logger } from '@nestjs/common';
import type { PrismaService } from '../infrastructure/database/prisma.service';
import type { LlmUsageEntry } from './llm-usage-recorder';
import { PrismaLlmUsageRecorder } from './prisma-llm-usage-recorder';

jest.mock('../infrastructure/database/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

describe('PrismaLlmUsageRecorder', () => {
  const create = jest.fn();
  const findUnique = jest.fn();
  const prisma = {
    llmUsageLog: { create },
    user: { findUnique },
  } as unknown as PrismaService;
  const recorder = new PrismaLlmUsageRecorder(prisma);
  const entry: LlmUsageEntry = {
    provider: 'gemini',
    model: 'm',
    purpose: 'cv_parse',
    inputTokens: 1,
    outputTokens: 2,
    latencyMs: 3,
    success: true,
    userPublicId: null,
  };

  beforeEach(() => jest.clearAllMocks());

  it('writes one row with the entry fields', async () => {
    create.mockResolvedValue({});
    await recorder.record(entry);
    expect(findUnique).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith({
      data: {
        provider: 'gemini',
        model: 'm',
        purpose: 'cv_parse',
        inputTokens: 1,
        outputTokens: 2,
        latencyMs: 3,
        success: true,
        userId: null,
      },
    });
  });

  it('stores the internal user id looked up from the publicId', async () => {
    findUnique.mockResolvedValue({ id: 7 });
    create.mockResolvedValue({});

    await recorder.record({ ...entry, userPublicId: 'pub-1' });

    expect(findUnique).toHaveBeenCalledWith({
      where: { publicId: 'pub-1' },
      select: { id: true },
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 7 }) as unknown,
    });
  });

  it('still writes the row with userId null when the user is unknown', async () => {
    findUnique.mockResolvedValue(null);
    create.mockResolvedValue({});

    await recorder.record({ ...entry, userPublicId: 'gone' });

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: null }) as unknown,
    });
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
