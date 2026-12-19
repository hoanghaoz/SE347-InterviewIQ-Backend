import type { Result } from 'neverthrow';
import type { AppError } from '../../../../shared/common/errorCode';
import type { PageResult } from '../../../../shared/common/pagination';
import type { QuestionBankQueryDto } from '../dtos/question-bank.request.dto';
import type {
  CreateSystemQuestionRequestDto,
  UpdateSystemQuestionRequestDto,
} from '../dtos/system-question-bank.request.dto';
import type {
  AdminSystemQuestionDto,
  SystemQuestionDto,
} from '../dtos/system-question-bank.response.dto';

export abstract class ISystemQuestionBankService {
  /** For any signed-in user. */
  abstract listAsync(
    query: QuestionBankQueryDto,
  ): Promise<Result<PageResult<SystemQuestionDto>, AppError>>;

  /** Admin table: same list plus who created each item. */
  abstract listForAdminAsync(
    query: QuestionBankQueryDto,
  ): Promise<Result<PageResult<AdminSystemQuestionDto>, AppError>>;

  abstract createAsync(
    adminPublicId: string,
    request: CreateSystemQuestionRequestDto,
  ): Promise<Result<AdminSystemQuestionDto, AppError>>;

  abstract updateAsync(
    itemPublicId: string,
    request: UpdateSystemQuestionRequestDto,
  ): Promise<Result<AdminSystemQuestionDto, AppError>>;

  abstract deleteAsync(itemPublicId: string): Promise<Result<void, AppError>>;
}
