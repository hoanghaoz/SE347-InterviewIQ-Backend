import { PrismaService } from '../../../shared/infrastructure/database/prisma.service';
import {
  QuestionDifficulty,
  QuestionDomain,
} from '../../question-generation/domain/enums/question.enum';
import { SystemQuestionDuplicateError } from '../domain/errors/system-question-bank.error';
import { SystemQuestionBankRepository } from './system-question-bank.repo';

jest.mock('../../../shared/infrastructure/database/prisma.service', () => ({
  PrismaService: class {},
}));

describe('SystemQuestionBankRepository', () => {
  const findMany = jest.fn<Promise<unknown>, [Record<string, unknown>]>();
  const count = jest.fn();
  const create = jest.fn<Promise<unknown>, [Record<string, unknown>]>();
  const update = jest.fn<Promise<unknown>, [Record<string, unknown>]>();
  const deleteMany = jest.fn();
  const repository = new SystemQuestionBankRepository({
    systemQuestionBankItem: { findMany, count, create, update, deleteMany },
  } as unknown as PrismaService);
  const row = {
    publicId: 'item-1',
    content: 'Explain the event loop.',
    domain: 'TECHNICAL',
    difficulty: 'MEDIUM',
    createdAt: new Date('2026-12-19T08:00:00.000Z'),
    updatedAt: new Date('2026-12-19T08:30:00.000Z'),
    createdBy: { email: 'admin@example.com' },
  };

  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('listItems', () => {
    it('lists newest first with an escaped, case-insensitive search', async () => {
      findMany.mockResolvedValue([row]);
      count.mockResolvedValue(21);

      const page = (
        await repository.listItems(
          { pageNumber: 2, pageSize: 20 },
          {
            domain: QuestionDomain.TECHNICAL,
            difficulty: QuestionDifficulty.MEDIUM,
            search: '100%',
          },
        )
      )._unsafeUnwrap();

      const args = findMany.mock.calls[0][0];
      expect(args.where).toEqual({
        domain: 'TECHNICAL',
        difficulty: 'MEDIUM',
        content: { contains: '100\\%', mode: 'insensitive' },
      });
      expect(args.skip).toBe(20);
      expect(args.take).toBe(20);
      expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
      expect((args.select as Record<string, unknown>).createdBy).toEqual({
        select: { email: true },
      });
      expect(page.totalItems).toBe(21);
      expect(page.items[0]).toEqual({
        publicId: 'item-1',
        content: row.content,
        domain: QuestionDomain.TECHNICAL,
        difficulty: QuestionDifficulty.MEDIUM,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        createdByEmail: 'admin@example.com',
      });
    });

    it('returns a null email when the creator account is gone', async () => {
      findMany.mockResolvedValue([{ ...row, createdBy: null }]);
      count.mockResolvedValue(1);

      const page = (
        await repository.listItems({ pageNumber: 1, pageSize: 20 }, {})
      )._unsafeUnwrap();

      expect(page.items[0].createdByEmail).toBeNull();
      expect(findMany.mock.calls[0][0].where).toEqual({});
    });

    it('returns an Err without leaking the database error', async () => {
      findMany.mockRejectedValue(new Error('connection refused'));
      count.mockResolvedValue(0);

      const error = (
        await repository.listItems({ pageNumber: 1, pageSize: 20 }, {})
      )._unsafeUnwrapErr();

      expect(error.message).not.toContain('connection refused');
    });
  });

  describe('getItemsByPublicIds', () => {
    it('loads the given ids', async () => {
      findMany.mockResolvedValue([row]);

      const items = (
        await repository.getItemsByPublicIds(['item-1'])
      )._unsafeUnwrap();

      expect(findMany.mock.calls[0][0].where).toEqual({
        publicId: { in: ['item-1'] },
      });
      expect(items).toHaveLength(1);
    });
  });

  describe('createItem', () => {
    const input = {
      content: row.content,
      contentHash: 'a'.repeat(64),
      domain: QuestionDomain.TECHNICAL,
      difficulty: QuestionDifficulty.MEDIUM,
      createdByPublicId: 'admin-1',
    };

    it('connects the creating admin by publicId', async () => {
      create.mockResolvedValue(row);

      const created = (await repository.createItem(input))._unsafeUnwrap();

      expect(create.mock.calls[0][0].data).toEqual({
        content: row.content,
        contentHash: input.contentHash,
        domain: 'TECHNICAL',
        difficulty: 'MEDIUM',
        createdBy: { connect: { publicId: 'admin-1' } },
      });
      expect(created.publicId).toBe('item-1');
    });

    it('maps a unique violation to SystemQuestionDuplicateError', async () => {
      create.mockRejectedValue({ code: 'P2002' });

      const error = (await repository.createItem(input))._unsafeUnwrapErr();

      expect(error).toBeInstanceOf(SystemQuestionDuplicateError);
    });

    it('maps any other failure to a generic error', async () => {
      create.mockRejectedValue(new Error('boom'));

      const error = (await repository.createItem(input))._unsafeUnwrapErr();

      expect(error).not.toBeInstanceOf(SystemQuestionDuplicateError);
      expect(error.message).not.toContain('boom');
    });
  });

  describe('updateItem', () => {
    it('updates only the given fields', async () => {
      update.mockResolvedValue(row);

      await repository.updateItem('item-1', {
        difficulty: QuestionDifficulty.HARD,
      });

      expect(update.mock.calls[0][0].where).toEqual({ publicId: 'item-1' });
      expect(update.mock.calls[0][0].data).toEqual({ difficulty: 'HARD' });
    });

    it('returns ok(null) for a missing item', async () => {
      update.mockRejectedValue({ code: 'P2025' });

      const result = await repository.updateItem('x', {
        domain: QuestionDomain.TECHNICAL,
      });

      expect(result._unsafeUnwrap()).toBeNull();
    });

    it('maps a unique violation to SystemQuestionDuplicateError', async () => {
      update.mockRejectedValue({ code: 'P2002' });

      const error = (
        await repository.updateItem('item-1', {
          content: 'dup',
          contentHash: 'b'.repeat(64),
        })
      )._unsafeUnwrapErr();

      expect(error).toBeInstanceOf(SystemQuestionDuplicateError);
    });
  });

  describe('deleteItem', () => {
    it('returns true when a row was deleted', async () => {
      deleteMany.mockResolvedValue({ count: 1 });
      expect((await repository.deleteItem('item-1'))._unsafeUnwrap()).toBe(
        true,
      );
    });

    it('returns false when nothing matched', async () => {
      deleteMany.mockResolvedValue({ count: 0 });
      expect((await repository.deleteItem('item-1'))._unsafeUnwrap()).toBe(
        false,
      );
    });

    it('returns an Err on failure', async () => {
      deleteMany.mockRejectedValue(new Error('boom'));
      expect((await repository.deleteItem('item-1')).isErr()).toBe(true);
    });
  });
});
