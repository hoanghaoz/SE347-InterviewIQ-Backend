import { Injectable, Logger } from '@nestjs/common';
import { err, ok, type Result } from 'neverthrow';
import { AppError, ErrorCode } from '../../../../shared/common/errorCode';
import { PageResult } from '../../../../shared/common/pagination';
import { SystemQuestionDuplicateError } from '../../domain/errors/system-question-bank.error';
import { hashQuestionContent } from '../../domain/question-content';
import {
  ISystemQuestionBankRepository,
  type SystemQuestionData,
  type SystemQuestionPatch,
} from '../../domain/repositories/system-question-bank.repo.interface';
import type { QuestionBankQueryDto } from '../dtos/question-bank.request.dto';
import type {
  CreateSystemQuestionRequestDto,
  UpdateSystemQuestionRequestDto,
} from '../dtos/system-question-bank.request.dto';
import type {
  AdminSystemQuestionDto,
  SystemQuestionDto,
} from '../dtos/system-question-bank.response.dto';
import { ISystemQuestionBankService } from '../interfaces/system-question-bank.service.interface';

const DUPLICATE_MESSAGE =
  'A question with the same content already exists in the shared bank';

function toUserDto(item: SystemQuestionData): SystemQuestionDto {
  return {
    id: item.publicId,
    content: item.content,
    domain: item.domain,
    difficulty: item.difficulty,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

function toAdminDto(item: SystemQuestionData): AdminSystemQuestionDto {
  return { ...toUserDto(item), createdByEmail: item.createdByEmail };
}

@Injectable()
export class SystemQuestionBankService extends ISystemQuestionBankService {
  private readonly logger = new Logger(SystemQuestionBankService.name);

  constructor(private readonly repo: ISystemQuestionBankRepository) {
    super();
  }

  async listAsync(
    query: QuestionBankQueryDto,
  ): Promise<Result<PageResult<SystemQuestionDto>, AppError>> {
    return this.listPageAsync(query, toUserDto);
  }

  async listForAdminAsync(
    query: QuestionBankQueryDto,
  ): Promise<Result<PageResult<AdminSystemQuestionDto>, AppError>> {
    return this.listPageAsync(query, toAdminDto);
  }

  async createAsync(
    adminPublicId: string,
    request: CreateSystemQuestionRequestDto,
  ): Promise<Result<AdminSystemQuestionDto, AppError>> {
    const created = await this.repo.createItem({
      content: request.content,
      contentHash: hashQuestionContent(request.content),
      domain: request.domain,
      difficulty: request.difficulty,
      createdByPublicId: adminPublicId,
    });
    if (created.isErr()) {
      return err(this.toAppError(created.error, 'create'));
    }
    return ok(toAdminDto(created.value));
  }

  async updateAsync(
    itemPublicId: string,
    request: UpdateSystemQuestionRequestDto,
  ): Promise<Result<AdminSystemQuestionDto, AppError>> {
    const patch: {
      -readonly [K in keyof SystemQuestionPatch]: SystemQuestionPatch[K];
    } = {};
    if (request.content !== undefined) {
      patch.content = request.content;
      patch.contentHash = hashQuestionContent(request.content);
    }
    if (request.domain !== undefined) patch.domain = request.domain;
    if (request.difficulty !== undefined) {
      patch.difficulty = request.difficulty;
    }
    if (Object.keys(patch).length === 0) {
      return err(
        new AppError(
          ErrorCode.BadRequest,
          'Provide at least one field to update',
        ),
      );
    }

    const updated = await this.repo.updateItem(itemPublicId, patch);
    if (updated.isErr()) {
      return err(this.toAppError(updated.error, 'update'));
    }
    if (updated.value === null) {
      return err(new AppError(ErrorCode.NotFound, 'Question not found'));
    }
    return ok(toAdminDto(updated.value));
  }

  async deleteAsync(itemPublicId: string): Promise<Result<void, AppError>> {
    const deleted = await this.repo.deleteItem(itemPublicId);
    if (deleted.isErr()) {
      return err(this.toAppError(deleted.error, 'delete'));
    }
    if (!deleted.value) {
      return err(new AppError(ErrorCode.NotFound, 'Question not found'));
    }
    return ok(undefined);
  }

  private async listPageAsync<T>(
    query: QuestionBankQueryDto,
    map: (item: SystemQuestionData) => T,
  ): Promise<Result<PageResult<T>, AppError>> {
    const result = await this.repo.listItems(
      { pageNumber: query.pageNumber, pageSize: query.pageSize },
      {
        ...(query.domain === undefined ? {} : { domain: query.domain }),
        ...(query.difficulty === undefined
          ? {}
          : { difficulty: query.difficulty }),
        // A blank search (trimmed to '') means no filter.
        ...(query.search ? { search: query.search } : {}),
      },
    );
    if (result.isErr()) {
      return err(this.toAppError(result.error, 'list'));
    }
    const page = result.value;
    return ok(
      new PageResult(
        page.items.map(map),
        page.totalItems,
        query.pageNumber,
        query.pageNumber,
        query.pageSize,
      ),
    );
  }

  private toAppError(error: Error, action: string): AppError {
    if (error instanceof SystemQuestionDuplicateError) {
      return new AppError(ErrorCode.Conflict, DUPLICATE_MESSAGE);
    }
    this.logger.error(`${action} shared question failed: ${error.message}`);
    return new AppError(
      ErrorCode.InternalServerError,
      `Failed to ${action} the shared question`,
    );
  }
}
