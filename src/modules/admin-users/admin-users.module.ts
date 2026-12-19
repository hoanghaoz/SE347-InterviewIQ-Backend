import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../shared/common/jwt.guard';
import { RolesGuard } from '../../shared/decorators/roles.guard';
import { AdminUserController } from './api/admin-user.controller';
import { IAdminUserService } from './application/interfaces/admin-user.service.interface';
import { AdminUserService } from './application/services/admin-user.service';
import { IAdminUserRepository } from './domain/repositories/admin-user.repo.interface';
import { AdminUserRepository } from './infrastructure/admin-user.repo';

@Module({
  imports: [
    // JwtAuthGuard calls verifyAsync without a secret, so the secret lives here.
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
      }),
    }),
  ],
  controllers: [AdminUserController],
  providers: [
    JwtAuthGuard,
    RolesGuard,
    { provide: IAdminUserService, useClass: AdminUserService },
    { provide: IAdminUserRepository, useClass: AdminUserRepository },
  ],
})
export class AdminUsersModule {}
