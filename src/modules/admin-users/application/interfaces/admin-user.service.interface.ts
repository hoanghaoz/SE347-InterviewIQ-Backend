import type { Result } from 'neverthrow';
import type { AppError } from '../../../../shared/common/errorCode';
import type { PageResult } from '../../../../shared/common/pagination';
import type { AdminUserQueryDto } from '../dtos/admin-user.request.dto';
import type { AdminUserDto } from '../dtos/admin-user.response.dto';

export abstract class IAdminUserService {
  abstract listAsync(
    query: AdminUserQueryDto,
  ): Promise<Result<PageResult<AdminUserDto>, AppError>>;
}
