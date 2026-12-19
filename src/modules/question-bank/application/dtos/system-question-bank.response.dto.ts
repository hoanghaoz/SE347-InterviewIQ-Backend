import type {
  QuestionDifficulty,
  QuestionDomain,
} from '../../../question-generation/domain/enums/question.enum';

/**
 * What a regular user sees of the shared bank: same shape as QuestionBankItemDto
 * (id = publicId, ISO dates) so the frontend can reuse its bank item type, and no
 * information about admins.
 */
export class SystemQuestionDto {
  id!: string;
  content!: string;
  domain!: QuestionDomain;
  difficulty!: QuestionDifficulty;
  /** ISO 8601 */
  createdAt!: string;
  /** ISO 8601 */
  updatedAt!: string;
}

export class AdminSystemQuestionDto extends SystemQuestionDto {
  createdByEmail!: string | null;
}
