import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { toHttpException } from '../../../shared/common/app-error.mapper';
import { CommonUserRole } from '../../../shared/common/commonEnum';
import { PageResult } from '../../../shared/common/pagination';
import { Auth } from '../../../shared/decorators/auth.decorator';
import { ApiSuccessResponse } from '../../../shared/response/apiResponse';
import { AdminUserQueryDto } from '../application/dtos/admin-user.request.dto';
import { AdminUserDto } from '../application/dtos/admin-user.response.dto';
import { IAdminUserService } from '../application/interfaces/admin-user.service.interface';

@ApiTags('admin')
@Controller('api/admin/users')
export class AdminUserController {
  constructor(private readonly adminUserService: IAdminUserService) {}

  // @Auth must sit on the method: RolesGuard reads the handler metadata only.
  @Get()
  @Auth([CommonUserRole.ADMIN])
  @ApiOperation({
    summary: 'List users (admin)',
    description:
      'Newest accounts first. Search matches email or full name; optional role filter.',
  })
  async listAsync(
    @Query() query: AdminUserQueryDto,
  ): Promise<ApiSuccessResponse<PageResult<AdminUserDto>>> {
    const result = await this.adminUserService.listAsync(query);

    return result.match(
      (data) =>
        new ApiSuccessResponse(
          HttpStatus.OK,
          data,
          'Users retrieved successfully',
        ),
      (error) => {
        throw toHttpException(error);
      },
    );
  }
}
