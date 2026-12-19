import { CommonUserRole } from '../../../shared/common/commonEnum';
import { PrismaService } from '../../../shared/infrastructure/database/prisma.service';
import { AdminUserRepository, escapeLikePattern } from './admin-user.repo';

jest.mock('../../../shared/infrastructure/database/prisma.service', () => ({
  PrismaService: class {},
}));

describe('escapeLikePattern', () => {
  it('escapes wildcards and the escape character', () => {
    expect(escapeLikePattern('100%_\\')).toBe('100\\%\\_\\\\');
  });
});

describe('AdminUserRepository', () => {
  type FindManyArgs = {
    where: unknown;
    skip: number;
    take: number;
    orderBy: unknown[];
    select: {
      _count: { select: { interviewSessions: unknown } };
    } & Record<string, unknown>;
  };
  const findMany = jest.fn<Promise<unknown>, [FindManyArgs]>();
  const count = jest.fn();
  const repository = new AdminUserRepository({
    user: { findMany, count },
  } as unknown as PrismaService);

  const dbRow = {
    publicId: 'u1',
    email: 'an@example.com',
    fullName: 'An',
    avatarUrl: null,
    role: 'USER',
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    _count: { cvs: 2, interviewSessions: 5 },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    findMany.mockResolvedValue([dbRow]);
    count.mockResolvedValue(1);
  });

  it('maps rows, counts and paginates newest first', async () => {
    const result = await repository.listUsers(
      { pageNumber: 3, pageSize: 10 },
      {},
    );

    expect(result._unsafeUnwrap()).toEqual({
      items: [
        {
          publicId: 'u1',
          email: 'an@example.com',
          fullName: 'An',
          avatarUrl: null,
          role: 'USER',
          createdAt: dbRow.createdAt,
          cvCount: 2,
          interviewCount: 5,
        },
      ],
      totalItems: 1,
    });
    const args = findMany.mock.calls[0][0];
    expect(args.skip).toBe(20);
    expect(args.take).toBe(10);
    expect(args.orderBy[0]).toEqual({ createdAt: 'desc' });
    expect(args.where).toEqual({});
    expect(count).toHaveBeenCalledWith({ where: {} });
  });

  it('never selects the password hash and ignores soft-deleted sessions', async () => {
    await repository.listUsers({ pageNumber: 1, pageSize: 20 }, {});

    const { select } = findMany.mock.calls[0][0];
    expect(select).not.toHaveProperty('passwordHash');
    expect(select._count.select.interviewSessions).toEqual({
      where: { deletedAt: null },
    });
  });

  it('searches email or name literally and filters by role, with the same where for count', async () => {
    await repository.listUsers(
      { pageNumber: 1, pageSize: 20 },
      { search: '50%_', role: CommonUserRole.ADMIN },
    );

    const where = {
      role: 'ADMIN',
      OR: [
        { email: { contains: '50\\%\\_', mode: 'insensitive' } },
        { fullName: { contains: '50\\%\\_', mode: 'insensitive' } },
      ],
    };
    expect(findMany.mock.calls[0][0].where).toEqual(where);
    expect(count).toHaveBeenCalledWith({ where });
  });

  it('returns an error Result instead of throwing', async () => {
    findMany.mockRejectedValue(new Error('db down'));

    const result = await repository.listUsers(
      { pageNumber: 1, pageSize: 20 },
      {},
    );

    expect(result.isErr()).toBe(true);
  });
});
