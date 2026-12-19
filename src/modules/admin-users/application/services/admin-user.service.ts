import { Injectable, Logger } from '@nestjs/common';
import { err, ok, type Result } from 'neverthrow';
import { AppError, ErrorCode } from '../../../../shared/common/errorCode';
import { PageResult } from '../../../../shared/common/pagination';
import {
  IAdminUserRepository,
  type AdminUserFilter,
  type AdminUserRow,
} from '../../domain/repositories/admin-user.repo.interface';
import { AdminUserQueryDto } from '../dtos/admin-user.request.dto';
import { AdminUserDto } from '../dtos/admin-user.response.dto';
import { IAdminUserService } from '../interfaces/admin-user.service.interface';

@Injectable()
export class AdminUserService extends IAdminUserService {
  private readonly logger = new Logger(AdminUserService.name);

  constructor(private readonly repo: IAdminUserRepository) {
    super();
  }

  async listAsync(
    query: AdminUserQueryDto,
  ): Promise<Result<PageResult<AdminUserDto>, AppError>> {
    const filter: { search?: string; role?: AdminUserFilter['role'] } = {};
    const search = query.search?.trim();
    if (search) filter.search = search;
    if (query.role) filter.role = query.role;

    const result = await this.repo.listUsers(
      { pageNumber: query.pageNumber, pageSize: query.pageSize },
      filter,
    );
    if (result.isErr()) {
      this.logger.error('Failed to list users', result.error.stack);
      return err(
        new AppError(
          ErrorCode.InternalServerError,
          'Could not retrieve users right now',
        ),
      );
    }

    const { items, totalItems } = result.value;
    return ok(
      new PageResult(
        items.map((row) => this.toDto(row)),
        totalItems,
        query.pageNumber,
        query.pageNumber,
        query.pageSize,
      ),
    );
  }

  private toDto(row: AdminUserRow): AdminUserDto {
    return {
      id: row.publicId,
      email: row.email,
      fullName: row.fullName,
      avatarUrl: row.avatarUrl,
      role: row.role,
      createdAt: row.createdAt.toISOString(),
      cvCount: row.cvCount,
      interviewCount: row.interviewCount,
    };
  }
}
