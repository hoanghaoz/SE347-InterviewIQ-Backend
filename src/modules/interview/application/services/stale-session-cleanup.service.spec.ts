import { err, ok } from 'neverthrow';
import { ErrorCode } from '../../../../shared/common/errorCode';
import { IInterviewRepository } from '../../domain/repositories/interview.repo.interface';
import { StaleSessionCleanupService } from './stale-session-cleanup.service';

describe('StaleSessionCleanupService', () => {
  const cancelStaleInProgressSessions = jest.fn<
    ReturnType<IInterviewRepository['cancelStaleInProgressSessions']>,
    Parameters<IInterviewRepository['cancelStaleInProgressSessions']>
  >();
  const service = new StaleSessionCleanupService({
    cancelStaleInProgressSessions,
  } as unknown as IInterviewRepository);

  beforeEach(() => cancelStaleInProgressSessions.mockReset());

  it('cancels sessions started more than 24 hours before now', async () => {
    cancelStaleInProgressSessions.mockResolvedValue(ok(3));
    const now = new Date('2026-12-18T12:00:00.000Z');

    const result = await service.cancelStaleSessionsAsync(now);

    expect(result._unsafeUnwrap()).toBe(3);
    expect(cancelStaleInProgressSessions).toHaveBeenCalledWith(
      new Date('2026-12-17T12:00:00.000Z'),
    );
  });

  it('maps repository failures to an internal AppError without leaking details', async () => {
    cancelStaleInProgressSessions.mockResolvedValue(
      err(new Error('connection refused to db-host')),
    );

    const result = await service.cancelStaleSessionsAsync();

    const error = result._unsafeUnwrapErr();
    expect(error.code).toBe(ErrorCode.InternalServerError);
    expect(error.message).not.toContain('db-host');
  });
});
