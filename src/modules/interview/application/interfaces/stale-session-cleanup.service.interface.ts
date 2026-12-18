import type { Result } from 'neverthrow';
import type { AppError } from '../../../../shared/common/errorCode';

export abstract class IStaleSessionCleanupService {
  abstract cancelStaleSessionsAsync(
    now?: Date,
  ): Promise<Result<number, AppError>>;
}
