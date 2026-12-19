import type { CommonUserRole } from '../../../../shared/common/commonEnum';

export class AdminUserDto {
  /** publicId */
  id!: string;
  email!: string;
  fullName!: string;
  avatarUrl!: string | null;
  role!: CommonUserRole;
  /** ISO 8601 */
  createdAt!: string;
  cvCount!: number;
  interviewCount!: number;
}
