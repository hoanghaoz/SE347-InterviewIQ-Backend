import { Injectable } from '@nestjs/common';
import { err, ok, type Result } from 'neverthrow';
import { AppError, ErrorCode } from '../../../../shared/common/errorCode';
import { STALE_SESSION_MAX_AGE_HOURS } from '../../domain/constants/interview-session.constants';
import { IInterviewRepository } from '../../domain/repositories/interview.repo.interface';
import { IStaleSessionCleanupService } from '../interfaces/stale-session-cleanup.service.interface';

const MS_PER_HOUR = 60 * 60 * 1000;

@Injectable()
export class StaleSessionCleanupService implements IStaleSessionCleanupService {
  constructor(private readonly interviewRepo: IInterviewRepository) {}

  async cancelStaleSessionsAsync(
    now: Date = new Date(),
  ): Promise<Result<number, AppError>> {
    const cutoff = new Date(
      now.getTime() - STALE_SESSION_MAX_AGE_HOURS * MS_PER_HOUR,
    );
    const result =
      await this.interviewRepo.cancelStaleInProgressSessions(cutoff);
    if (result.isErr()) {
      return err(
        new AppError(
          ErrorCode.InternalServerError,
          'Failed to cancel stale interview sessions',
        ),
      );
    }
    return ok(result.value);
  }
}
