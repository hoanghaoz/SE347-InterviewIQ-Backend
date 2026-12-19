import type { Result } from 'neverthrow';
import type { AppError } from '../../../../shared/common/errorCode';
import type { PageResult } from '../../../../shared/common/pagination';
import type {
  LlmUsageLogsQueryDto,
  LlmUsageSummaryQueryDto,
} from '../dtos/llm-usage.request.dto';
import type {
  LlmUsageLogDto,
  LlmUsageSummaryDto,
} from '../dtos/llm-usage.response.dto';

export abstract class ILlmUsageService {
  abstract getSummaryAsync(
    query: LlmUsageSummaryQueryDto,
  ): Promise<Result<LlmUsageSummaryDto, AppError>>;

  abstract listLogsAsync(
    query: LlmUsageLogsQueryDto,
  ): Promise<Result<PageResult<LlmUsageLogDto>, AppError>>;
}
