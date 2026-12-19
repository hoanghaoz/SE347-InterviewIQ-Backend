import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { toHttpException } from '../../../shared/common/app-error.mapper';
import { CommonUserRole } from '../../../shared/common/commonEnum';
import type { PageResult } from '../../../shared/common/pagination';
import { Auth } from '../../../shared/decorators/auth.decorator';
import { ApiSuccessResponse } from '../../../shared/response/apiResponse';
import {
  LlmUsageLogsQueryDto,
  LlmUsageSummaryQueryDto,
} from '../application/dtos/llm-usage.request.dto';
import {
  LlmUsageLogDto,
  LlmUsageSummaryDto,
} from '../application/dtos/llm-usage.response.dto';
import { ILlmUsageService } from '../application/interfaces/llm-usage.service.interface';

// Thin admin-only controller. @Auth is repeated per method on purpose:
// RolesGuard reads @Roles from the handler, not the class.
@ApiTags('admin')
@Controller('api/admin/llm-usage')
export class LlmUsageController {
  constructor(private readonly usageService: ILlmUsageService) {}

  @Get('summary')
  @Auth([CommonUserRole.ADMIN])
  @ApiOperation({ summary: 'LLM token usage and estimated cost (UTC days)' })
  @ApiOkResponse({ type: LlmUsageSummaryDto })
  async getSummaryAsync(
    @Query() query: LlmUsageSummaryQueryDto,
  ): Promise<ApiSuccessResponse<LlmUsageSummaryDto>> {
    const result = await this.usageService.getSummaryAsync(query);
    return result.match(
      (dto) =>
        new ApiSuccessResponse(
          HttpStatus.OK,
          dto,
          'LLM usage summary retrieved successfully',
        ),
      (error) => {
        throw toHttpException(error);
      },
    );
  }

  @Get('logs')
  @Auth([CommonUserRole.ADMIN])
  @ApiOperation({ summary: 'LLM call log, newest first' })
  @ApiOkResponse({ type: LlmUsageLogDto, isArray: true })
  async listLogsAsync(
    @Query() query: LlmUsageLogsQueryDto,
  ): Promise<ApiSuccessResponse<PageResult<LlmUsageLogDto>>> {
    const result = await this.usageService.listLogsAsync(query);
    return result.match(
      (page) =>
        new ApiSuccessResponse(
          HttpStatus.OK,
          page,
          'LLM usage logs retrieved successfully',
        ),
      (error) => {
        throw toHttpException(error);
      },
    );
  }
}
