import { err, ok } from 'neverthrow';
import { ErrorCode } from '../../../../shared/common/errorCode';
import {
  QuestionDifficulty,
  QuestionDomain,
} from '../../../question-generation/domain/enums/question.enum';
import { SystemQuestionDuplicateError } from '../../domain/errors/system-question-bank.error';
import { hashQuestionContent } from '../../domain/question-content';
import type {
  ISystemQuestionBankRepository,
  SystemQuestionData,
} from '../../domain/repositories/system-question-bank.repo.interface';
import { QuestionBankQueryDto } from '../dtos/question-bank.request.dto';
import {
  CreateSystemQuestionRequestDto,
  UpdateSystemQuestionRequestDto,
} from '../dtos/system-question-bank.request.dto';
import { SystemQuestionBankService } from './system-question-bank.service';

describe('SystemQuestionBankService', () => {
  const listItems = jest.fn<
    ReturnType<ISystemQuestionBankRepository['listItems']>,
    Parameters<ISystemQuestionBankRepository['listItems']>
  >();
  const getItemsByPublicIds = jest.fn<
    ReturnType<ISystemQuestionBankRepository['getItemsByPublicIds']>,
    Parameters<ISystemQuestionBankRepository['getItemsByPublicIds']>
  >();
  const createItem = jest.fn<
    ReturnType<ISystemQuestionBankRepository['createItem']>,
    Parameters<ISystemQuestionBankRepository['createItem']>
  >();
  const updateItem = jest.fn<
    ReturnType<ISystemQuestionBankRepository['updateItem']>,
    Parameters<ISystemQuestionBankRepository['updateItem']>
  >();
  const deleteItem = jest.fn<
    ReturnType<ISystemQuestionBankRepository['deleteItem']>,
    Parameters<ISystemQuestionBankRepository['deleteItem']>
  >();
  const service = new SystemQuestionBankService({
    listItems,
    getItemsByPublicIds,
    createItem,
    updateItem,
    deleteItem,
  });

  const adminId = '00000000-0000-4000-8000-0000000000aa';
  const itemId = '00000000-0000-4000-8000-000000000010';
  const item: SystemQuestionData = {
    publicId: itemId,
    content: 'Explain the event loop in Node.js.',
    domain: QuestionDomain.TECHNICAL,
    difficulty: QuestionDifficulty.MEDIUM,
    createdAt: new Date('2026-12-19T08:00:00.000Z'),
    updatedAt: new Date('2026-12-19T08:30:00.000Z'),
    createdByEmail: 'admin@example.com',
  };
  const query = (override: Partial<QuestionBankQueryDto> = {}) =>
    Object.assign(new QuestionBankQueryDto(), override);
  const createBody = (override: Partial<CreateSystemQuestionRequestDto> = {}) =>
    Object.assign(new CreateSystemQuestionRequestDto(), {
      content: item.content,
      domain: item.domain,
      difficulty: item.difficulty,
      ...override,
    });
  const updateBody = (override: Partial<UpdateSystemQuestionRequestDto> = {}) =>
    Object.assign(new UpdateSystemQuestionRequestDto(), override);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('listAsync (any user)', () => {
    it('passes pagination and filters and hides who created each item', async () => {
      listItems.mockResolvedValue(ok({ items: [item], totalItems: 41 }));

      const page = (
        await service.listAsync(
          query({
            pageNumber: 2,
            pageSize: 20,
            domain: QuestionDomain.TECHNICAL,
            difficulty: QuestionDifficulty.MEDIUM,
            search: 'event loop',
          }),
        )
      )._unsafeUnwrap();

      expect(listItems).toHaveBeenCalledWith(
        { pageNumber: 2, pageSize: 20 },
        {
          domain: QuestionDomain.TECHNICAL,
          difficulty: QuestionDifficulty.MEDIUM,
          search: 'event loop',
        },
      );
      expect(page.totalPages).toBe(3);
      expect(page.currentPage).toBe(2);
      expect(page.items).toHaveLength(1);
      expect(page.items[0]).toEqual({
        id: itemId,
        content: item.content,
        domain: item.domain,
        difficulty: item.difficulty,
        createdAt: '2026-12-19T08:00:00.000Z',
        updatedAt: '2026-12-19T08:30:00.000Z',
      });
      expect(page.items[0]).not.toHaveProperty('createdByEmail');
      expect(page.items[0]).not.toHaveProperty('publicId');
    });

    it('drops an empty search instead of matching nothing', async () => {
      listItems.mockResolvedValue(ok({ items: [], totalItems: 0 }));

      await service.listAsync(query({ search: '' }));

      expect(listItems.mock.calls[0][1]).toEqual({});
    });

    it('maps a repository failure to a 500', async () => {
      listItems.mockResolvedValue(err(new Error('db down')));

      const error = (await service.listAsync(query()))._unsafeUnwrapErr();

      expect(error.code).toBe(ErrorCode.InternalServerError);
      expect(error.message).not.toContain('db down');
    });
  });

  describe('listForAdminAsync', () => {
    it('includes the email of the admin who created the item', async () => {
      listItems.mockResolvedValue(ok({ items: [item], totalItems: 1 }));

      const page = (await service.listForAdminAsync(query()))._unsafeUnwrap();

      expect(page.items[0].createdByEmail).toBe('admin@example.com');
    });
  });

  describe('createAsync', () => {
    it('stores the content with its normalized hash and the creating admin', async () => {
      createItem.mockResolvedValue(ok(item));

      const created = (
        await service.createAsync(adminId, createBody())
      )._unsafeUnwrap();

      expect(createItem).toHaveBeenCalledWith({
        content: item.content,
        contentHash: hashQuestionContent(item.content),
        domain: item.domain,
        difficulty: item.difficulty,
        createdByPublicId: adminId,
      });
      expect(created).toMatchObject({
        id: itemId,
        createdByEmail: 'admin@example.com',
      });
    });

    it('returns 409 when the same question is already in the shared bank', async () => {
      createItem.mockResolvedValue(err(new SystemQuestionDuplicateError()));

      const error = (
        await service.createAsync(adminId, createBody())
      )._unsafeUnwrapErr();

      expect(error.code).toBe(ErrorCode.Conflict);
    });

    it('maps any other failure to a 500', async () => {
      createItem.mockResolvedValue(err(new Error('db down')));

      const error = (
        await service.createAsync(adminId, createBody())
      )._unsafeUnwrapErr();

      expect(error.code).toBe(ErrorCode.InternalServerError);
    });
  });

  describe('updateAsync', () => {
    it('rejects a body that changes nothing without touching the repository', async () => {
      const error = (
        await service.updateAsync(itemId, updateBody())
      )._unsafeUnwrapErr();

      expect(error.code).toBe(ErrorCode.BadRequest);
      expect(updateItem).not.toHaveBeenCalled();
    });

    it('sends new content together with its hash', async () => {
      updateItem.mockResolvedValue(ok(item));

      await service.updateAsync(
        itemId,
        updateBody({ content: 'What is a closure?' }),
      );

      expect(updateItem).toHaveBeenCalledWith(itemId, {
        content: 'What is a closure?',
        contentHash: hashQuestionContent('What is a closure?'),
      });
    });

    it('sends only the fields that change', async () => {
      updateItem.mockResolvedValue(ok(item));

      const updated = (
        await service.updateAsync(
          itemId,
          updateBody({ difficulty: QuestionDifficulty.HARD }),
        )
      )._unsafeUnwrap();

      expect(updateItem).toHaveBeenCalledWith(itemId, {
        difficulty: QuestionDifficulty.HARD,
      });
      expect(updated.id).toBe(itemId);
    });

    it('returns 404 when the item does not exist', async () => {
      updateItem.mockResolvedValue(ok(null));

      const error = (
        await service.updateAsync(
          itemId,
          updateBody({ domain: QuestionDomain.BEHAVIORAL }),
        )
      )._unsafeUnwrapErr();

      expect(error.code).toBe(ErrorCode.NotFound);
    });

    it('returns 409 when the new content duplicates another item', async () => {
      updateItem.mockResolvedValue(err(new SystemQuestionDuplicateError()));

      const error = (
        await service.updateAsync(itemId, updateBody({ content: 'dup' }))
      )._unsafeUnwrapErr();

      expect(error.code).toBe(ErrorCode.Conflict);
    });
  });

  describe('deleteAsync', () => {
    it('deletes an existing item', async () => {
      deleteItem.mockResolvedValue(ok(true));

      const result = await service.deleteAsync(itemId);

      expect(result.isOk()).toBe(true);
      expect(deleteItem).toHaveBeenCalledWith(itemId);
    });

    it('returns 404 when the item does not exist', async () => {
      deleteItem.mockResolvedValue(ok(false));

      const error = (await service.deleteAsync(itemId))._unsafeUnwrapErr();

      expect(error.code).toBe(ErrorCode.NotFound);
    });

    it('maps a repository failure to a 500', async () => {
      deleteItem.mockResolvedValue(err(new Error('db down')));

      const error = (await service.deleteAsync(itemId))._unsafeUnwrapErr();

      expect(error.code).toBe(ErrorCode.InternalServerError);
    });
  });
});
