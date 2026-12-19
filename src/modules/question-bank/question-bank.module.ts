import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../shared/common/jwt.guard';
import { RolesGuard } from '../../shared/decorators/roles.guard';
import { QuestionGenerationModule } from '../question-generation/question-generation.module';
import { AdminSystemQuestionBankController } from './api/admin-system-question-bank.controller';
import { SystemQuestionBankController } from './api/system-question-bank.controller';
import { QuestionBankSessionController } from './api/question-bank-session.controller';
import { QuestionBankController } from './api/question-bank.controller';
import { IQuestionBankService } from './application/interfaces/question-bank.service.interface';
import { ISystemQuestionBankService } from './application/interfaces/system-question-bank.service.interface';
import { SystemQuestionBankService } from './application/services/system-question-bank.service';
import { QuestionBankService } from './application/services/question-bank.service';
import { IQuestionBankRepository } from './domain/repositories/question-bank.repo.interface';
import { ISystemQuestionBankRepository } from './domain/repositories/system-question-bank.repo.interface';
import { QuestionBankRepository } from './infrastructure/question-bank.repo';
import { SystemQuestionBankRepository } from './infrastructure/system-question-bank.repo';

@Module({
  imports: [
    // Provides IQuestionGenerationRepository, used to read and replace a session's questions.
    QuestionGenerationModule,
    // JwtAuthGuard gọi verifyAsync không truyền secret nên secret phải nằm ở đây
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
      }),
    }),
  ],
  controllers: [
    QuestionBankController,
    QuestionBankSessionController,
    SystemQuestionBankController,
    AdminSystemQuestionBankController,
  ],
  providers: [
    JwtAuthGuard,
    RolesGuard,
    { provide: IQuestionBankService, useClass: QuestionBankService },
    { provide: IQuestionBankRepository, useClass: QuestionBankRepository },
    {
      provide: ISystemQuestionBankService,
      useClass: SystemQuestionBankService,
    },
    {
      provide: ISystemQuestionBankRepository,
      useClass: SystemQuestionBankRepository,
    },
  ],
})
export class QuestionBankModule {}
