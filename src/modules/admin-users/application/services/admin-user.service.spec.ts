import { err, ok } from 'neverthrow';
import { CommonUserRole } from '../../../../shared/common/commonEnum';
import { ErrorCode } from '../../../../shared/common/errorCode';
import type {
  AdminUserRow,
  IAdminUserRepository,
} from '../../domain/repositories/admin-user.repo.interface';
import { AdminUserQueryDto } from '../dtos/admin-user.request.dto';
import { AdminUserService } from './admin-user.service';

describe('AdminUserService', () => {
  const listUsers = jest.fn<
    ReturnType<IAdminUserRepository['listUsers']>,
    Parameters<IAdminUserRepository['listUsers']>
  >();
  const service = new AdminUserService({ listUsers });

  const row: AdminUserRow = {
    publicId: '00000000-0000-4000-8000-000000000001',
    email: 'an@example.com',
    fullName: 'Lê Văn An',
    avatarUrl: null,
    role: CommonUserRole.USER,
    createdAt: new Date('2026-12-01T03:00:00.000Z'),
    cvCount: 2,
    interviewCount: 5,
  };
  const query = (override: Partial<AdminUserQueryDto> = {}) =>
    Object.assign(new AdminUserQueryDto(), override);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('maps rows to the response shape and builds the page metadata', async () => {
    listUsers.mockResolvedValue(ok({ items: [row], totalItems: 41 }));

    const page = (
      await service.listAsync(query({ pageNumber: 2, pageSize: 20 }))
    )._unsafeUnwrap();

    expect(page.items).toEqual([
      {
        id: row.publicId,
        email: 'an@example.com',
        fullName: 'Lê Văn An',
        avatarUrl: null,
        role: 'USER',
        createdAt: '2026-12-01T03:00:00.000Z',
        cvCount: 2,
        interviewCount: 5,
      },
    ]);
    expect(page.totalPages).toBe(3);
    expect(page.currentPage).toBe(2);
    expect(page.hasNext).toBe(true);
  });

  it('never exposes the password hash or the internal id', async () => {
    listUsers.mockResolvedValue(
      ok({
        items: [
          { ...row, passwordHash: 'x', id: 9 } as unknown as AdminUserRow,
        ],
        totalItems: 1,
      }),
    );

    const page = (await service.listAsync(query()))._unsafeUnwrap();

    expect(page.items[0]).not.toHaveProperty('passwordHash');
    expect(page.items[0].id).toBe(row.publicId);
  });

  it('forwards pagination, search and role', async () => {
    listUsers.mockResolvedValue(ok({ items: [], totalItems: 0 }));

    await service.listAsync(
      query({
        pageNumber: 3,
        pageSize: 50,
        search: 'an',
        role: CommonUserRole.ADMIN,
      }),
    );

    expect(listUsers).toHaveBeenCalledWith(
      { pageNumber: 3, pageSize: 50 },
      { search: 'an', role: CommonUserRole.ADMIN },
    );
  });

  it('treats a blank search as no search', async () => {
    listUsers.mockResolvedValue(ok({ items: [], totalItems: 0 }));

    await service.listAsync(query({ search: '' }));

    expect(listUsers).toHaveBeenCalledWith({ pageNumber: 1, pageSize: 20 }, {});
  });

  it('sanitizes repository failures', async () => {
    listUsers.mockResolvedValue(err(new Error('database secret')));

    const error = (await service.listAsync(query()))._unsafeUnwrapErr();

    expect(error.code).toBe(ErrorCode.InternalServerError);
    expect(error.message).not.toContain('database secret');
  });
});
