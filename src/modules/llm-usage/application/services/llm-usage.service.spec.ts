import { err, ok } from 'neverthrow';
import { ErrorCode } from '../../../../shared/common/errorCode';
import type {
  ILlmUsageRepository,
  LlmUsageGroupRow,
  LlmUsageLogRow,
} from '../../domain/repositories/llm-usage.repo.interface';
import {
  LlmUsageLogsQueryDto,
  LlmUsageSummaryQueryDto,
} from '../dtos/llm-usage.request.dto';
import { LlmUsageService } from './llm-usage.service';

// The real price table changes with vendor pricing; the service only has to use it.
jest.mock('../../domain/llm-pricing', () => ({
  estimateCostUsd: (
    model: string | null,
    input: number | null,
    output: number | null,
  ) =>
    model === 'priced-model' ? ((input ?? 0) + (output ?? 0)) / 1000 : null,
}));

describe('LlmUsageService', () => {
  const groupUsage = jest.fn<
    ReturnType<ILlmUsageRepository['groupUsage']>,
    Parameters<ILlmUsageRepository['groupUsage']>
  >();
  const listLogs = jest.fn<
    ReturnType<ILlmUsageRepository['listLogs']>,
    Parameters<ILlmUsageRepository['listLogs']>
  >();
  const service = new LlmUsageService({ groupUsage, listLogs });

  const summaryQuery = (days: number) =>
    Object.assign(new LlmUsageSummaryQueryDto(), { days });
  const logsQuery = (override: Partial<LlmUsageLogsQueryDto> = {}) =>
    Object.assign(new LlmUsageLogsQueryDto(), override);

  const rows: LlmUsageGroupRow[] = [
    {
      day: '2026-12-18',
      purpose: 'cv_parse',
      provider: 'gemini',
      model: 'priced-model',
      success: true,
      calls: 4,
      inputTokens: 1000,
      outputTokens: 500,
    },
    {
      day: '2026-12-19',
      purpose: 'scoring',
      provider: 'groq',
      model: 'unpriced-model',
      success: true,
      calls: 2,
      inputTokens: 300,
      outputTokens: 100,
    },
    {
      day: '2026-12-19',
      purpose: 'scoring',
      provider: null,
      model: null,
      success: false,
      calls: 1,
      inputTokens: 0,
      outputTokens: 0,
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-12-19T10:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('getSummaryAsync', () => {
    it('asks the repository for whole UTC days, today included', async () => {
      groupUsage.mockResolvedValue(ok([]));

      const result = await service.getSummaryAsync(summaryQuery(3));

      expect(groupUsage).toHaveBeenCalledWith(
        new Date('2026-12-17T00:00:00.000Z'),
        new Date('2026-12-19T10:00:00.000Z'),
        {},
      );
      const summary = result._unsafeUnwrap();
      expect(summary.from).toBe('2026-12-17T00:00:00.000Z');
      expect(summary.to).toBe('2026-12-19T10:00:00.000Z');
      expect(summary.days).toBe(3);
    });

    it('limits the summary to one user when userPublicId is given', async () => {
      groupUsage.mockResolvedValue(ok([]));
      const userPublicId = '00000000-0000-4000-8000-000000000001';

      await service.getSummaryAsync(
        Object.assign(new LlmUsageSummaryQueryDto(), { days: 3, userPublicId }),
      );

      expect(groupUsage).toHaveBeenCalledWith(
        new Date('2026-12-17T00:00:00.000Z'),
        new Date('2026-12-19T10:00:00.000Z'),
        { userPublicId },
      );
    });

    it('sums totals and counts successful calls that have no price', async () => {
      groupUsage.mockResolvedValue(ok(rows));

      const { totals } = (
        await service.getSummaryAsync(summaryQuery(3))
      )._unsafeUnwrap();

      expect(totals).toEqual({
        calls: 7,
        failedCalls: 1,
        inputTokens: 1300,
        outputTokens: 600,
        estimatedCostUsd: 1.5,
        unpricedCalls: 2,
      });
    });

    it('breaks usage down by purpose, most calls first', async () => {
      groupUsage.mockResolvedValue(ok(rows));

      const { byPurpose } = (
        await service.getSummaryAsync(summaryQuery(3))
      )._unsafeUnwrap();

      expect(byPurpose).toEqual([
        {
          key: 'cv_parse',
          calls: 4,
          failedCalls: 0,
          inputTokens: 1000,
          outputTokens: 500,
          estimatedCostUsd: 1.5,
        },
        {
          key: 'scoring',
          calls: 3,
          failedCalls: 1,
          inputTokens: 300,
          outputTokens: 100,
          estimatedCostUsd: 0,
        },
      ]);
    });

    it("breaks usage down by provider/model, 'none' for fully failed calls", async () => {
      groupUsage.mockResolvedValue(ok(rows));

      const { byModel } = (
        await service.getSummaryAsync(summaryQuery(3))
      )._unsafeUnwrap();

      expect(byModel.map((entry) => [entry.key, entry.calls])).toEqual([
        ['gemini/priced-model', 4],
        ['groq/unpriced-model', 2],
        ['none', 1],
      ]);
      expect(byModel[2].failedCalls).toBe(1);
    });

    it('returns one zero-filled entry per day, oldest first', async () => {
      groupUsage.mockResolvedValue(ok(rows));

      const { daily } = (
        await service.getSummaryAsync(summaryQuery(3))
      )._unsafeUnwrap();

      expect(daily).toEqual([
        {
          day: '2026-12-17',
          calls: 0,
          inputTokens: 0,
          outputTokens: 0,
          estimatedCostUsd: 0,
        },
        {
          day: '2026-12-18',
          calls: 4,
          inputTokens: 1000,
          outputTokens: 500,
          estimatedCostUsd: 1.5,
        },
        {
          day: '2026-12-19',
          calls: 3,
          inputTokens: 300,
          outputTokens: 100,
          estimatedCostUsd: 0,
        },
      ]);
    });

    it('returns an empty, zeroed summary when nothing was recorded', async () => {
      groupUsage.mockResolvedValue(ok([]));

      const summary = (
        await service.getSummaryAsync(summaryQuery(1))
      )._unsafeUnwrap();

      expect(summary.totals.calls).toBe(0);
      expect(summary.byPurpose).toEqual([]);
      expect(summary.byModel).toEqual([]);
      expect(summary.daily).toHaveLength(1);
      expect(summary.daily[0].day).toBe('2026-12-19');
    });

    it('maps a repository failure to a 500 without leaking its message', async () => {
      groupUsage.mockResolvedValue(err(new Error('connection refused')));

      const error = (
        await service.getSummaryAsync(summaryQuery(30))
      )._unsafeUnwrapErr();

      expect(error.code).toBe(ErrorCode.InternalServerError);
      expect(error.message).not.toContain('connection refused');
    });
  });

  describe('listLogsAsync', () => {
    const log = (override: Partial<LlmUsageLogRow> = {}): LlmUsageLogRow => ({
      id: 1,
      createdAt: new Date('2026-12-19T09:00:00.000Z'),
      provider: 'gemini',
      model: 'priced-model',
      purpose: 'cv_parse',
      inputTokens: 1000,
      outputTokens: 1000,
      latencyMs: 900,
      success: true,
      user: {
        publicId: '00000000-0000-4000-8000-000000000001',
        email: 'an@example.com',
        fullName: 'Lê Văn An',
      },
      ...override,
    });

    it('passes pagination and filters, and returns a page with cost per call', async () => {
      listLogs.mockResolvedValue(
        ok({
          items: [log(), log({ id: 2, model: 'unpriced-model' })],
          totalItems: 45,
        }),
      );

      const page = (
        await service.listLogsAsync(
          logsQuery({
            pageNumber: 2,
            pageSize: 20,
            purpose: 'cv_parse',
            success: true,
          }),
        )
      )._unsafeUnwrap();

      expect(listLogs).toHaveBeenCalledWith(
        { pageNumber: 2, pageSize: 20 },
        { purpose: 'cv_parse', success: true },
      );
      expect(page.totalPages).toBe(3);
      expect(page.currentPage).toBe(2);
      expect(page.items[0]).toEqual({
        id: 1,
        createdAt: '2026-12-19T09:00:00.000Z',
        provider: 'gemini',
        model: 'priced-model',
        purpose: 'cv_parse',
        inputTokens: 1000,
        outputTokens: 1000,
        latencyMs: 900,
        success: true,
        user: {
          id: '00000000-0000-4000-8000-000000000001',
          email: 'an@example.com',
          fullName: 'Lê Văn An',
        },
        estimatedCostUsd: 2,
      });
      expect(page.items[1].estimatedCostUsd).toBeNull();
    });

    it('returns user null for a call without a known user', async () => {
      listLogs.mockResolvedValue(
        ok({ items: [log({ user: null })], totalItems: 1 }),
      );

      const page = (await service.listLogsAsync(logsQuery()))._unsafeUnwrap();

      expect(page.items[0].user).toBeNull();
    });

    it('filters the logs by user', async () => {
      listLogs.mockResolvedValue(ok({ items: [], totalItems: 0 }));
      const userPublicId = '00000000-0000-4000-8000-000000000001';

      await service.listLogsAsync(logsQuery({ userPublicId }));

      expect(listLogs).toHaveBeenCalledWith(
        { pageNumber: 1, pageSize: 20 },
        { userPublicId },
      );
    });

    it('gives a failed call no cost even when its model is priced', async () => {
      listLogs.mockResolvedValue(
        ok({ items: [log({ success: false })], totalItems: 1 }),
      );

      const page = (await service.listLogsAsync(logsQuery()))._unsafeUnwrap();

      expect(page.items[0].estimatedCostUsd).toBeNull();
    });

    it('drops an empty purpose filter instead of matching nothing', async () => {
      listLogs.mockResolvedValue(ok({ items: [], totalItems: 0 }));

      await service.listLogsAsync(logsQuery({ purpose: '' }));

      expect(listLogs).toHaveBeenCalledWith(
        { pageNumber: 1, pageSize: 20 },
        {},
      );
    });

    it('maps a repository failure to a 500', async () => {
      listLogs.mockResolvedValue(err(new Error('boom')));

      const error = (
        await service.listLogsAsync(logsQuery())
      )._unsafeUnwrapErr();

      expect(error.code).toBe(ErrorCode.InternalServerError);
    });
  });
});
