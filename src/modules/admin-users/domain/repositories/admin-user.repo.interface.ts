import type { Result } from 'neverthrow';
import type { CommonUserRole } from '../../../../shared/common/commonEnum';
import type { PaginationRequest } from '../../../../shared/common/pagination';

/** One row of the admin user table. Never carries the password hash. */
export type AdminUserRow = {
  readonly publicId: string;
  readonly email: string;
  readonly fullName: string;
  readonly avatarUrl: string | null;
  readonly role: CommonUserRole;
  readonly createdAt: Date;
  readonly cvCount: number;
  /** Sessions not soft-deleted. */
  readonly interviewCount: number;
};

export type AdminUserFilter = {
  /** Trimmed, non-empty; matches email OR full name, case-insensitive, literally (no LIKE wildcards). */
  readonly search?: string;
  readonly role?: CommonUserRole;
};

export type AdminUserPage = {
  readonly items: AdminUserRow[];
  readonly totalItems: number;
};

export abstract class IAdminUserRepository {
  /** Newest accounts first. */
  abstract listUsers(
    pagination: PaginationRequest,
    filter: AdminUserFilter,
  ): Promise<Result<AdminUserPage, Error>>;
}
