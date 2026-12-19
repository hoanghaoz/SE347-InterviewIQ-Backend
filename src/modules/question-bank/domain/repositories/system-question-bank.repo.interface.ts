import type { Result } from 'neverthrow';
import type { PaginationRequest } from '../../../../shared/common/pagination';
import type {
  QuestionDifficulty,
  QuestionDomain,
} from '../../../question-generation/domain/enums/question.enum';
import type { QuestionBankFilter } from './question-bank.repo.interface';

/** A question of the shared bank curated by admins. */
export type SystemQuestionData = {
  readonly publicId: string;
  readonly content: string;
  readonly domain: QuestionDomain;
  readonly difficulty: QuestionDifficulty;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  /** Email of the admin who created it; null when that account is gone. Admin views only. */
  readonly createdByEmail: string | null;
};

export type SystemQuestionPage = {
  readonly items: SystemQuestionData[];
  readonly totalItems: number;
};

export type NewSystemQuestion = {
  readonly content: string;
  /** SHA-256 of the normalized content (see question-content.ts). */
  readonly contentHash: string;
  readonly domain: QuestionDomain;
  readonly difficulty: QuestionDifficulty;
  /** publicId of the admin creating it (the access token `sub`). */
  readonly createdByPublicId: string;
};

/** Absent field = unchanged. content and contentHash always come together. */
export type SystemQuestionPatch = {
  readonly content?: string;
  readonly contentHash?: string;
  readonly domain?: QuestionDomain;
  readonly difficulty?: QuestionDifficulty;
};

export abstract class ISystemQuestionBankRepository {
  /** Newest first. Same filter semantics as the personal bank. */
  abstract listItems(
    pagination: PaginationRequest,
    filter: QuestionBankFilter,
  ): Promise<Result<SystemQuestionPage, Error>>;

  /** Unknown ids are left out of the result; order is not guaranteed. */
  abstract getItemsByPublicIds(
    itemPublicIds: string[],
  ): Promise<Result<SystemQuestionData[], Error>>;

  /** Fails with SystemQuestionDuplicateError when the content already exists. */
  abstract createItem(
    item: NewSystemQuestion,
  ): Promise<Result<SystemQuestionData, Error>>;

  /**
   * ok(null) when no item has this publicId.
   * Fails with SystemQuestionDuplicateError when the new content belongs to another item.
   */
  abstract updateItem(
    itemPublicId: string,
    patch: SystemQuestionPatch,
  ): Promise<Result<SystemQuestionData | null, Error>>;

  /** ok(false) when no item has this publicId. */
  abstract deleteItem(itemPublicId: string): Promise<Result<boolean, Error>>;
}
