import { Injectable, Logger } from '@nestjs/common';
import { err, ok, type Result } from 'neverthrow';
import {
  QuestionDifficulty as PrismaQuestionDifficulty,
  QuestionDomain as PrismaQuestionDomain,
} from '../../../../generated/prisma/enums';
import type { PaginationRequest } from '../../../shared/common/pagination';
import { PrismaService } from '../../../shared/infrastructure/database/prisma.service';
import {
  QuestionDifficulty,
  QuestionDomain,
} from '../../question-generation/domain/enums/question.enum';
import { SystemQuestionDuplicateError } from '../domain/errors/system-question-bank.error';
import type { QuestionBankFilter } from '../domain/repositories/question-bank.repo.interface';
import {
  ISystemQuestionBankRepository,
  type NewSystemQuestion,
  type SystemQuestionData,
  type SystemQuestionPage,
  type SystemQuestionPatch,
} from '../domain/repositories/system-question-bank.repo.interface';
import { escapeLikePattern } from './question-bank.repo';

const SELECT = {
  publicId: true,
  content: true,
  domain: true,
  difficulty: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { email: true } },
} as const;

type Row = {
  publicId: string;
  content: string;
  domain: keyof typeof QuestionDomain;
  difficulty: keyof typeof QuestionDifficulty;
  createdAt: Date;
  updatedAt: Date;
  createdBy: { email: string } | null;
};

function toData(row: Row): SystemQuestionData {
  return {
    publicId: row.publicId,
    content: row.content,
    domain: QuestionDomain[row.domain],
    difficulty: QuestionDifficulty[row.difficulty],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    createdByEmail: row.createdBy?.email ?? null,
  };
}

function errorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String(error.code)
    : undefined;
}

@Injectable()
export class SystemQuestionBankRepository extends ISystemQuestionBankRepository {
  private readonly logger = new Logger(SystemQuestionBankRepository.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listItems(
    pagination: PaginationRequest,
    filter: QuestionBankFilter,
  ): Promise<Result<SystemQuestionPage, Error>> {
    try {
      const { pageNumber, pageSize } = pagination;
      const where = {
        ...(filter.domain === undefined
          ? {}
          : { domain: PrismaQuestionDomain[filter.domain] }),
        ...(filter.difficulty === undefined
          ? {}
          : { difficulty: PrismaQuestionDifficulty[filter.difficulty] }),
        ...(filter.search === undefined
          ? {}
          : {
              content: {
                contains: escapeLikePattern(filter.search),
                mode: 'insensitive' as const,
              },
            }),
      };
      const [rows, totalItems] = await Promise.all([
        this.prisma.systemQuestionBankItem.findMany({
          where,
          skip: (pageNumber - 1) * pageSize,
          take: pageSize,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: SELECT,
        }),
        this.prisma.systemQuestionBankItem.count({ where }),
      ]);
      return ok({ items: rows.map(toData), totalItems });
    } catch (error) {
      this.logger.error(`listItems failed: ${(error as Error).message}`);
      return err(new Error('Failed to list the shared question bank'));
    }
  }

  async getItemsByPublicIds(
    itemPublicIds: string[],
  ): Promise<Result<SystemQuestionData[], Error>> {
    try {
      const rows = await this.prisma.systemQuestionBankItem.findMany({
        where: { publicId: { in: itemPublicIds } },
        select: SELECT,
      });
      return ok(rows.map(toData));
    } catch (error) {
      this.logger.error(
        `getItemsByPublicIds failed: ${(error as Error).message}`,
      );
      return err(new Error('Failed to load the shared question bank items'));
    }
  }

  async createItem(
    item: NewSystemQuestion,
  ): Promise<Result<SystemQuestionData, Error>> {
    try {
      const row = await this.prisma.systemQuestionBankItem.create({
        data: {
          content: item.content,
          contentHash: item.contentHash,
          domain: PrismaQuestionDomain[item.domain],
          difficulty: PrismaQuestionDifficulty[item.difficulty],
          createdBy: { connect: { publicId: item.createdByPublicId } },
        },
        select: SELECT,
      });
      return ok(toData(row));
    } catch (error) {
      if (errorCode(error) === 'P2002') {
        return err(new SystemQuestionDuplicateError());
      }
      this.logger.error(`createItem failed: ${(error as Error).message}`);
      return err(new Error('Failed to create the shared question'));
    }
  }

  async updateItem(
    itemPublicId: string,
    patch: SystemQuestionPatch,
  ): Promise<Result<SystemQuestionData | null, Error>> {
    try {
      const row = await this.prisma.systemQuestionBankItem.update({
        where: { publicId: itemPublicId },
        data: {
          ...(patch.content === undefined ? {} : { content: patch.content }),
          ...(patch.contentHash === undefined
            ? {}
            : { contentHash: patch.contentHash }),
          ...(patch.domain === undefined
            ? {}
            : { domain: PrismaQuestionDomain[patch.domain] }),
          ...(patch.difficulty === undefined
            ? {}
            : { difficulty: PrismaQuestionDifficulty[patch.difficulty] }),
        },
        select: SELECT,
      });
      return ok(toData(row));
    } catch (error) {
      const code = errorCode(error);
      if (code === 'P2025') return ok(null);
      if (code === 'P2002') return err(new SystemQuestionDuplicateError());
      this.logger.error(`updateItem failed: ${(error as Error).message}`);
      return err(new Error('Failed to update the shared question'));
    }
  }

  async deleteItem(itemPublicId: string): Promise<Result<boolean, Error>> {
    try {
      const { count } = await this.prisma.systemQuestionBankItem.deleteMany({
        where: { publicId: itemPublicId },
      });
      return ok(count > 0);
    } catch (error) {
      this.logger.error(`deleteItem failed: ${(error as Error).message}`);
      return err(new Error('Failed to delete the shared question'));
    }
  }
}
