import { Injectable } from '@nestjs/common';
import { err, ok, type Result } from 'neverthrow';
import type { Prisma } from '../../../../generated/prisma/client';
import type { PaginationRequest } from '../../../shared/common/pagination';
import { PrismaService } from '../../../shared/infrastructure/database/prisma.service';
import type { CommonUserRole } from '../../../shared/common/commonEnum';
import {
  IAdminUserRepository,
  type AdminUserFilter,
  type AdminUserPage,
} from '../domain/repositories/admin-user.repo.interface';

// Prisma passes `contains` to LIKE without escaping `%` and `_`; escape them (and `\`) so
// the admin's search text is always matched literally.
export function escapeLikePattern(text: string): string {
  return text.replace(/[\\%_]/g, '\\$&');
}

@Injectable()
export class AdminUserRepository extends IAdminUserRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listUsers(
    pagination: PaginationRequest,
    filter: AdminUserFilter,
  ): Promise<Result<AdminUserPage, Error>> {
    try {
      const where: Prisma.UserWhereInput = {};
      if (filter.role) where.role = filter.role;
      if (filter.search) {
        const contains = escapeLikePattern(filter.search);
        where.OR = [
          { email: { contains, mode: 'insensitive' } },
          { fullName: { contains, mode: 'insensitive' } },
        ];
      }

      const [rows, totalItems] = await Promise.all([
        this.prisma.user.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (pagination.pageNumber - 1) * pagination.pageSize,
          take: pagination.pageSize,
          select: {
            publicId: true,
            email: true,
            fullName: true,
            avatarUrl: true,
            role: true,
            createdAt: true,
            _count: {
              select: {
                cvs: true,
                interviewSessions: { where: { deletedAt: null } },
              },
            },
          },
        }),
        this.prisma.user.count({ where }),
      ]);

      return ok({
        items: rows.map((row) => ({
          publicId: row.publicId,
          email: row.email,
          fullName: row.fullName,
          avatarUrl: row.avatarUrl,
          role: row.role as CommonUserRole,
          createdAt: row.createdAt,
          cvCount: row._count.cvs,
          interviewCount: row._count.interviewSessions,
        })),
        totalItems,
      });
    } catch (error) {
      return err(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
