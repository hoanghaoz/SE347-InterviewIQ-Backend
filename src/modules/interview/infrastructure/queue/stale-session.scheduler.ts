import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { PgBoss } from 'pg-boss';
import { PG_BOSS_TOKEN } from '../../../scoring/infrastructure/queue/pg-boss.provider';
import { IStaleSessionCleanupService } from '../../application/interfaces/stale-session-cleanup.service.interface';

export const STALE_SESSION_QUEUE_NAME = 'interview-stale-session-cleanup';
export const STALE_SESSION_CRON = '*/15 * * * *';

@Injectable()
export class StaleSessionScheduler implements OnModuleInit {
  private readonly logger = new Logger(StaleSessionScheduler.name);

  constructor(
    @Inject(PG_BOSS_TOKEN) private readonly boss: PgBoss,
    private readonly cleanupService: IStaleSessionCleanupService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.boss.createQueue(STALE_SESSION_QUEUE_NAME);
    // pg-boss lưu lịch trong DB và chỉ kích hoạt một lần cho mọi instance.
    await this.boss.schedule(STALE_SESSION_QUEUE_NAME, STALE_SESSION_CRON);
    await this.boss.work(STALE_SESSION_QUEUE_NAME, async () => {
      await this.runCleanup();
    });
    this.logger.log(`Stale session cleanup scheduled (${STALE_SESSION_CRON})`);
  }

  async runCleanup(): Promise<void> {
    const result = await this.cleanupService.cancelStaleSessionsAsync();
    if (result.isErr()) {
      this.logger.error(result.error.message);
      throw result.error;
    }
    if (result.value > 0) {
      this.logger.log(`Cancelled ${result.value} stale interview session(s)`);
    }
  }
}
