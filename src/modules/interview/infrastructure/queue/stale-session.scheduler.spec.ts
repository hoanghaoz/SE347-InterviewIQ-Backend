import { err, ok } from 'neverthrow';
import type { PgBoss } from 'pg-boss';
import { AppError, ErrorCode } from '../../../../shared/common/errorCode';
import {
  STALE_SESSION_CRON,
  STALE_SESSION_QUEUE_NAME,
  StaleSessionScheduler,
} from './stale-session.scheduler';

jest.mock('pg-boss', () => ({ PgBoss: class {} }));

describe('StaleSessionScheduler', () => {
  const createQueue = jest.fn();
  const schedule = jest.fn();
  const work = jest.fn();
  const cancelStaleSessionsAsync = jest.fn();
  const scheduler = new StaleSessionScheduler(
    { createQueue, schedule, work } as unknown as PgBoss,
    { cancelStaleSessionsAsync },
  );

  beforeEach(() => {
    [createQueue, schedule, work, cancelStaleSessionsAsync].forEach((m) =>
      m.mockReset(),
    );
  });

  it('creates the queue, schedules the cron and registers a worker', async () => {
    await scheduler.onModuleInit();

    expect(createQueue).toHaveBeenCalledWith(STALE_SESSION_QUEUE_NAME);
    expect(schedule).toHaveBeenCalledWith(
      STALE_SESSION_QUEUE_NAME,
      STALE_SESSION_CRON,
    );
    expect(work).toHaveBeenCalledWith(
      STALE_SESSION_QUEUE_NAME,
      expect.any(Function),
    );
  });

  it('runs the cleanup service when the worker handles a job', async () => {
    cancelStaleSessionsAsync.mockResolvedValue(ok(2));
    await scheduler.onModuleInit();
    const [, handler] = work.mock.calls[0] as [string, () => Promise<void>];

    await expect(handler()).resolves.toBeUndefined();
    expect(cancelStaleSessionsAsync).toHaveBeenCalledTimes(1);
  });

  it('throws when cleanup fails so pg-boss marks the job failed', async () => {
    cancelStaleSessionsAsync.mockResolvedValue(
      err(new AppError(ErrorCode.InternalServerError, 'boom')),
    );

    await expect(scheduler.runCleanup()).rejects.toThrow('boom');
  });
});
