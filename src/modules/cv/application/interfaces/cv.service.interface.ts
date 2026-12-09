import { Result } from 'neverthrow';
import { AppError } from '../../../../shared/common/errorCode';
import {
  CreateCvRequestDto,
  UpdateParsedDataRequestDto,
} from '../dtos/cv.request.dto';
import {
  CvFileUrlResponseDto,
  CvParseResponseDto,
  CvResponseDto,
  CvSignedParamsResponseDto,
  CvSummaryResponseDto,
} from '../dtos/cv.response.dto';

export abstract class ICvService {
  abstract createSignedParamsAsync(
    userPublicId: string,
  ): Promise<Result<CvSignedParamsResponseDto, AppError>>;

  abstract createCvAsync(
    userPublicId: string,
    request: CreateCvRequestDto,
  ): Promise<Result<CvResponseDto, AppError>>;

  abstract getCvsAsync(
    userPublicId: string,
  ): Promise<Result<CvSummaryResponseDto[], AppError>>;

  abstract getCvAsync(
    userPublicId: string,
    cvPublicId: string,
  ): Promise<Result<CvResponseDto, AppError>>;

  abstract getCvFileUrlAsync(
    userPublicId: string,
    cvPublicId: string,
  ): Promise<Result<CvFileUrlResponseDto, AppError>>;

  abstract parseCvAsync(
    userPublicId: string,
    cvPublicId: string,
  ): Promise<Result<CvParseResponseDto, AppError>>;

  abstract replaceCvFileAsync(
    userPublicId: string,
    cvPublicId: string,
    request: CreateCvRequestDto,
  ): Promise<Result<CvResponseDto, AppError>>;

  abstract deleteCvAsync(
    userPublicId: string,
    cvPublicId: string,
  ): Promise<Result<void, AppError>>;

  abstract updateParsedDataAsync(
    userPublicId: string,
    cvPublicId: string,
    request: UpdateParsedDataRequestDto,
  ): Promise<Result<CvResponseDto, AppError>>;
}
