import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsUUID,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const DEFAULT_USAGE_DAYS = 30;
export const MAX_USAGE_DAYS = 90;
export const DEFAULT_USAGE_LOG_PAGE_SIZE = 20;
export const MAX_USAGE_LOG_PAGE_SIZE = 100;

export class LlmUsageSummaryQueryDto {
  @ApiPropertyOptional({
    description: 'Number of UTC days to cover, today included',
    default: DEFAULT_USAGE_DAYS,
    minimum: 1,
    maximum: MAX_USAGE_DAYS,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'days must be an integer' })
  @Min(1, { message: 'days must be at least 1' })
  @Max(MAX_USAGE_DAYS, { message: `days must not exceed ${MAX_USAGE_DAYS}` })
  days: number = DEFAULT_USAGE_DAYS;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Only calls made for this user (publicId)',
  })
  @IsOptional()
  @IsUUID('all', { message: 'userPublicId must be a UUID' })
  userPublicId?: string;
}

export class LlmUsageLogsQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'pageNumber must be an integer' })
  @Min(1, { message: 'pageNumber must be at least 1' })
  pageNumber: number = 1;

  @ApiPropertyOptional({
    default: DEFAULT_USAGE_LOG_PAGE_SIZE,
    minimum: 1,
    maximum: MAX_USAGE_LOG_PAGE_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'pageSize must be an integer' })
  @Min(1, { message: 'pageSize must be at least 1' })
  @Max(MAX_USAGE_LOG_PAGE_SIZE, {
    message: `pageSize must not exceed ${MAX_USAGE_LOG_PAGE_SIZE}`,
  })
  pageSize: number = DEFAULT_USAGE_LOG_PAGE_SIZE;

  @ApiPropertyOptional({ description: 'Only calls with this purpose label' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'purpose must be a string' })
  @MaxLength(50, { message: 'purpose must not exceed 50 characters' })
  purpose?: string;

  @ApiPropertyOptional({ description: 'true = only successful calls' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean({ message: 'success must be true or false' })
  success?: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Only calls made for this user (publicId)',
  })
  @IsOptional()
  @IsUUID('all', { message: 'userPublicId must be a UUID' })
  userPublicId?: string;
}
