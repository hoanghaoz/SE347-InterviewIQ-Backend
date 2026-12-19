import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CommonUserRole } from '../../../../shared/common/commonEnum';

export const DEFAULT_ADMIN_USER_PAGE_SIZE = 20;
export const MAX_ADMIN_USER_PAGE_SIZE = 100;
export const MAX_ADMIN_USER_SEARCH_LENGTH = 100;

export class AdminUserQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'pageNumber must be an integer' })
  @Min(1, { message: 'pageNumber must be at least 1' })
  pageNumber: number = 1;

  @ApiPropertyOptional({
    default: DEFAULT_ADMIN_USER_PAGE_SIZE,
    minimum: 1,
    maximum: MAX_ADMIN_USER_PAGE_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'pageSize must be an integer' })
  @Min(1, { message: 'pageSize must be at least 1' })
  @Max(MAX_ADMIN_USER_PAGE_SIZE, {
    message: `pageSize must not exceed ${MAX_ADMIN_USER_PAGE_SIZE}`,
  })
  pageSize: number = DEFAULT_ADMIN_USER_PAGE_SIZE;

  @ApiPropertyOptional({
    maxLength: MAX_ADMIN_USER_SEARCH_LENGTH,
    description: 'Case-insensitive text matched against email and full name',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'search must be a string' })
  @MaxLength(MAX_ADMIN_USER_SEARCH_LENGTH, {
    message: `search must not exceed ${MAX_ADMIN_USER_SEARCH_LENGTH} characters`,
  })
  search?: string;

  @ApiPropertyOptional({ enum: CommonUserRole, enumName: 'CommonUserRole' })
  @IsOptional()
  @IsEnum(CommonUserRole, { message: 'role must be USER or ADMIN' })
  role?: CommonUserRole;
}
