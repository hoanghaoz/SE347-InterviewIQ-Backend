import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { toHttpException } from '../../../shared/common/app-error.mapper';
import { CommonUserRole } from '../../../shared/common/commonEnum';
import type { JwtPayload } from '../../../shared/common/jwt.payload.interface';
import { PageResult } from '../../../shared/common/pagination';
import { Auth } from '../../../shared/decorators/auth.decorator';
import { User } from '../../../shared/decorators/user.decorator';
import { ApiSuccessResponse } from '../../../shared/response/apiResponse';
import { QuestionBankQueryDto } from '../application/dtos/question-bank.request.dto';
import {
  CreateSystemQuestionRequestDto,
  UpdateSystemQuestionRequestDto,
} from '../application/dtos/system-question-bank.request.dto';
import { AdminSystemQuestionDto } from '../application/dtos/system-question-bank.response.dto';
import { ISystemQuestionBankService } from '../application/interfaces/system-question-bank.service.interface';

// @Auth goes on every method: RolesGuard reads the handler metadata, not the class.
@ApiTags('admin')
@Controller('api/admin/system-questions')
export class AdminSystemQuestionBankController {
  constructor(
    private readonly systemQuestionBankService: ISystemQuestionBankService,
  ) {}

  @Get()
  @Auth([CommonUserRole.ADMIN])
  @ApiOperation({
    summary: 'List the shared question bank (admin table)',
    description: 'Same filters as the user list, plus who created each item.',
  })
  async listAsync(
    @Query() query: QuestionBankQueryDto,
  ): Promise<ApiSuccessResponse<PageResult<AdminSystemQuestionDto>>> {
    const result =
      await this.systemQuestionBankService.listForAdminAsync(query);

    return result.match(
      (data) =>
        new ApiSuccessResponse(
          HttpStatus.OK,
          data,
          'Shared question bank retrieved successfully',
        ),
      (error) => {
        throw toHttpException(error);
      },
    );
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Auth([CommonUserRole.ADMIN])
  @ApiOperation({
    summary: 'Add a question to the shared bank',
    description: 'Fails with 409 when the same question already exists.',
  })
  async createAsync(
    @User() user: JwtPayload,
    @Body() request: CreateSystemQuestionRequestDto,
  ): Promise<ApiSuccessResponse<AdminSystemQuestionDto>> {
    const result = await this.systemQuestionBankService.createAsync(
      user.sub,
      request,
    );

    return result.match(
      (data) =>
        new ApiSuccessResponse(
          HttpStatus.CREATED,
          data,
          'Question added to the shared bank',
        ),
      (error) => {
        throw toHttpException(error);
      },
    );
  }

  @Patch(':itemPublicId')
  @Auth([CommonUserRole.ADMIN])
  @ApiOperation({
    summary: 'Edit a question of the shared bank',
    description:
      'Send only the fields to change. 400 when empty, 404 when missing, 409 when the new content duplicates another question.',
  })
  async updateAsync(
    @Param('itemPublicId', ParseUUIDPipe) itemPublicId: string,
    @Body() request: UpdateSystemQuestionRequestDto,
  ): Promise<ApiSuccessResponse<AdminSystemQuestionDto>> {
    const result = await this.systemQuestionBankService.updateAsync(
      itemPublicId,
      request,
    );

    return result.match(
      (data) =>
        new ApiSuccessResponse(
          HttpStatus.OK,
          data,
          'Shared question updated successfully',
        ),
      (error) => {
        throw toHttpException(error);
      },
    );
  }

  @Delete(':itemPublicId')
  @HttpCode(HttpStatus.OK)
  @Auth([CommonUserRole.ADMIN])
  @ApiOperation({ summary: 'Delete a question from the shared bank' })
  async deleteAsync(
    @Param('itemPublicId', ParseUUIDPipe) itemPublicId: string,
  ): Promise<ApiSuccessResponse<null>> {
    const result =
      await this.systemQuestionBankService.deleteAsync(itemPublicId);

    return result.match(
      () =>
        new ApiSuccessResponse(
          HttpStatus.OK,
          null,
          'Question deleted from the shared bank',
        ),
      (error) => {
        throw toHttpException(error);
      },
    );
  }
}
