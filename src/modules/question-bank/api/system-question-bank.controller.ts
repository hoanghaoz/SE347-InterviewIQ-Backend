import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { toHttpException } from '../../../shared/common/app-error.mapper';
import { CommonUserRole } from '../../../shared/common/commonEnum';
import { PageResult } from '../../../shared/common/pagination';
import { Auth } from '../../../shared/decorators/auth.decorator';
import { ApiSuccessResponse } from '../../../shared/response/apiResponse';
import { QuestionBankQueryDto } from '../application/dtos/question-bank.request.dto';
import { SystemQuestionDto } from '../application/dtos/system-question-bank.response.dto';
import { ISystemQuestionBankService } from '../application/interfaces/system-question-bank.service.interface';

// Read side of the shared bank. Mounted under api/question-bank/system; the personal bank
// controller only has GET / and DELETE :itemPublicId, so nothing shadows this route.
@ApiTags('question-bank')
@Controller('api/question-bank/system')
export class SystemQuestionBankController {
  constructor(
    private readonly systemQuestionBankService: ISystemQuestionBankService,
  ) {}

  @Get()
  @Auth([CommonUserRole.ADMIN, CommonUserRole.USER])
  @ApiOperation({
    summary: 'List the shared question bank',
    description:
      'Questions curated by admins, newest first. Filter by domain, difficulty and a case-insensitive text search.',
  })
  async listAsync(
    @Query() query: QuestionBankQueryDto,
  ): Promise<ApiSuccessResponse<PageResult<SystemQuestionDto>>> {
    const result = await this.systemQuestionBankService.listAsync(query);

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
}
