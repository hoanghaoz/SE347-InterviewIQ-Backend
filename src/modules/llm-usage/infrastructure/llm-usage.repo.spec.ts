import { Logger } from '@nestjs/common';
import type { PrismaService } from '../../../shared/infrastructure/database/prisma.service';
import { LlmUsageRepository } from './llm-usage.repo';

jest.mock('../../../shared/infrastructure/database/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

describe('LlmUsageRepository', () => {
  const queryRaw = jest.fn();
  const findMany = jest.fn();
  const count = jest.fn();
  const prisma = {
    $queryRaw: queryRaw,
    llmUsageLog: { findMany, count },
  } as unknown as PrismaService;
  const repo = new LlmUsageRepository(prisma);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it('converts bigint sums to numbers', async () => {
    queryRaw.mockResolvedValue([
      {
        day: '2026-12-19',
        purpose: 'scoring',
        provider: 'groq',
        model: 'm',
        success: true,
        calls: 3n,
        input_tokens: 100n,
        output_tokens: 20n,
      },
    ]);

    const rows = (
      await repo.groupUsage(new Date(0), new Date(1000), {})
    )._unsafeUnwrap();

    expect(rows).toEqual([
      {
        day: '2026-12-19',
        purpose: 'scoring',
        provider: 'groq',
        model: 'm',
        success: true,
        calls: 3,
        inputTokens: 100,
        outputTokens: 20,
      },
    ]);
  });

  it('returns an error Result instead of throwing', async () => {
    queryRaw.mockRejectedValue(new Error('boom'));
    const result = await repo.groupUsage(new Date(0), new Date(1000), {});
    expect(result._unsafeUnwrapErr().message).toBe('boom');
  });

  it('adds a parameterized user condition when filtering by user', async () => {
    queryRaw.mockResolvedValue([]);
    const userPublicId = '00000000-0000-4000-8000-000000000001';

    await repo.groupUsage(new Date(0), new Date(1000), { userPublicId });

    const call = queryRaw.mock.calls[0] as unknown[];
    expect(call).toContain(userPublicId);
    expect((call[0] as string[]).join('?')).toContain('user_id');
  });

  it('lists newest first with filters and paging', async () => {
    findMany.mockResolvedValue([]);
    count.mockResolvedValue(0);

    await repo.listLogs(
      { pageNumber: 3, pageSize: 10 },
      { purpose: 'scoring', success: false },
    );

    expect(findMany).toHaveBeenCalledWith({
      where: { purpose: 'scoring', success: false },
      include: {
        user: { select: { publicId: true, email: true, fullName: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: 20,
      take: 10,
    });
  });

  it('filters the logs by user publicId', async () => {
    findMany.mockResolvedValue([]);
    count.mockResolvedValue(0);

    await repo.listLogs(
      { pageNumber: 1, pageSize: 10 },
      { userPublicId: 'u-1' },
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { user: { publicId: 'u-1' } } }),
    );
  });

  it('returns an error Result when listing fails', async () => {
    findMany.mockRejectedValue(new Error('down'));
    count.mockResolvedValue(0);
    expect(
      (await repo.listLogs({ pageNumber: 1, pageSize: 5 }, {})).isErr(),
    ).toBe(true);
  });
});
