import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../shared/common/jwt.guard';
import { RolesGuard } from '../../shared/decorators/roles.guard';
import { LlmUsageController } from './api/llm-usage.controller';
import { ILlmUsageService } from './application/interfaces/llm-usage.service.interface';
import { LlmUsageService } from './application/services/llm-usage.service';
import { ILlmUsageRepository } from './domain/repositories/llm-usage.repo.interface';
import { LlmUsageRepository } from './infrastructure/llm-usage.repo';

@Module({
  imports: [
    // JwtAuthGuard gọi verifyAsync không truyền secret nên secret phải nằm ở đây
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
      }),
    }),
  ],
  controllers: [LlmUsageController],
  providers: [
    JwtAuthGuard,
    RolesGuard,
    { provide: ILlmUsageService, useClass: LlmUsageService },
    { provide: ILlmUsageRepository, useClass: LlmUsageRepository },
  ],
})
export class LlmUsageModule {}
