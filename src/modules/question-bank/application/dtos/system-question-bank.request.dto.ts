import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { MAX_QUESTION_CONTENT_LENGTH } from '../../../question-generation/domain/constants/question-generation.constants';
import {
  QuestionDifficulty,
  QuestionDomain,
} from '../../../question-generation/domain/enums/question.enum';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateSystemQuestionRequestDto {
  @ApiProperty({ maxLength: MAX_QUESTION_CONTENT_LENGTH })
  @Transform(trim)
  @IsString({ message: 'content must be a string' })
  @IsNotEmpty({ message: 'content must not be empty' })
  @MaxLength(MAX_QUESTION_CONTENT_LENGTH, {
    message: `content must not exceed ${MAX_QUESTION_CONTENT_LENGTH} characters`,
  })
  content!: string;

  @ApiProperty({ enum: QuestionDomain, enumName: 'QuestionDomain' })
  @IsEnum(QuestionDomain, { message: 'domain must be a valid question domain' })
  domain!: QuestionDomain;

  @ApiProperty({ enum: QuestionDifficulty, enumName: 'QuestionDifficulty' })
  @IsEnum(QuestionDifficulty, {
    message: 'difficulty must be a valid question difficulty',
  })
  difficulty!: QuestionDifficulty;
}

/** Every field optional; the service rejects a body that changes nothing. */
export class UpdateSystemQuestionRequestDto {
  @ApiPropertyOptional({ maxLength: MAX_QUESTION_CONTENT_LENGTH })
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'content must be a string' })
  @IsNotEmpty({ message: 'content must not be empty' })
  @MaxLength(MAX_QUESTION_CONTENT_LENGTH, {
    message: `content must not exceed ${MAX_QUESTION_CONTENT_LENGTH} characters`,
  })
  content?: string;

  @ApiPropertyOptional({ enum: QuestionDomain, enumName: 'QuestionDomain' })
  @IsOptional()
  @IsEnum(QuestionDomain, { message: 'domain must be a valid question domain' })
  domain?: QuestionDomain;

  @ApiPropertyOptional({
    enum: QuestionDifficulty,
    enumName: 'QuestionDifficulty',
  })
  @IsOptional()
  @IsEnum(QuestionDifficulty, {
    message: 'difficulty must be a valid question difficulty',
  })
  difficulty?: QuestionDifficulty;
}
