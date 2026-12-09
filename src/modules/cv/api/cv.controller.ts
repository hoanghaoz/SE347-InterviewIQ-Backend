import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { toHttpException } from '../../../shared/common/app-error.mapper';
import { CommonUserRole } from '../../../shared/common/commonEnum';
import type { JwtPayload } from '../../../shared/common/jwt.payload.interface';
import { Auth } from '../../../shared/decorators/auth.decorator';
import { User } from '../../../shared/decorators/user.decorator';
import { ApiSuccessResponse } from '../../../shared/response/apiResponse';
import {
  CreateCvRequestDto,
  UpdateParsedDataRequestDto,
} from '../application/dtos/cv.request.dto';
import {
  CvFileUrlResponseDto,
  CvParseResponseDto,
  CvResponseDto,
  CvSignedParamsResponseDto,
  CvSummaryResponseDto,
} from '../application/dtos/cv.response.dto';
import { ICvService } from '../application/interfaces/cv.service.interface';

// Thin controller: read input, call the service, turn Result into HTTP.
// @Auth is repeated on every route on purpose: RolesGuard reads @Roles from the
// handler (method), not the class, so a class-level @Auth makes every route 403.
@Controller('api/cvs')
export class CvController {
  constructor(private readonly cvService: ICvService) {}

  // Step 1 of the upload: permission to upload one PDF straight to Cloudinary.
  @Post('signed-params')
  @HttpCode(HttpStatus.OK)
  @Auth([CommonUserRole.ADMIN, CommonUserRole.USER])
  async createSignedParamsAsync(
    @User() user: JwtPayload,
  ): Promise<ApiSuccessResponse<CvSignedParamsResponseDto>> {
    const result = await this.cvService.createSignedParamsAsync(user.sub);

    return result.match(
      (dto) =>
        new ApiSuccessResponse(HttpStatus.OK, dto, 'Upload params signed'),
      (error) => {
        throw toHttpException(error);
      },
    );
  }

  // Step 2: after the browser uploaded the file, save the CV metadata.
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Auth([CommonUserRole.ADMIN, CommonUserRole.USER])
  async createCvAsync(
    @User() user: JwtPayload,
    @Body() request: CreateCvRequestDto,
  ): Promise<ApiSuccessResponse<CvResponseDto>> {
    const result = await this.cvService.createCvAsync(user.sub, request);

    return result.match(
      (dto) =>
        new ApiSuccessResponse(
          HttpStatus.CREATED,
          dto,
          'CV created successfully',
        ),
      (error) => {
        throw toHttpException(error);
      },
    );
  }

  @Get()
  @Auth([CommonUserRole.ADMIN, CommonUserRole.USER])
  async getCvsAsync(
    @User() user: JwtPayload,
  ): Promise<ApiSuccessResponse<CvSummaryResponseDto[]>> {
    const result = await this.cvService.getCvsAsync(user.sub);

    return result.match(
      (dtos) =>
        new ApiSuccessResponse(
          HttpStatus.OK,
          dtos,
          'CVs retrieved successfully',
        ),
      (error) => {
        throw toHttpException(error);
      },
    );
  }

  @Get(':id')
  @Auth([CommonUserRole.ADMIN, CommonUserRole.USER])
  async getCvAsync(
    @User() user: JwtPayload,
    // Rejects non-UUID ids with 400 before they reach the database.
    @Param('id', ParseUUIDPipe) cvPublicId: string,
  ): Promise<ApiSuccessResponse<CvResponseDto>> {
    const result = await this.cvService.getCvAsync(user.sub, cvPublicId);

    return result.match(
      (dto) =>
        new ApiSuccessResponse(HttpStatus.OK, dto, 'CV retrieved successfully'),
      (error) => {
        throw toHttpException(error);
      },
    );
  }

  // A short-lived link to view the PDF. The stored fileUrl cannot be opened by a
  // browser: Cloudinary refuses public delivery of PDFs (401).
  @Get(':id/file-url')
  @Auth([CommonUserRole.ADMIN, CommonUserRole.USER])
  async getCvFileUrlAsync(
    @User() user: JwtPayload,
    @Param('id', ParseUUIDPipe) cvPublicId: string,
  ): Promise<ApiSuccessResponse<CvFileUrlResponseDto>> {
    const result = await this.cvService.getCvFileUrlAsync(user.sub, cvPublicId);

    return result.match(
      (dto) => new ApiSuccessResponse(HttpStatus.OK, dto, 'File link created'),
      (error) => {
        throw toHttpException(error);
      },
    );
  }

  // Reads the PDF and fills parsedData. A parse that fails still answers 200 with
  // parseStatus FAILED; 404 = not your CV, 409 = already parsed or being parsed.
  @Post(':id/parse')
  @HttpCode(HttpStatus.OK)
  @Auth([CommonUserRole.ADMIN, CommonUserRole.USER])
  async parseCvAsync(
    @User() user: JwtPayload,
    @Param('id', ParseUUIDPipe) cvPublicId: string,
  ): Promise<ApiSuccessResponse<CvParseResponseDto>> {
    const result = await this.cvService.parseCvAsync(user.sub, cvPublicId);

    return result.match(
      (dto) =>
        new ApiSuccessResponse(HttpStatus.OK, dto, 'CV parsed successfully'),
      (error) => {
        throw toHttpException(error);
      },
    );
  }

  // Points the CV at a newly uploaded file (same 3 steps as a new CV) and resets the parse.
  @Put(':id/file')
  @HttpCode(HttpStatus.OK)
  @Auth([CommonUserRole.ADMIN, CommonUserRole.USER])
  async replaceCvFileAsync(
    @User() user: JwtPayload,
    @Param('id', ParseUUIDPipe) cvPublicId: string,
    @Body() request: CreateCvRequestDto,
  ): Promise<ApiSuccessResponse<CvResponseDto>> {
    const result = await this.cvService.replaceCvFileAsync(
      user.sub,
      cvPublicId,
      request,
    );

    return result.match(
      (dto) => new ApiSuccessResponse(HttpStatus.OK, dto, 'CV file replaced'),
      (error) => {
        throw toHttpException(error);
      },
    );
  }

  // Removes the CV and its file in the storage.
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @Auth([CommonUserRole.ADMIN, CommonUserRole.USER])
  async deleteCvAsync(
    @User() user: JwtPayload,
    @Param('id', ParseUUIDPipe) cvPublicId: string,
  ): Promise<ApiSuccessResponse<null>> {
    const result = await this.cvService.deleteCvAsync(user.sub, cvPublicId);

    return result.match(
      () => new ApiSuccessResponse(HttpStatus.OK, null, 'CV deleted'),
      (error) => {
        throw toHttpException(error);
      },
    );
  }

  // Manual correction of the parsed data: replaces the whole object.
  @Patch(':id/parsed-data')
  @HttpCode(HttpStatus.OK)
  @Auth([CommonUserRole.ADMIN, CommonUserRole.USER])
  async updateParsedDataAsync(
    @User() user: JwtPayload,
    @Param('id', ParseUUIDPipe) cvPublicId: string,
    @Body() request: UpdateParsedDataRequestDto,
  ): Promise<ApiSuccessResponse<CvResponseDto>> {
    const result = await this.cvService.updateParsedDataAsync(
      user.sub,
      cvPublicId,
      request,
    );

    return result.match(
      (dto) =>
        new ApiSuccessResponse(HttpStatus.OK, dto, 'Parsed data updated'),
      (error) => {
        throw toHttpException(error);
      },
    );
  }
}
